import express, { Express, NextFunction, Request, Response } from "express";
import * as process from "process";
import { allowed_bets, calculateWin, spinRoulette } from "./games/RouletteGame";
import { add_balance, remove_balance } from "./utils/BalanceManager";
import logger, { LogType } from "./utils/LoggerUtil";
import cors from "cors";
import { playGame } from "./games/HashDiceGame";
import { constance_variables } from "./utils/constance_variables";

const app: Express = express();
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

const authMiddleware = async (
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
        const response = await fetch(`${constance_variables.AUTH_API_URL}/get_user/`, {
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
        res.json({ message: "Unauthorized!" }).status(401);
        res.end();
        return;
    }
    next();
};

app.disable("x-powered-by"); //remove X-Powered-By: Express from Response Headers
app.use(authMiddleware); //use authMiddleman to avoid adding it everywhere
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
    const won: boolean = calculateWin(betType, betNumber, roulette);
    const money: number = betAmount * 2;
    const json_resp: {
        message: string;
        winner: boolean;
        err?: boolean;
        amount: number;
    } = {
        message: "",
        winner: won,
        err: false,
        amount: money,
    };
    if (!won) {
        json_resp.message = "You lost!";
        remove_balance(req.get("Authorization")!!, betAmount).then(
            (result_promise: boolean) => {
                if (!result_promise) {
                    json_resp.message = "Not enough balance!";
                    logger("Cannot remove balance!", LogType.ERROR);
                    json_resp.err = true;
                }
            },
        );
        res.json(json_resp).status(200);
        res.end();
        return;
    } else {
        json_resp.message = "You won!";
        add_balance(req.get("Authorization")!!, money).then(
            (result_promise: boolean) => {
                if (!result_promise) {
                    logger("Cannot add balance!", LogType.ERROR);
                    logger(`won but balance cannot be added`, LogType.GAMES);
                    json_resp.err = true;
                }
            },
        );
        res.json(json_resp).status(200);
        res.end();
        return;
    }
});

let nonce: number = 1;
app.post("/games/hash_dice", (req: Request, res: Response) => {
    const clientSeed: string = req.body["clientSeed"] || "";
    const token: string = req.header("Authorization")!!;
    const amount: number = parseFloat(req.body["betAmount"]);
    const serverSeed: string = constance_variables.serverSeed;

    const money: number = amount * 3;
    const result: { result: number; isWin: boolean; amount: number } = playGame(
        clientSeed,
        serverSeed,
        nonce,
        money,
    );
    if (result["isWin"]) {
        add_balance(token, money).then((result_promise: boolean) => {
            if (!result_promise) logger("Cannot add balance!", LogType.ERROR);
        });
    } else {
        remove_balance(token, amount).then((result_promise: boolean) => {
            if (!result_promise)
                logger("Cannot remove balance!", LogType.ERROR);
        });
    }
    nonce += 1;
    res.json(result);
    res.end();
});

app.listen(port, () => {
    logger(`Running at http://127.0.0.1:${port}/`, LogType.SERVER);
    logger(`Mode ${process.env.NODE_ENV}`, LogType.SERVER);
});
