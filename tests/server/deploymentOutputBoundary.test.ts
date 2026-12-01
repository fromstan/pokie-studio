import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import {StudioDeploymentService} from "../../server/deployment/StudioDeploymentService.js";
import {resolveDeploymentOutputDirectory} from "../../server/deployment/resolveDeploymentOutputDirectory.js";

describe("resolveDeploymentOutputDirectory", () => {
    it("resolves the fixed local-json target beneath the project", () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-deploy-output-"));
        try {
            expect(resolveDeploymentOutputDirectory(root)).toEqual({
                status: "ok",
                resolvedPath: path.join(root, "deployment", "local-json-example"),
            });
        } finally {
            fs.rmSync(root, {recursive: true, force: true});
        }
    });

    it("rejects a deployment directory symlinked outside the project", () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-deploy-output-"));
        const outside = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-deploy-outside-"));
        try {
            fs.symlinkSync(outside, path.join(root, "deployment"));
            expect(resolveDeploymentOutputDirectory(root)).toEqual({
                status: "error",
                message: '"deployment/local-json-example" resolves, through a symlink, outside the project root.',
            });
        } finally {
            fs.rmSync(root, {recursive: true, force: true});
            fs.rmSync(outside, {recursive: true, force: true});
        }
    });

    it("rejects a local-json target symlinked outside the project", () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-deploy-output-"));
        const outside = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-deploy-outside-"));
        try {
            fs.mkdirSync(path.join(root, "deployment"));
            fs.symlinkSync(outside, path.join(root, "deployment", "local-json-example"));
            expect(resolveDeploymentOutputDirectory(root).status).toBe("error");
        } finally {
            fs.rmSync(root, {recursive: true, force: true});
            fs.rmSync(outside, {recursive: true, force: true});
        }
    });

    it("allows an existing output directory that stays inside the project", () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-deploy-output-"));
        try {
            fs.mkdirSync(path.join(root, "deployment", "local-json-example"), {recursive: true});
            expect(resolveDeploymentOutputDirectory(root).status).toBe("ok");
        } finally {
            fs.rmSync(root, {recursive: true, force: true});
        }
    });

    it("refuses to deliver through a deployment symlink and reports the boundary", async () => {
        const root = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-deploy-output-"));
        const outside = fs.mkdtempSync(path.join(os.tmpdir(), "pokie-deploy-outside-"));
        try {
            fs.symlinkSync(outside, path.join(root, "deployment"));
            const service = StudioDeploymentService.withPokieVersion("2.0.3", async () => []);
            const result = await service.run(root, {targetId: "local-json-example", modes: [], publish: true});
            expect(result).toMatchObject({
                status: "load-error",
                error: 'Deployment output is unavailable: "deployment/local-json-example" resolves, through a symlink, outside the project root.',
            });
            expect(fs.readdirSync(outside)).toEqual([]);
        } finally {
            fs.rmSync(root, {recursive: true, force: true});
            fs.rmSync(outside, {recursive: true, force: true});
        }
    });
});
