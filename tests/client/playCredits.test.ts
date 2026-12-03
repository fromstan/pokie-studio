import {getPlayCreditShortfall} from "../../client/src/domain/playCredits.js";

describe("getPlayCreditShortfall", () => {
    it("blocks a spin when the balance is below the selected bet", () => {
        const shortfall = getPlayCreditShortfall(0.01, 1, "spin");
        expect(shortfall?.requiredCredits).toBe(1);
        expect(shortfall?.message).toMatch(/Not enough Play credits for this spin/);
    });

    it("allows a spin when the balance covers exactly one bet", () => {
        expect(getPlayCreditShortfall(1, 1, "spin")).toBeUndefined();
    });

    it("requires enough credits for more than a single scenario attempt", () => {
        const shortfall = getPlayCreditShortfall(1, 1, "scenario");
        expect(shortfall?.requiredCredits).toBe(2);
        expect(shortfall?.message).toMatch(/scenario search/);
        expect(getPlayCreditShortfall(2, 1, "scenario")).toBeUndefined();
    });

    it("preflights the real cost of a buy-feature or ante mode", () => {
        const spin = getPlayCreditShortfall(10, 1, "spin", 50);
        expect(spin?.requiredCredits).toBe(50);
        expect(spin?.message).toMatch(/50× mode costs 50\.00 credits/);
        expect(getPlayCreditShortfall(50, 1, "spin", 50)).toBeUndefined();

        const scenario = getPlayCreditShortfall(50, 1, "scenario", 50);
        expect(scenario?.requiredCredits).toBe(100);
        expect(scenario?.message).toMatch(/50× mode \(100\.00 credits\)/);
    });

    it("does not guess when the session does not report credits", () => {
        expect(getPlayCreditShortfall(undefined, 1, "spin")).toBeUndefined();
        expect(getPlayCreditShortfall(10, undefined, "scenario")).toBeUndefined();
    });
});
