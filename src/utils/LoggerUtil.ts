export enum LogType {
    ERROR = "[ERROR]",
    INFO = "[INFO]",
    WARNING = "[WARNING]",
    SERVER = "[SERVER]",
    GAMES = "[GAMES]",
}

const logger = (message: string, logType: LogType) => {
    console.log(`${logType} ${message}`);
};

export default logger;
