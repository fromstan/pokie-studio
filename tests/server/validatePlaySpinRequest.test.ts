import {validatePlaySpinRequest} from "../../server/runtime/validatePlaySpinRequest.js";

describe("validatePlaySpinRequest expectedSessionVersion", () => {
    it("rejects the serve-only optimistic-lock field instead of silently ignoring it", () => {
        expect(() => validatePlaySpinRequest({expectedSessionVersion: 1})).toThrow(/expectedSessionVersion/);
        expect(() => validatePlaySpinRequest({expectedSessionVersion: 0})).toThrow(/expectedSessionVersion/);
        expect(() => validatePlaySpinRequest({expectedSessionVersion: "1"})).toThrow(/expectedSessionVersion/);
        expect(() => validatePlaySpinRequest({expectedSessionVersion: null})).toThrow(/expectedSessionVersion/);
    });

    it("keeps ordinary spin requests unchanged", () => {
        expect(validatePlaySpinRequest({bet: 1})).toEqual({bet: 1});
        expect(validatePlaySpinRequest({})).toEqual({});
    });
});
