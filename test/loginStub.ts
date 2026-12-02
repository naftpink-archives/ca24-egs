import { createServer, IncomingMessage, Server } from "node:http";
import { AddressInfo } from "node:net";
import { Config } from "../src/config";

export const PLAYER_TOKEN = "Bearer player-token";
export const BANNED_TOKEN = "Bearer banned-token";
export const SYSTEM_TOKEN = "system-token";

// A stand-in for the login service (ca24-ums) with one player.
export const startLoginService = async () => {
    const state = {
        balance: 100,
        systemHeaders: [] as (string | undefined)[],
        rounds: [] as Record<string, unknown>[],
        /** Flip to true to ban the player while a socket is open. */
        banned: false,
    };
    const readBody = (req: IncomingMessage) =>
        new Promise<Record<string, unknown>>((resolve) => {
            let raw = "";
            req.on("data", (chunk) => (raw += chunk));
            req.on("end", () => resolve(raw ? JSON.parse(raw) : {}));
        });

    const server = createServer(async (req, res) => {
        const send = (status: number, body: object) => {
            res.writeHead(status, { "Content-Type": "application/json" });
            res.end(JSON.stringify(body));
        };
        if (
            req.headers.authorization === BANNED_TOKEN ||
            (state.banned && req.headers.authorization === PLAYER_TOKEN)
        ) {
            return send(403, {
                message: "Your account is banned: cheating",
                banned: true,
            });
        }
        if (req.headers.authorization !== PLAYER_TOKEN) {
            return send(401, { message: "Invalid token" });
        }
        if (req.url === "/get_user/") {
            return send(200, {
                id: 1,
                username: "alice",
                balance: state.balance,
            });
        }
        const body = await readBody(req);
        const MONEY = Number(body.MONEY ?? 0);
        state.systemHeaders.push(req.headers["x-system-token"] as string);
        if (req.url === "/rounds/") {
            state.rounds.push(body);
            return send(201, { message: "ok" });
        }
        if (req.url === "/remove_balance_system/") {
            if (state.balance < MONEY) {
                return send(400, {
                    message: "User balance cannot be negative!",
                });
            }
            state.balance -= MONEY;
            return send(200, { message: "ok" });
        }
        if (req.url === "/add_balance_system/") {
            state.balance += MONEY;
            return send(200, { message: "ok" });
        }
        send(404, { message: "Not found" });
    });
    await new Promise<void>((resolve) => server.listen(0, resolve));
    return { server, state, port: (server.address() as AddressInfo).port };
};

export const listen = (server: Server) =>
    new Promise<number>((resolve) =>
        server.listen(0, () => resolve((server.address() as AddressInfo).port)),
    );

export const testConfig = (authPort: number): Config => ({
    port: 0,
    authApiUrl: `http://127.0.0.1:${authPort}`,
    systemToken: SYSTEM_TOKEN,
    serverSeed: "test-seed",
    corsOrigins: ["http://localhost:3000"],
    minBet: 5,
    maxBet: 25,
    revealDelayMs: 0,
    watchIntervalMs: 50,
});
