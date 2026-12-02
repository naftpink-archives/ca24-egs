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

export type Lookup =
    | { kind: "ok"; player: Player }
    | { kind: "banned"; body: unknown }
    | { kind: "unauthorized" }
    | { kind: "unavailable" };

/**
 * Asks the login service who an Authorization header belongs to. Shared by
 * the HTTP middleware and the websocket connection.
 */
export const lookupPlayer = async (
    config: Config,
    authorization: string,
): Promise<Lookup> => {
    try {
        const response = await fetch(`${config.authApiUrl}/get_user/`, {
            headers: { Authorization: authorization },
        });
        if (response.status === 403) {
            return {
                kind: "banned",
                body: (await response.json().catch(() => null)) ?? {
                    message: "Forbidden",
                },
            };
        }
        if (!response.ok) {
            return { kind: "unauthorized" };
        }
        const user = (await response.json()) as UserResponse;
        return {
            kind: "ok",
            player: {
                id: user.id,
                username: user.username,
                balance: user.balance,
                authorization,
            },
        };
    } catch (error) {
        logger(`Login service unreachable: ${error}`, LogType.ERROR);
        return { kind: "unavailable" };
    }
};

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
        const lookup = await lookupPlayer(config, authorization);
        switch (lookup.kind) {
            case "ok":
                req.player = lookup.player;
                next();
                return;
            case "banned":
                // Pass the login service's explanation on to the client.
                res.status(403).json(lookup.body);
                return;
            case "unauthorized":
                res.status(401).json({ message: "Unauthorized!" });
                return;
            case "unavailable":
                res.status(503).json({ message: "Service not available" });
        }
    };
