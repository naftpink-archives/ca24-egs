import crypto from "crypto";

export const playGame = (
    clientSeed: string,
    serverSeed: string,
    nonce: number,
    amount: number,
): { result: number; isWin: boolean; amount: number } => {
    const combinedSeed: string = `${clientSeed}-${nonce}-${serverSeed}`;
    const hash: string = crypto
        .createHash("sha256")
        .update(combinedSeed)
        .digest("hex");
    const result: number = (parseInt(hash.slice(0, 6), 16) % 6) + 1;
    const isWin: boolean = result === 6;
    return { result, isWin, amount };
};
