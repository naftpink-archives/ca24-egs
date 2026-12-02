import { Config } from "../config";

export class BalanceError extends Error {
    constructor(
        message: string,
        /** True when the player simply cannot afford it. */
        readonly insufficientFunds = false,
    ) {
        super(message);
        this.name = "BalanceError";
    }
}

export interface Player {
    id: number;
    username: string;
    balance: number;
    /** The player's own Authorization header, forwarded to the login service. */
    authorization: string;
}

/**
 * Moves coins in the login service on behalf of a player. Resolves only once
 * the login service has confirmed the change; rejects with BalanceError.
 */
export class BalanceManager {
    constructor(private readonly config: Config) {}

    debit(player: Player, amount: number): Promise<void> {
        return this.send("remove_balance_system", player, amount);
    }

    credit(player: Player, amount: number): Promise<void> {
        return this.send("add_balance_system", player, amount);
    }

    private async send(
        endpoint: string,
        player: Player,
        amount: number,
    ): Promise<void> {
        let response: Response;
        try {
            response = await fetch(`${this.config.authApiUrl}/${endpoint}/`, {
                method: "POST",
                headers: {
                    "Content-Type": "application/json",
                    Authorization: player.authorization,
                    "X-System-Token": this.config.systemToken,
                },
                body: JSON.stringify({ MONEY: amount }),
            });
        } catch (error) {
            throw new BalanceError(`Login service unreachable: ${error}`);
        }
        if (!response.ok) {
            const body = (await response.json().catch(() => null)) as {
                message?: string;
            } | null;
            throw new BalanceError(
                body?.message ?? response.statusText,
                response.status === 400,
            );
        }
    }
}
