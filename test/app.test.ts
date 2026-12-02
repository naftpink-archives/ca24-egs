import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { createServer, IncomingMessage, Server } from "node:http";
import { AddressInfo } from "node:net";
import { createApp } from "../src/app";
import { Config } from "../src/config";

const PLAYER_TOKEN = "Bearer player-token";
const BANNED_TOKEN = "Bearer banned-token";
const SYSTEM_TOKEN = "system-token";

// A stand-in for the login service (ca24-ums) with one player.
const startLoginService = async () => {
    const state = {
        balance: 100,
        systemHeaders: [] as (string | undefined)[],
        rounds: [] as Record<string, unknown>[],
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
        if (req.headers.authorization === BANNED_TOKEN) {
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

const listen = (server: Server) =>
    new Promise<number>((resolve) =>
        server.listen(0, () => resolve((server.address() as AddressInfo).port)),
    );

describe("games service", () => {
    let loginService: Awaited<ReturnType<typeof startLoginService>>;
    let gamesServer: Server;
    let base: string;

    before(async () => {
        loginService = await startLoginService();
        const config: Config = {
            port: 0,
            authApiUrl: `http://127.0.0.1:${loginService.port}`,
            systemToken: SYSTEM_TOKEN,
            serverSeed: "test-seed",
            corsOrigins: ["http://localhost:3000"],
            minBet: 5,
            maxBet: 25,
        };
        gamesServer = createServer(createApp(config));
        base = `http://127.0.0.1:${await listen(gamesServer)}`;
    });

    after(() => {
        gamesServer.close();
        loginService.server.close();
    });

    beforeEach(() => {
        loginService.state.balance = 100;
        loginService.state.systemHeaders.length = 0;
        loginService.state.rounds.length = 0;
    });

    const post = (
        path: string,
        body: unknown,
        token: string | null = PLAYER_TOKEN,
    ) =>
        fetch(`${base}${path}`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                ...(token ? { Authorization: token } : {}),
            },
            body: JSON.stringify(body),
        });

    it("serves a health check without authentication", async () => {
        const response = await fetch(`${base}/health`);
        assert.equal(response.status, 200);
    });

    it("rejects requests without a valid token", async () => {
        const missing = await post(
            "/games/roulette",
            { betType: "red", betAmount: 5 },
            null,
        );
        assert.equal(missing.status, 401);
        const invalid = await post(
            "/games/roulette",
            { betType: "red", betAmount: 5 },
            "Bearer nope",
        );
        assert.equal(invalid.status, 401);
    });

    it("turns banned players away with the ban details", async () => {
        const response = await post(
            "/games/roulette",
            { betType: "red", betAmount: 5 },
            BANNED_TOKEN,
        );
        assert.equal(response.status, 403);
        const body = (await response.json()) as {
            banned: boolean;
            message: string;
        };
        assert.equal(body.banned, true);
        assert.match(body.message, /banned/);
        assert.equal(loginService.state.balance, 100);
    });

    it("settles a roulette round: stake is always taken, payout only on a win", async () => {
        for (let i = 0; i < 20; i++) {
            const before = loginService.state.balance;
            const response = await post("/games/roulette", {
                betType: "red",
                betAmount: 5,
            });
            assert.equal(response.status, 200);
            const round = (await response.json()) as {
                winner: boolean;
                amount: number;
            };
            const expected = before - 5 + (round.winner ? 10 : 0);
            assert.equal(loginService.state.balance, expected);
            assert.equal(round.amount, round.winner ? 10 : 0);
        }
    });

    it("authorises balance changes with the system token", async () => {
        await post("/games/roulette", { betType: "red", betAmount: 5 });
        assert.ok(loginService.state.systemHeaders.length >= 1);
        assert.ok(
            loginService.state.systemHeaders.every((h) => h === SYSTEM_TOKEN),
        );
    });

    it("records every round in the player's history", async () => {
        loginService.state.balance = 10_000;
        const win = { game: "hash_dice", bet: 10 };
        for (let i = 0; i < 20; i++) {
            await post("/games/hash_dice", {
                clientSeed: "abc",
                betAmount: 10,
            });
        }
        const rounds = loginService.state.rounds;
        assert.equal(rounds.length, 20);
        for (const round of rounds) {
            assert.equal(round.game, win.game);
            assert.equal(round.bet, win.bet);
            assert.ok(round.payout === 0 || round.payout === 30);
            assert.ok(Number(round.result) >= 1 && Number(round.result) <= 6);
        }
    });

    it("does not record rounds that never started", async () => {
        loginService.state.balance = 1;
        await post("/games/roulette", { betType: "red", betAmount: 5 });
        await post("/games/roulette", { betType: "red", betAmount: -1 });
        assert.equal(loginService.state.rounds.length, 0);
    });

    it("settles a hash dice round the same way", async () => {
        loginService.state.balance = 10_000;
        let lastNonce: number | undefined;
        for (let i = 0; i < 20; i++) {
            const before = loginService.state.balance;
            const response = await post("/games/hash_dice", {
                clientSeed: "abc",
                betAmount: 10,
            });
            const round = (await response.json()) as {
                winner: boolean;
                amount: number;
                nonce: number;
            };
            if (lastNonce !== undefined)
                assert.equal(round.nonce, lastNonce + 1);
            lastNonce = round.nonce;
            assert.equal(
                loginService.state.balance,
                before - 10 + (round.winner ? 30 : 0),
            );
        }
    });

    it("does not let a player bet more than they have", async () => {
        loginService.state.balance = 3;
        const response = await post("/games/roulette", {
            betType: "red",
            betAmount: 5,
        });
        assert.equal(response.status, 400);
        assert.equal(loginService.state.balance, 3);
    });

    it("rejects invalid bets without touching the balance", async () => {
        const bad = [
            { betType: "red", betAmount: -5 },
            { betType: "red", betAmount: 0 },
            { betType: "red", betAmount: 1000 },
            { betType: "red", betAmount: "abc" },
            { betType: "red" },
            { betType: "green", betAmount: 5 },
            { betType: "number", betNumber: 40, betAmount: 5 },
            { betType: "number", betNumber: "x", betAmount: 5 },
        ];
        for (const body of bad) {
            const response = await post("/games/roulette", body);
            assert.equal(response.status, 400, JSON.stringify(body));
        }
        const longSeed = await post("/games/hash_dice", {
            clientSeed: "x".repeat(100),
            betAmount: 5,
        });
        assert.equal(longSeed.status, 400);
        assert.equal(loginService.state.balance, 100);
    });
});
