import { Server } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";
import { RawData, WebSocket, WebSocketServer } from "ws";
import { Config } from "./config";
import { NonceCounter } from "./games/HashDiceGame";
import { lookupPlayer } from "./middleware/auth";
import { isGameName, prepareRound, RoundError, settleRound } from "./rounds";
import { BalanceManager, Player } from "./utils/BalanceManager";
import logger, { LogType } from "./utils/LoggerUtil";

/**
 * Websocket protocol, JSON text frames, path /ws.
 *
 * client -> server
 *   { type: "auth", token }
 *   { type: "play", id, game: "roulette" | "hash_dice", betAmount, ...bet }
 *
 * server -> client
 *   { type: "ready", balance }                   after a successful auth
 *   { type: "round_started", id }                bet accepted, stake taken
 *   { type: "round_result", id, winner, amount,
 *     result, nonce?, message, balance }         after the reveal delay
 *   { type: "round_error", id, status, message } bet refused or failed
 *   { type: "balance", balance }                 balance changed elsewhere
 *   { type: "banned", ban }                      account banned, then closed
 *
 * One round at a time per connection. Close codes: 4001 unauthorized,
 * 4003 banned, 4008 auth timeout / protocol violation.
 */

const AUTH_TIMEOUT_MS = 5000;
const PING_INTERVAL_MS = 30_000;
const MAX_MESSAGE_BYTES = 2048;

const send = (ws: WebSocket, message: Record<string, unknown>) => {
    if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(message));
    }
};

const parse = (raw: RawData): Record<string, unknown> | null => {
    try {
        const value: unknown = JSON.parse(raw.toString());
        return value !== null &&
            typeof value === "object" &&
            !Array.isArray(value)
            ? (value as Record<string, unknown>)
            : null;
    } catch {
        return null;
    }
};

class Connection {
    private player: Player | null = null;
    private busy = false;
    private watcher: NodeJS.Timeout | null = null;

    constructor(
        private readonly ws: WebSocket,
        private readonly config: Config,
        private readonly balances: BalanceManager,
        private readonly nonces: NonceCounter,
    ) {
        const authTimer = setTimeout(
            () => this.player ?? ws.close(4008, "Auth timeout"),
            AUTH_TIMEOUT_MS,
        );
        ws.on("message", (raw) => void this.onMessage(raw));
        ws.on("close", () => {
            clearTimeout(authTimer);
            if (this.watcher) clearInterval(this.watcher);
        });
        ws.on("error", (error) =>
            logger(`Socket error: ${error}`, LogType.ERROR),
        );
    }

    private async onMessage(raw: RawData) {
        const message = parse(raw);
        if (!message) {
            this.ws.close(4008, "Invalid message");
            return;
        }
        if (message.type === "auth" && !this.player) {
            await this.authenticate(message.token);
        } else if (message.type === "play" && this.player) {
            await this.play(message);
        } else {
            this.ws.close(4008, "Unexpected message");
        }
    }

    private async authenticate(token: unknown) {
        if (typeof token !== "string" || token === "") {
            this.ws.close(4001, "Unauthorized");
            return;
        }
        const lookup = await lookupPlayer(this.config, `Bearer ${token}`);
        if (lookup.kind === "ok") {
            this.player = lookup.player;
            send(this.ws, { type: "ready", balance: lookup.player.balance });
            this.watcher = setInterval(
                () => void this.check(),
                this.config.watchIntervalMs,
            );
        } else if (lookup.kind === "banned") {
            send(this.ws, { type: "banned", ban: lookup.body });
            this.ws.close(4003, "Banned");
        } else {
            this.ws.close(
                lookup.kind === "unavailable" ? 1013 : 4001,
                lookup.kind === "unavailable"
                    ? "Service not available"
                    : "Unauthorized",
            );
        }
    }

    /**
     * Re-reads the player from the login service and pushes what changed:
     * a new balance (top-up, admin change) or a ban. Returns the fresh
     * balance, or null when it could not be read.
     */
    private async check(announce = true): Promise<number | null> {
        const current = this.player;
        if (!current || this.busy) return null;
        const lookup = await lookupPlayer(this.config, current.authorization);
        if (lookup.kind === "ok") {
            if (announce && lookup.player.balance !== current.balance) {
                send(this.ws, {
                    type: "balance",
                    balance: lookup.player.balance,
                });
            }
            this.player = lookup.player;
            return lookup.player.balance;
        }
        if (lookup.kind === "banned") {
            send(this.ws, { type: "banned", ban: lookup.body });
            this.ws.close(4003, "Banned");
        } else if (lookup.kind === "unauthorized") {
            this.ws.close(4001, "Unauthorized");
        }
        return null;
    }

    private async play(message: Record<string, unknown>) {
        const player = this.player!;
        const id = message.id;
        const fail = (status: number, text: string) =>
            send(this.ws, {
                type: "round_error",
                id,
                status,
                message: text,
            });

        if (this.busy) {
            fail(409, "A round is already in progress");
            return;
        }
        if (!isGameName(message.game)) {
            fail(400, "Unknown game");
            return;
        }
        this.busy = true;
        try {
            const round = prepareRound(
                message.game,
                message,
                this.config,
                this.nonces,
                player.id,
            );
            send(this.ws, { type: "round_started", id });
            // The reveal delay runs alongside the payment, so a slow login
            // service never adds to it.
            const [outcome] = await Promise.all([
                settleRound(round, player, this.balances),
                sleep(this.config.revealDelayMs),
            ]);
            this.busy = false;
            const balance = await this.check(false);
            send(this.ws, {
                type: "round_result",
                id,
                ...outcome,
                balance: balance ?? player.balance,
            });
        } catch (error) {
            this.busy = false;
            if (error instanceof RoundError) {
                fail(error.status, error.message);
            } else {
                logger(`Round failed: ${error}`, LogType.ERROR);
                fail(500, "Something went wrong");
            }
            void this.check();
        } finally {
            this.busy = false;
        }
    }
}

/** Serves the game websocket on the same HTTP server as the REST routes. */
export const attachSockets = (
    server: Server,
    config: Config,
    balances: BalanceManager,
    nonces: NonceCounter,
): WebSocketServer => {
    const wss = new WebSocketServer({
        server,
        path: "/ws",
        maxPayload: MAX_MESSAGE_BYTES,
    });
    const alive = new WeakSet<WebSocket>();

    wss.on("connection", (ws) => {
        alive.add(ws);
        ws.on("pong", () => alive.add(ws));
        new Connection(ws, config, balances, nonces);
    });

    // Drop connections whose other end vanished without closing.
    const heartbeat = setInterval(() => {
        for (const ws of wss.clients) {
            if (!alive.has(ws)) {
                ws.terminate();
                continue;
            }
            alive.delete(ws);
            ws.ping();
        }
    }, PING_INTERVAL_MS);
    heartbeat.unref();
    wss.on("close", () => clearInterval(heartbeat));

    return wss;
};
