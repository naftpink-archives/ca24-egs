import { createHash } from "crypto";

export const WIN_FACE = 6;
/** Total returned to the player on a win, stake included. */
export const PAYOUT_MULTIPLIER = 3;
export const MAX_CLIENT_SEED_LENGTH = 64;

export interface DiceRoll {
    roll: number;
    won: boolean;
}

/**
 * Rolls a die (1-6) from `clientSeed-nonce-serverSeed`, so a round can be
 * re-computed from its inputs. Each player has their own nonce.
 */
export const rollDice = (
    clientSeed: string,
    serverSeed: string,
    nonce: number,
): DiceRoll => {
    const hash = createHash("sha256")
        .update(`${clientSeed}-${nonce}-${serverSeed}`)
        .digest("hex");
    const roll = (parseInt(hash.slice(0, 6), 16) % 6) + 1;
    return { roll, won: roll === WIN_FACE };
};

/** Hands out an increasing nonce per player. */
export class NonceCounter {
    private readonly nonces = new Map<number, number>();

    next(playerId: number): number {
        const nonce = (this.nonces.get(playerId) ?? 0) + 1;
        this.nonces.set(playerId, nonce);
        return nonce;
    }
}
