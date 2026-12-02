import cors from "cors";
import express, { Express, Request, Response } from "express";
import { Config } from "./config";
import {
    MAX_CLIENT_SEED_LENGTH,
    NonceCounter,
    PAYOUT_MULTIPLIER,
    rollDice,
} from "./games/HashDiceGame";
import {
    calculateWin,
    isBetType,
    payoutMultiplier,
    spinRoulette,
} from "./games/RouletteGame";
import { authenticate } from "./middleware/auth";
import {
    BalanceError,
    BalanceManager,
    GameName,
    Player,
} from "./utils/BalanceManager";
import logger, { LogType } from "./utils/LoggerUtil";

interface Round {
    won: boolean;
    payout: number;
    details: Record<string, unknown>;
}

export const createApp = (
    config: Config,
    balances = new BalanceManager(config),
): Express => {
    const app = express();
    const nonces = new NonceCounter();

    app.disable("x-powered-by");
    app.use(cors({ origin: config.corsOrigins }));
    app.use(express.json());

    app.get("/health", (_req, res) => {
        res.json({ status: "ok" });
    });

    app.use(authenticate(config));

    const parseStake = (value: unknown): number | null => {
        const stake = typeof value === "number" ? value : Number(value);
        return Number.isFinite(stake) &&
            stake >= config.minBet &&
            stake <= config.maxBet
            ? stake
            : null;
    };

    /**
     * Takes the stake first, so a player can never play with coins they do
     * not have, then pays out a win. The response is sent only after the
     * login service has confirmed every balance change.
     */
    const playRound = async (
        game: GameName,
        player: Player,
        stake: number,
        res: Response,
        play: () => Round,
    ) => {
        try {
            await balances.debit(player, stake);
        } catch (error) {
            if (error instanceof BalanceError && error.insufficientFunds) {
                res.status(400).json({ message: "Not enough balance!" });
            } else {
                logger(`Cannot take stake: ${error}`, LogType.ERROR);
                res.status(502).json({ message: "Could not place your bet" });
            }
            return;
        }

        const round = play();
        if (round.won) {
            try {
                await balances.credit(player, round.payout);
            } catch (error) {
                logger(
                    `Player ${player.id} won ${round.payout} but it could not be paid: ${error}`,
                    LogType.GAMES,
                );
                res.status(502).json({
                    message: "Could not pay out your winnings",
                });
                return;
            }
        }
        // History is best effort: a failure is logged and never undoes a round.
        await balances.recordRound(player, {
            game,
            bet: stake,
            payout: round.won ? round.payout : 0,
            result: Number(round.details.result),
        });
        res.json({
            message: round.won ? "You won!" : "You lost!",
            winner: round.won,
            amount: round.won ? round.payout : 0,
            ...round.details,
        });
    };

    app.post("/games/roulette", async (req: Request, res: Response) => {
        const { betType, betNumber, betAmount } = req.body ?? {};
        const stake = parseStake(betAmount);
        if (stake === null) {
            res.status(400).json({
                message: `Bet must be between ${config.minBet} and ${config.maxBet}`,
            });
            return;
        }
        if (!isBetType(betType)) {
            res.status(400).json({ message: "This betType isn't allowed!" });
            return;
        }
        const number = Number(betNumber);
        if (
            betType === "number" &&
            !(Number.isInteger(number) && number >= 0 && number <= 36)
        ) {
            res.status(400).json({ message: "Pick a number from 0 to 36" });
            return;
        }

        await playRound("roulette", req.player!, stake, res, () => {
            const result = spinRoulette();
            return {
                won: calculateWin(betType, number, result),
                payout: stake * payoutMultiplier(betType),
                details: { result },
            };
        });
    });

    app.post("/games/hash_dice", async (req: Request, res: Response) => {
        const { clientSeed = "", betAmount } = req.body ?? {};
        const stake = parseStake(betAmount);
        if (stake === null) {
            res.status(400).json({
                message: `Bet must be between ${config.minBet} and ${config.maxBet}`,
            });
            return;
        }
        if (
            typeof clientSeed !== "string" ||
            clientSeed.length > MAX_CLIENT_SEED_LENGTH
        ) {
            res.status(400).json({ message: "Invalid client seed" });
            return;
        }

        const player = req.player!;
        await playRound("hash_dice", player, stake, res, () => {
            const nonce = nonces.next(player.id);
            const { roll, won } = rollDice(
                clientSeed,
                config.serverSeed,
                nonce,
            );
            return {
                won,
                payout: stake * PAYOUT_MULTIPLIER,
                details: { result: roll, nonce },
            };
        });
    });

    return app;
};
