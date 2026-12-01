import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {StudioProjectRegistrationService} from "../../server/StudioProjectRegistrationService.js";

describe("project import path resolution", () => {
    it("reports a symlink loop as an ordinary unrecognized path instead of throwing ELOOP", async () => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-loop-import-"));
        const loop = path.join(dir, "loop");
        fs.symlinkSync(loop, loop);
        try {
            const service = new StudioProjectRegistrationService();
            await expect(service.previewImport(loop)).resolves.toEqual({status: "unrecognized", path: loop});
        } finally {
            fs.rmSync(dir, {recursive: true, force: true});
        }
    });
});
