const required = (name: string): string => {
    const value = process.env[name];
    if (!value) {
        throw new Error(`Missing required environment variable: ${name}`);
    }
    return value;
};

export const constance_variables = {
    serverSeed: required("SERVER_SEED"),
    SYSTEM_TOKEN: required("SYSTEM_TOKEN"),
    AUTH_API_URL: process.env.AUTH_API_URL ?? "http://localhost:8000",
};
