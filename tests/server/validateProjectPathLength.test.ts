import {validateProjectLocationRequest} from "../../server/validateProjectLocationRequest.js";
import {validateProjectRegistrationRequest} from "../../server/validateProjectRegistrationRequest.js";
import {validateProjectRelocationRequest} from "../../server/validateProjectRelocationRequest.js";
import {validateOpenProjectRequest} from "../../server/home/validateOpenProjectRequest.js";
import {MAX_STUDIO_PATH_LENGTH} from "../../server/validateStudioPathLength.js";

describe("Studio project path length validation", () => {
    it("accepts a normal path at the documented boundary", () => {
        const path = `/${"a".repeat(MAX_STUDIO_PATH_LENGTH - 1)}`;
        expect(validateProjectLocationRequest({location: path})).toEqual({location: path});
        expect(validateProjectRegistrationRequest({location: path})).toEqual({location: path});
        expect(validateProjectRelocationRequest({location: path, newLocation: path})).toEqual({location: path, newLocation: path});
        expect(validateOpenProjectRequest({projectRoot: path})).toEqual({projectRoot: path, confirmActiveJobs: false});
    });

    it("rejects an oversized path before it reaches realpath and avoids echoing it", () => {
        const path = `/${"x".repeat(MAX_STUDIO_PATH_LENGTH)}`;
        for (const attempt of [
            () => validateProjectLocationRequest({location: path}),
            () => validateProjectRegistrationRequest({location: path}),
            () => validateProjectRelocationRequest({location: path, newLocation: path}),
            () => validateProjectRelocationRequest({location: "/tmp/a", newLocation: path}),
            () => validateOpenProjectRequest({projectRoot: path}),
        ]) {
            expect(attempt).toThrow(/at most 4096 characters/);
        }
    });
});
