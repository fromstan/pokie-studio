import {validatePlaySessionRequest} from "../../server/runtime/validatePlaySessionRequest.js";

describe("validatePlaySessionRequest seed", () => {
    it("accepts finite string and numeric seeds", () => {
        expect(validatePlaySessionRequest({seed: "seed-1"})).toEqual({seed: "seed-1"});
        expect(validatePlaySessionRequest({seed: 1})).toEqual({seed: 1});
        expect(validatePlaySessionRequest({seed: 1e308})).toEqual({seed: 1e308});
    });

    it("rejects non-finite JSON numbers instead of creating an unusable session", () => {
        expect(() => validatePlaySessionRequest({seed: Number.POSITIVE_INFINITY})).toThrow(/finite/);
        expect(() => validatePlaySessionRequest({seed: Number.NEGATIVE_INFINITY})).toThrow(/finite/);
        expect(() => validatePlaySessionRequest({seed: Number.NaN})).toThrow(/finite/);
    });
});

describe("validatePlaySessionRequest starting preview credits", () => {
    it("accepts a finite non-negative starting balance", () => {
        expect(validatePlaySessionRequest({startingCredits: 25000})).toEqual({startingCredits: 25000});
        expect(validatePlaySessionRequest({startingCredits: 0})).toEqual({startingCredits: 0});
    });

    it("rejects a negative, non-finite or absurd starting balance", () => {
        expect(() => validatePlaySessionRequest({startingCredits: -1})).toThrow(/startingCredits/);
        expect(() => validatePlaySessionRequest({startingCredits: Number.NaN})).toThrow(/startingCredits/);
        expect(() => validatePlaySessionRequest({startingCredits: Number.POSITIVE_INFINITY})).toThrow(/startingCredits/);
        expect(() => validatePlaySessionRequest({startingCredits: 1_000_000_001})).toThrow(/startingCredits/);
        expect(() => validatePlaySessionRequest({startingCredits: "2000"})).toThrow(/startingCredits/);
    });
});
