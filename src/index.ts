import express, { Express, NextFunction, Request, Response } from "express";
import * as process from "process";
import { allowed_bets, calculateWin, spinRoulette } from "./games/RouletteGame";
import { add_balance, remove_balance } from "./utils/BalanceManager";
import logger, { LogType } from "./utils/LoggerUtil";
import cors from "cors";

const app: Express = express();
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const authMiddleman = async (
    req: Request,
    res: Response,
    next: NextFunction,
) => {
    if (!req.header("Authorization")) {
        res.json({ message: "Unauthorized!" }).status(401);
        res.end();
        logger(
            `Unauthorized access from ${req.socket.remoteAddress}`,
            LogType.ERROR,
        );
        return;
    }
    try {
        const response = await fetch("http://localhost:8000/get_info/", {
            headers: {
                Authorization: `${req.header("Authorization")}`,
            },
        });
        if (!response.ok) {
            res.json({ message: "Unauthorized!" }).status(401);
            res.end();
            return;
        }
    } catch (error) {
        console.log("sdd");
        res.json({ message: "Unauthorized!" }).status(401);
        res.end();
        return;
    }
    next();
};

app.disable("x-powered-by"); //remove X-Powered-By: Express from Response Headers
app.use(authMiddleman); //use authMiddleman to avoid adding it everywhere
const port = process.env.PORT || 3001;

app.get("/", (req: Request, res: Response) => {
    res.json({
        message: "test",
    }).status(200);
    res.end();
});

app.post("/games/roulette", (req: Request, res: Response) => {
    const betType: string = req.body["betType"];
    const betNumber: number = parseInt(req.body["betNumber"]);
    const betAmount: number = parseFloat(req.body["betAmount"]);
    if (!allowed_bets.includes(betType)) {
        res.json({ message: "This betType isn't allowed!" }).status(400);
        res.end();
        return;
    }
    const roulette: number = spinRoulette();
    const won: boolean | null = calculateWin(betType, betNumber, roulette);
    if (won == false) {
        res.json({ message: "You lost!", winner: won }).status(200);
        remove_balance(req.get("Authorization")!!, betAmount);
        res.end();
        return;
    } else if (won == true) {
        res.json({ message: "You won!", winner: won }).status(200);
        add_balance(req.get("Authorization")!!, betAmount * 2);
        res.end();
        return;
    } else {
        res.json({ message: "Not enough balance!", winner: won }).status(200);
    }
});

app.listen(port, () => {
    logger(`Running at http://127.0.0.1:${port}/`, LogType.SERVER);
    logger(`Mode ${process.env.NODE_ENV}`, LogType.SERVER);
});
