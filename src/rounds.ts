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
import {
    BalanceError,
    BalanceManager,
    GameName,
    Player,
} from "./utils/BalanceManager";
import logger, { LogType } from "./utils/LoggerUtil";

/** A problem with a round, carrying the HTTP status that describes it. */
export class RoundError extends Error {
    constructor(
        readonly status: number,
        message: string,
    ) {
        super(message);
        this.name = "RoundError";
    }
}

interface Play {
    won: boolean;
    payout: number;
    details: { result: number; nonce?: number };
}

/** A validated bet, ready to be settled. */
export interface PreparedRound {
    game: GameName;
    stake: number;
    play: () => Play;
}

export interface RoundOutcome {
    message: string;
    winner: boolean;
    /** Total paid out on a win (stake included), 0 on a loss. */
    amount: number;
    result: number;
    nonce?: number;
}

export const isGameName = (value: unknown): value is GameName =>
    value === "roulette" || value === "hash_dice";

/**
 * Turns whatever a client sent (JSON body or socket message) into a validated
 * round, or throws a 400 RoundError. Nothing is charged here.
 */
export const prepareRound = (
    game: GameName,
    input: Record<string, unknown>,
    config: Config,
    nonces: NonceCounter,
    playerId: number,
): PreparedRound => {
    const stake =
        typeof input.betAmount === "number"
            ? input.betAmount
            : Number(input.betAmount);
    if (
        !Number.isFinite(stake) ||
        stake < config.minBet ||
        stake > config.maxBet ||
        // The login service stores money with two decimal places.
        Math.abs(stake * 100 - Math.round(stake * 100)) > 1e-6
    ) {
        throw new RoundError(
            400,
            `Bet must be between ${config.minBet} and ${config.maxBet}, with at most two decimals`,
        );
    }

    if (game === "roulette") {
        const { betType, betNumber } = input;
        if (!isBetType(betType)) {
            throw new RoundError(400, "This betType isn't allowed!");
        }
        const number = Number(betNumber);
        if (
            betType === "number" &&
            !(Number.isInteger(number) && number >= 0 && number <= 36)
        ) {
            throw new RoundError(400, "Pick a number from 0 to 36");
        }
        return {
            game,
            stake,
            play: () => {
                const result = spinRoulette();
                return {
                    won: calculateWin(betType, number, result),
                    payout: stake * payoutMultiplier(betType),
                    details: { result },
                };
            },
        };
    }

    const clientSeed = input.clientSeed ?? "";
    if (
        typeof clientSeed !== "string" ||
        clientSeed.length > MAX_CLIENT_SEED_LENGTH
    ) {
        throw new RoundError(400, "Invalid client seed");
    }
    return {
        game,
        stake,
        play: () => {
            const nonce = nonces.next(playerId);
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
        },
    };
};

/**
 * Takes the stake first, so a player can never play with coins they do not
 * have, then pays out a win. Resolves only once the login service has
 * confirmed every balance change.
 */
export const settleRound = async (
    round: PreparedRound,
    player: Player,
    balances: BalanceManager,
): Promise<RoundOutcome> => {
    try {
        await balances.debit(player, round.stake);
    } catch (error) {
        if (error instanceof BalanceError && error.insufficientFunds) {
            throw new RoundError(400, "Not enough balance!");
        }
        logger(`Cannot take stake: ${error}`, LogType.ERROR);
        throw new RoundError(502, "Could not place your bet");
    }

    const played = round.play();
    if (played.won) {
        try {
            await balances.credit(player, played.payout);
        } catch (error) {
            logger(
                `Player ${player.id} won ${played.payout} but it could not be paid: ${error}`,
                LogType.GAMES,
            );
            throw new RoundError(502, "Could not pay out your winnings");
        }
    }
    // History is best effort: a failure is logged and never undoes a round.
    await balances.recordRound(player, {
        game: round.game,
        bet: round.stake,
        payout: played.won ? played.payout : 0,
        result: played.details.result,
    });
    return {
        message: played.won ? "You won!" : "You lost!",
        winner: played.won,
        amount: played.won ? played.payout : 0,
        ...played.details,
    };
};
