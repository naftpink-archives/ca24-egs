# Casino Aneta24 — Games Service

Express + TypeScript service that runs the games for **Casino Aneta24**. It
identifies every player through the
[login service](https://github.com/naftpink-archives/ca24-ums) and moves their
balance there, so the games service never stores money.

## Games

| Game                          | Bet                      | Pays (stake included) |
| ----------------------------- | ------------------------ | --------------------- |
| **Roulette** (European, 0–36) | `red` / `black`          | 2× — zero loses both  |
|                               | `number` (0–36)          | 36×                   |
| **Hash Dice**                 | any roll that lands on 6 | 3×                    |

Roulette spins use `crypto.randomInt`. Hash Dice derives its roll from
`sha256(clientSeed-nonce-serverSeed)`, with a separate nonce per player, so a
round can be re-computed from its inputs.

### How a round works

1. The player's `Authorization` header is checked against the login service.
2. The stake is **debited first**. If the player cannot afford it, the round
   never starts.
3. The game is played; a win is credited.
4. The finished round is written to the player's history in the login service
   (best effort: a failure is logged and never undoes the round).
5. The response is sent only after the login service has confirmed every change.

Bets must be between `MIN_BET` and `MAX_BET`.

## API

All endpoints except `/health` need `Authorization: Bearer <token>` from the
login service.

| Method | Path               | Body                                                                    |
| ------ | ------------------ | ----------------------------------------------------------------------- |
| POST   | `/games/roulette`  | `{ "betType": "red", "betAmount": 10 }` (`betNumber` for `number` bets) |
| POST   | `/games/hash_dice` | `{ "clientSeed": "optional", "betAmount": 10 }`                         |
| GET    | `/health`          | —                                                                       |

Both games answer `{ message, winner, amount, result }`, where `amount` is the
payout (0 on a loss) and `result` is the number or roll.

## Websocket

The frontend plays over a websocket at `/ws` (same port). The token goes in
the first message, never in the URL. JSON text frames, one round at a time per
connection.

| Direction | Message                                                                     |
| --------- | --------------------------------------------------------------------------- |
| → server  | `{ "type": "auth", "token" }`                                               |
| → server  | `{ "type": "play", "id", "game", "betAmount", ...bet }`                     |
| ← client  | `{ "type": "ready", "balance" }`                                            |
| ← client  | `{ "type": "round_started", "id" }` (stake taken)                           |
| ← client  | `{ "type": "round_result", "id", "winner", "amount", "result", "balance" }` |
| ← client  | `{ "type": "round_error", "id", "status", "message" }`                      |
| ← client  | `{ "type": "balance", "balance" }` (changed elsewhere)                      |
| ← client  | `{ "type": "banned", "ban" }`, then the socket closes (4003)                |

While a socket is open the service re-checks the player every
`WATCH_INTERVAL_MS`, so top-ups, admin balance changes and bans reach the
browser without polling. The result is held back `REVEAL_DELAY_MS` after the
bet so the game has its suspense; the payment itself has already happened.
Close codes: 4001 unauthorized, 4003 banned, 4008 protocol violation.
The REST routes above stay available and share the same round logic.

## Getting started

Requires Node.js 22.9+.

```bash
pnpm install
cp .env.example .env     # then fill in SERVER_SEED and SYSTEM_TOKEN
pnpm dev                 # watch mode
pnpm test                # unit and integration tests
pnpm build && pnpm start # production
```

## Configuration

| Variable              | Required | Description                                                         |
| --------------------- | -------- | ------------------------------------------------------------------- |
| `SERVER_SEED`         | yes      | secret mixed into every Hash Dice roll                              |
| `SYSTEM_TOKEN`        | yes      | system user token, from `create_system_token` in the login service  |
| `AUTH_API_URL`        | no       | login service URL (default `http://localhost:8000`)                 |
| `CORS_ORIGINS`        | no       | browser origins allowed to call this service                        |
| `PORT`                | no       | listen port (default `3001`)                                        |
| `MIN_BET` / `MAX_BET` | no       | bet limits (default `5` / `25`)                                     |
| `REVEAL_DELAY_MS`     | no       | pause before a websocket result is shown (default `1500`)           |
| `WATCH_INTERVAL_MS`   | no       | how often an open socket re-checks balance and ban (default `5000`) |
