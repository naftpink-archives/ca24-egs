import assert from "node:assert/strict";
import { createServer, Server } from "node:http";
import { after, before, beforeEach, describe, it } from "node:test";
import { WebSocket, WebSocketServer } from "ws";
import { createApp } from "../src/app";
import { NonceCounter } from "../src/games/HashDiceGame";
import { attachSockets } from "../src/socket";
import { BalanceManager } from "../src/utils/BalanceManager";
import { listen, startLoginService, testConfig } from "./loginStub";

type Message = Record<string, unknown>;

// A socket that records every frame so tests can wait for the one they want.
class TestClient {
    readonly messages: Message[] = [];
    closeCode: number | null = null;
    private readonly ws: WebSocket;

    constructor(url: string) {
        this.ws = new WebSocket(url);
        this.ws.on("message", (raw) =>
            this.messages.push(JSON.parse(raw.toString())),
        );
        this.ws.on("close", (code) => (this.closeCode = code));
    }

    opened = () =>
        new Promise<void>((resolve, reject) => {
            this.ws.once("open", () => resolve());
            this.ws.once("error", reject);
        });

    send = (message: unknown) => this.ws.send(JSON.stringify(message));

    async next(type: string, timeoutMs = 2000): Promise<Message> {
        const deadline = Date.now() + timeoutMs;
        while (Date.now() < deadline) {
            const index = this.messages.findIndex((m) => m.type === type);
            if (index >= 0) return this.messages.splice(index, 1)[0];
            await new Promise((r) => setTimeout(r, 10));
        }
        throw new Error(`No "${type}" message arrived`);
    }

    async closed(timeoutMs = 2000): Promise<number | null> {
        const deadline = Date.now() + timeoutMs;
        while (this.closeCode === null && Date.now() < deadline) {
            await new Promise((r) => setTimeout(r, 10));
        }
        return this.closeCode;
    }

    close = () => this.ws.close();
}

describe("games websocket", () => {
    let loginService: Awaited<ReturnType<typeof startLoginService>>;
    let server: Server;
    let sockets: WebSocketServer;
    let url: string;
    const clients: TestClient[] = [];

    before(async () => {
        loginService = await startLoginService();
        const config = testConfig(loginService.port);
        const balances = new BalanceManager(config);
        const nonces = new NonceCounter();
        server = createServer(createApp(config, balances, nonces));
        sockets = attachSockets(server, config, balances, nonces);
        url = `ws://127.0.0.1:${await listen(server)}/ws`;
    });

    after(() => {
        for (const client of clients) client.close();
        for (const ws of sockets.clients) ws.terminate();
        sockets.close();
        server.close();
        server.closeAllConnections();
        loginService.server.close();
    });

    beforeEach(() => {
        loginService.state.balance = 100;
        loginService.state.banned = false;
        loginService.state.rounds.length = 0;
    });

    const connect = async (token: string | null = "player-token") => {
        const client = new TestClient(url);
        clients.push(client);
        await client.opened();
        if (token !== null) client.send({ type: "auth", token });
        return client;
    };

    const bet = { type: "play", game: "roulette", betType: "red" } as const;

    it("greets an authenticated player with their balance", async () => {
        const client = await connect();
        const ready = await client.next("ready");
        assert.equal(ready.balance, 100);
    });

    it("closes the socket for an invalid token", async () => {
        const client = await connect("nope");
        assert.equal(await client.closed(), 4001);
    });

    it("tells a banned player why and closes the socket", async () => {
        const client = await connect("banned-token");
        const banned = await client.next("banned");
        assert.equal((banned.ban as Message).banned, true);
        assert.equal(await client.closed(), 4003);
    });

    it("rejects play before authentication", async () => {
        const client = await connect(null);
        client.send({ ...bet, id: 1, betAmount: 5 });
        assert.equal(await client.closed(), 4008);
    });

    it("plays a round: started, then a result with the new balance", async () => {
        const client = await connect();
        await client.next("ready");
        client.send({ ...bet, id: "r1", betAmount: 10 });

        const started = await client.next("round_started");
        assert.equal(started.id, "r1");
        const result = await client.next("round_result");
        assert.equal(result.id, "r1");
        assert.equal(typeof result.winner, "boolean");
        assert.equal(result.balance, loginService.state.balance);
        assert.equal(
            result.balance,
            result.winner ? 100 - 10 + (result.amount as number) : 90,
        );
        assert.equal(loginService.state.rounds.length, 1);
    });

    it("refuses a bet outside the limits without charging", async () => {
        const client = await connect();
        await client.next("ready");
        client.send({ ...bet, id: 2, betAmount: 1000 });
        const error = await client.next("round_error");
        assert.equal(error.status, 400);
        assert.equal(loginService.state.balance, 100);
    });

    it("refuses a bet the player cannot afford", async () => {
        loginService.state.balance = 3;
        const client = await connect();
        await client.next("ready");
        client.send({ ...bet, id: 3, betAmount: 5 });
        const error = await client.next("round_error");
        assert.equal(error.message, "Not enough balance!");
    });

    it("refuses an unknown game", async () => {
        const client = await connect();
        await client.next("ready");
        client.send({ type: "play", id: 4, game: "poker", betAmount: 5 });
        assert.equal((await client.next("round_error")).status, 400);
    });

    it("pushes balance changes made elsewhere", async () => {
        const client = await connect();
        await client.next("ready");
        loginService.state.balance = 250;
        const update = await client.next("balance");
        assert.equal(update.balance, 250);
    });

    it("pushes a ban that happens while connected, then closes", async () => {
        const client = await connect();
        await client.next("ready");
        loginService.state.banned = true;
        await client.next("banned");
        assert.equal(await client.closed(), 4003);
    });
});
