import {parseWasmCheckpoint} from "../../client/src/domain/parseWasmCheckpoint.js";

describe("WASM checkpoint JSON", () => {
    it("accepts an object from this build", () => {
        const parsed = parseWasmCheckpoint('{"schemaVersion":"pokie.state.v3","credits":999}');
        expect(parsed).toEqual({status: "ok", value: {schemaVersion: "pokie.state.v3", credits: 999}});
    });

    it("rejects malformed JSON, null, arrays and scalar values before a restore request", () => {
        for (const text of ["{", "null", "[]", "42", '"state"']) {
            const parsed = parseWasmCheckpoint(text);
            expect(parsed.status).toBe("error");
            if (parsed.status === "error") {
                expect(parsed.message).toMatch(text === "{" ? /valid checkpoint JSON/i : /must be an object/i);
            }
        }
    });
});
