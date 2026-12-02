import {getSimulationRoundsError, MAX_STUDIO_SIMULATION_ROUNDS, parseSimulationRoundsInput} from "../../client/src/domain/simulationRounds.js";

describe("getSimulationRoundsError", () => {
    it.each([1, 10, 1_500_000, MAX_STUDIO_SIMULATION_ROUNDS])("accepts the whole budget %s", (rounds) => {
        expect(getSimulationRoundsError(rounds)).toBeNull();
    });

    it.each([0, -1, 1.5, 1_500_000.5, MAX_STUDIO_SIMULATION_ROUNDS + 1, Number.NaN, Number.POSITIVE_INFINITY, "1000", undefined, null])(
        "rejects the non-whole or out-of-range budget %p",
        (rounds) => {
            expect(getSimulationRoundsError(rounds)).toMatch(/positive integer between 1 and 10,000,000/);
        },
    );
});

describe("parseSimulationRoundsInput", () => {
    it("treats scientific notation as the number it means", () => {
        expect(parseSimulationRoundsInput("1e3")).toEqual({value: 1000});
        expect(parseSimulationRoundsInput("13e3")).toEqual({value: 13_000});
        expect(parseSimulationRoundsInput("1.5e2")).toEqual({value: 150});
    });

    it("accepts a plain budget and pasted thousands separators", () => {
        expect(parseSimulationRoundsInput("100000")).toEqual({value: 100_000});
        expect(parseSimulationRoundsInput("1,000")).toEqual({value: 1000});
    });

    it.each(["", "abc", "1e", "1.5", "0", "-5", "10000001"])("rejects %p without inventing a different budget", (input) => {
        expect(parseSimulationRoundsInput(input)).toHaveProperty("error");
    });
});
