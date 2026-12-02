import { createApp } from "./app";
import { loadConfig } from "./config";
import logger, { LogType } from "./utils/LoggerUtil";

const config = loadConfig();

createApp(config).listen(config.port, () => {
    logger(`Running at http://127.0.0.1:${config.port}/`, LogType.SERVER);
    logger(`Mode ${process.env.NODE_ENV ?? "development"}`, LogType.SERVER);
});
