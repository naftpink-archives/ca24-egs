import { randomInt } from "crypto";

export type BetType = "red" | "black" | "number";
export const betTypes: readonly BetType[] = ["red", "black", "number"];

// European roulette: 0-36, with 0 belonging to neither colour.
const RED_NUMBERS = new Set([
    1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36,
]);

export const isBetType = (value: unknown): value is BetType =>
    typeof value === "string" &&
    (betTypes as readonly string[]).includes(value);

export const spinRoulette = (): number => randomInt(0, 37);

export const calculateWin = (
    betType: BetType,
    betNumber: number,
    result: number,
): boolean => {
    switch (betType) {
        case "number":
            return betNumber === result;
        case "red":
            return RED_NUMBERS.has(result);
        case "black":
            return result !== 0 && !RED_NUMBERS.has(result);
    }
};

/** Total returned to the player on a win, stake included. */
export const payoutMultiplier = (betType: BetType): number =>
    betType === "number" ? 36 : 2;
