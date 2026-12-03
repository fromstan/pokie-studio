import {getReplayRoundError, MAX_STUDIO_REPLAY_ROUND, parseReplayRoundInput} from "../../client/src/domain/replayRounds.js";

describe("getReplayRoundError", () => {
    it.each([1, 10, 1_000, MAX_STUDIO_REPLAY_ROUND])("accepts the whole round %s", (round) => {
        expect(getReplayRoundError(round)).toBeNull();
    });

    it.each([0, -1, 1.5, MAX_STUDIO_REPLAY_ROUND + 1, Number.NaN, Number.POSITIVE_INFINITY, "1000", undefined, null])(
        "rejects the non-whole or out-of-range round %p",
        (round) => {
            expect(getReplayRoundError(round)).toMatch(/whole number between 1 and 100,000/);
        },
    );
});

describe("parseReplayRoundInput", () => {
    it("treats scientific notation as the number it means", () => {
        expect(parseReplayRoundInput("1e3")).toEqual({value: 1000});
        expect(parseReplayRoundInput("13e3")).toEqual({value: 13_000});
    });

    it("accepts a plain round and pasted thousands separators", () => {
        expect(parseReplayRoundInput("100000")).toEqual({value: 100_000});
        expect(parseReplayRoundInput("1,000")).toEqual({value: 1000});
    });

    it.each(["", "abc", "1e", "1.5", "0", "-5", "100001"])("rejects %p without inventing a different round", (input) => {
        expect(parseReplayRoundInput(input)).toHaveProperty("error");
    });
});
