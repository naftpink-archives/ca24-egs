import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NonceCounter, rollDice } from "../src/games/HashDiceGame";
import {
    calculateWin,
    isBetType,
    payoutMultiplier,
    spinRoulette,
} from "../src/games/RouletteGame";

describe("roulette", () => {
    it("treats zero as neither red nor black", () => {
        assert.equal(calculateWin("red", 0, 0), false);
        assert.equal(calculateWin("black", 0, 0), false);
    });

    it("follows the real wheel colours", () => {
        // 12 and 14 are red, 11 and 13 are black on a European wheel.
        assert.equal(calculateWin("red", 0, 12), true);
        assert.equal(calculateWin("red", 0, 14), true);
        assert.equal(calculateWin("black", 0, 11), true);
        assert.equal(calculateWin("black", 0, 13), true);
        assert.equal(calculateWin("red", 0, 1), true);
        assert.equal(calculateWin("black", 0, 2), true);
    });

    it("has exactly 18 red and 18 black numbers", () => {
        let red = 0;
        let black = 0;
        for (let n = 1; n <= 36; n++) {
            if (calculateWin("red", 0, n)) red++;
            if (calculateWin("black", 0, n)) black++;
        }
        assert.deepEqual([red, black], [18, 18]);
    });

    it("wins a number bet only on that number", () => {
        assert.equal(calculateWin("number", 17, 17), true);
        assert.equal(calculateWin("number", 17, 18), false);
        assert.equal(calculateWin("number", 0, 0), true);
    });

    it("pays odds that match the probability", () => {
        assert.equal(payoutMultiplier("red"), 2);
        assert.equal(payoutMultiplier("black"), 2);
        assert.equal(payoutMultiplier("number"), 36);
    });

    it("only spins numbers 0 to 36", () => {
        for (let i = 0; i < 500; i++) {
            const result = spinRoulette();
            assert.ok(Number.isInteger(result) && result >= 0 && result <= 36);
        }
    });

    it("validates bet types", () => {
        assert.equal(isBetType("red"), true);
        assert.equal(isBetType("green"), false);
        assert.equal(isBetType(undefined), false);
    });
});

describe("hash dice", () => {
    it("is deterministic for the same seeds and nonce", () => {
        assert.deepEqual(rollDice("a", "s", 1), rollDice("a", "s", 1));
    });

    it("rolls 1 to 6 and wins on 6", () => {
        for (let nonce = 1; nonce <= 200; nonce++) {
            const { roll, won } = rollDice("seed", "server", nonce);
            assert.ok(roll >= 1 && roll <= 6);
            assert.equal(won, roll === 6);
        }
    });

    it("keeps a separate nonce per player", () => {
        const counter = new NonceCounter();
        assert.equal(counter.next(1), 1);
        assert.equal(counter.next(1), 2);
        assert.equal(counter.next(2), 1);
    });
});
