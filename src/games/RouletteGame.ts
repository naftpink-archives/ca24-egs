export const allowed_bets: string[] = ["red", "black", "number"];

export const spinRoulette = (): number => Math.floor(Math.random() * 37);
//export const spinRoulette = (): number => 22;

export const calculateWin = (
    betType: string,
    betNumber: number,
    result: number,
): null | boolean => {
    if (betType === "number") {
        return betNumber === result;
    }

    if (betType === "black" || betType === "red") {
        const isRed: boolean =
            (result !== 0 && result % 2 !== 0 && result <= 18) ||
            (result % 2 === 0 && result >= 19);
        return (betType === "red" && isRed) || (betType === "black" && !isRed);
    }
    return null;
};
