import { createServer } from "node:http";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { NonceCounter } from "./games/HashDiceGame";
import { attachSockets } from "./socket";
import { BalanceManager } from "./utils/BalanceManager";
import logger, { LogType } from "./utils/LoggerUtil";

const config = loadConfig();
const balances = new BalanceManager(config);
const nonces = new NonceCounter();

const server = createServer(createApp(config, balances, nonces));
attachSockets(server, config, balances, nonces);

server.listen(config.port, () => {
    logger(`Running at http://127.0.0.1:${config.port}/`, LogType.SERVER);
    logger(`Websocket at ws://127.0.0.1:${config.port}/ws`, LogType.SERVER);
    logger(`Mode ${process.env.NODE_ENV ?? "development"}`, LogType.SERVER);
});
