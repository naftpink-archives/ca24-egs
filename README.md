# Casino Aneta24 — Games Service

Express + TypeScript service that runs the games for **Casino Aneta24**.
It authenticates every request against the
[login service](https://github.com/naftpink-archives/ca24-ums) and moves
balance through its system endpoints.

## Games

- **Roulette** — configurable bets with payout calculation
- **Hash Dice** — hash-based roll derived from a server seed

## Getting started

```bash
pnpm install
cp .env.example .env     # then fill in the values and export them
pnpm dev                 # development, nodemon + ts-node
pnpm build && pnpm start # production
```

## Configuration

| Variable | Required | Description |
| --- | --- | --- |
| `SERVER_SEED` | yes | seed used by the dice game |
| `SYSTEM_TOKEN` | yes | system access token from the login service |
| `AUTH_API_URL` | no | login service URL (default `http://localhost:8000`) |
| `PORT` | no | listen port (default `3001`) |
