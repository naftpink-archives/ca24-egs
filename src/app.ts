import cors from "cors";
import express, { Express, Request, Response } from "express";
import { Config } from "./config";
import { NonceCounter } from "./games/HashDiceGame";
import { authenticate } from "./middleware/auth";
import { GameName } from "./utils/BalanceManager";
import { BalanceManager } from "./utils/BalanceManager";
import { prepareRound, RoundError, settleRound } from "./rounds";

export const createApp = (
    config: Config,
    balances = new BalanceManager(config),
    nonces = new NonceCounter(),
): Express => {
    const app = express();

    app.disable("x-powered-by");
    app.use(cors({ origin: config.corsOrigins }));
    app.use(express.json());

    app.get("/health", (_req, res) => {
        res.json({ status: "ok" });
    });

    app.use(authenticate(config));

    const handler = (game: GameName) => async (req: Request, res: Response) => {
        try {
            const round = prepareRound(
                game,
                req.body ?? {},
                config,
                nonces,
                req.player!.id,
            );
            res.json(await settleRound(round, req.player!, balances));
        } catch (error) {
            if (error instanceof RoundError) {
                res.status(error.status).json({ message: error.message });
                return;
            }
            throw error;
        }
    };

    app.post("/games/roulette", handler("roulette"));
    app.post("/games/hash_dice", handler("hash_dice"));

    return app;
};
