import { NextFunction, Request, Response } from "express";
import { Config } from "../config";
import { Player } from "../utils/BalanceManager";
import logger, { LogType } from "../utils/LoggerUtil";

declare global {
    namespace Express {
        interface Request {
            player?: Player;
        }
    }
}

interface UserResponse {
    id: number;
    username: string;
    balance: number;
}

/**
 * Identifies the player by asking the login service who the Authorization
 * header belongs to. Rejects with 401 when it is missing or not accepted.
 */
export const authenticate =
    (config: Config) =>
    async (req: Request, res: Response, next: NextFunction) => {
        const authorization = req.header("Authorization");
        if (!authorization) {
            res.status(401).json({ message: "Unauthorized!" });
            return;
        }
        try {
            const response = await fetch(`${config.authApiUrl}/get_user/`, {
                headers: { Authorization: authorization },
            });
            if (response.status === 403) {
                // Banned: pass the login service's explanation on to the client.
                const body = await response.json().catch(() => null);
                res.status(403).json(body ?? { message: "Forbidden" });
                return;
            }
            if (!response.ok) {
                res.status(401).json({ message: "Unauthorized!" });
                return;
            }
            const user = (await response.json()) as UserResponse;
            req.player = {
                id: user.id,
                username: user.username,
                balance: user.balance,
                authorization,
            };
            next();
        } catch (error) {
            logger(`Login service unreachable: ${error}`, LogType.ERROR);
            res.status(503).json({ message: "Service not available" });
        }
    };
