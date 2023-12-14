import express, {
    Express,
    NextFunction,
    Request,
    response,
    Response,
} from "express";
import * as process from "process";

enum LogType {
    ERROR = "[ERROR]",
    INFO = "[INFO]",
    WARNING = "[WARNING]",
    SERVER = "[SERVER]",
}

const logger = (message: string, logType: LogType) => {
    console.log(`${logType} ${message}`);
};

const authMiddleman = (req: Request, res: Response, next: NextFunction) => {
    if (!req.headers["Authorization"]) {
        //To Be Implemented
        res.send("{'message': 'Unauthorized'}").status(401);
        res.end();
        logger(
            `Unauthorized access from ${req.socket.remoteAddress}`,
            LogType.ERROR,
        );
        return;
    }
    next();
};

const app: Express = express();
app.disable("x-powered-by"); //remove X-Powered-By: Express from Response Headers
app.use(authMiddleman); //use authMiddleman to avoid adding it everywhere
const port = process.env.PORT || 3001;

app.get("/", (req: Request, res: Response) => {
    res.json({
        message: "test",
    }).status(200);
    res.end();
});

app.get("/games/roulette", (req: Request, res: Response) => {
    res.json({
        message: "To be added",
    }).status(200);
    res.end();
});

app.listen(port, () => {
    logger(`Running at http://127.0.0.1:${port}/`, LogType.SERVER);
    logger(`Mode ${process.env.NODE_ENV}`, LogType.SERVER);
});
