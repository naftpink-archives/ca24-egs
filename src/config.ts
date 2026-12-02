const required = (name: string): string => {
    const value = process.env[name];
    if (!value) {
        throw new Error(`Missing required environment variable: ${name}`);
    }
    return value;
};

const number = (name: string, fallback: number): number => {
    const value = process.env[name];
    return value === undefined ? fallback : Number(value);
};

export interface Config {
    port: number;
    /** Base URL of the login service (ca24-ums). */
    authApiUrl: string;
    /** Token of the system user, used to move balances on players' behalf. */
    systemToken: string;
    /** Secret mixed into every Hash Dice roll. */
    serverSeed: string;
    /** Browser origins allowed to call this service. */
    corsOrigins: string[];
    minBet: number;
    maxBet: number;
    /** Pause between the stake being taken and the result being shown. */
    revealDelayMs: number;
    /** How often an open socket re-checks the player's balance and ban. */
    watchIntervalMs: number;
}

export const loadConfig = (): Config => ({
    port: number("PORT", 3001),
    authApiUrl: process.env.AUTH_API_URL ?? "http://localhost:8000",
    systemToken: required("SYSTEM_TOKEN"),
    serverSeed: required("SERVER_SEED"),
    corsOrigins: (
        process.env.CORS_ORIGINS ??
        "http://localhost:3000,http://127.0.0.1:3000"
    )
        .split(",")
        .map((origin) => origin.trim())
        .filter(Boolean),
    minBet: number("MIN_BET", 5),
    maxBet: number("MAX_BET", 25),
    revealDelayMs: number("REVEAL_DELAY_MS", 1500),
    watchIntervalMs: number("WATCH_INTERVAL_MS", 5000),
});
