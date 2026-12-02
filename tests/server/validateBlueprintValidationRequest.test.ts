import {validateBlueprintValidationRequest} from "../../server/blueprint/validateBlueprintValidationRequest.js";

describe("validateBlueprintValidationRequest object shape", () => {
    it("accepts an ordinary draft object", () => {
        const blueprint = {info: {id: "draft"}};
        expect(validateBlueprintValidationRequest({blueprint})).toEqual({blueprint});
    });

    it("rejects null and arrays consistently for every preview endpoint", () => {
        expect(() => validateBlueprintValidationRequest({blueprint: null})).toThrow(/JSON object/);
        expect(() => validateBlueprintValidationRequest({blueprint: []})).toThrow(/JSON object/);
        expect(() => validateBlueprintValidationRequest({blueprint: "draft"})).toThrow(/JSON object/);
        expect(() => validateBlueprintValidationRequest({blueprint: 1})).toThrow(/JSON object/);
    });
});
