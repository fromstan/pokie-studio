import {
    certificationSourceIsProjectRoot,
    defaultCertificationOutputDirectory,
    describeCompletedCertificationBuild,
} from "../../client/src/domain/interpret/Certification.js";
import type {StudioJobView} from "../../client/src/api/types.js";

describe("certification output directory defaults", () => {
    it("moves the default pack folder outside a bundle that is itself the project root", () => {
        expect(certificationSourceIsProjectRoot(".", "/tmp/pokie/outcomelibrary")).toBe(true);
        expect(defaultCertificationOutputDirectory(".", "certification", "/tmp/pokie/outcomelibrary")).toBe("/tmp/pokie/certification");
        expect(defaultCertificationOutputDirectory("/tmp/pokie/outcomelibrary", "certification", "/tmp/pokie/outcomelibrary")).toBe("/tmp/pokie/certification");
    });

    it("leaves an explicitly chosen outside or absolute destination alone", () => {
        expect(defaultCertificationOutputDirectory(".", "../certification", "/tmp/pokie/outcomelibrary")).toBeUndefined();
        expect(defaultCertificationOutputDirectory(".", "/tmp/pokie/pack", "/tmp/pokie/outcomelibrary")).toBeUndefined();
    });

    it("keeps the ordinary project-relative default when the source is a subfolder", () => {
        expect(certificationSourceIsProjectRoot("outcomes/bundle", "/tmp/pokie/project")).toBe(false);
        expect(defaultCertificationOutputDirectory("outcomes/bundle", "certification", "/tmp/pokie/project")).toBeUndefined();
    });

    it("uses the project's own path separator for a Windows root", () => {
        expect(defaultCertificationOutputDirectory(".", "certification", "C:\\work\\outcomelibrary")).toBe("C:\\work\\certification");
    });
});

describe("completed certification build recovery", () => {
    const job = {
        id: "cert-job",
        projectId: "/tmp/project",
        operation: "certification-build",
        request: {
            libraryDir: ".",
            outDir: "/tmp/pack",
            modes: [
                {modeName: "base", seed: "cert-base", sampleCount: 100},
                {modeName: "ante", seed: "cert-ante", sampleCount: 50},
            ],
        },
        conflictKey: "certification-output:/tmp/pack",
        status: "completed",
        createdAt: 1,
        result: {
            summary: "Certification-ready preparation only.",
            outputs: [
                {path: "pack.json", label: "Certification evidence"},
                {path: "index.json", label: "Certification evidence"},
            ],
            provenance: {
                libraryDir: ".",
                index: {
                    modes: [{modeName: "base", sampleSeed: "cert-base", sampleCount: 100}],
                    evidenceContentHash: "sha256:evidence",
                },
                fileHashes: {"pack.json": "sha256:pack"},
            },
        },
    } as unknown as StudioJobView;

    it("restores the Inspect/Export view from the retained job", () => {
        const restored = describeCompletedCertificationBuild(job);
        expect(restored?.libraryDir).toBe(".");
        expect(restored?.outDir).toBe("/tmp/pack");
        expect(restored?.modes).toEqual([
            {modeName: "base", seed: "cert-base", sampleCount: 100},
            {modeName: "ante", seed: "cert-ante", sampleCount: 50},
        ]);
        expect(restored?.build.files).toEqual(["pack.json", "index.json"]);
        expect(restored?.build.fileHashes).toEqual({"pack.json": "sha256:pack"});
        expect(restored?.build.index.evidenceContentHash).toBe("sha256:evidence");
    });

    it("does not restore an incomplete or unrelated job", () => {
        expect(describeCompletedCertificationBuild(undefined)).toBeUndefined();
        expect(describeCompletedCertificationBuild({...job, status: "failed"} as StudioJobView)).toBeUndefined();
        expect(describeCompletedCertificationBuild({...job, operation: "simulation"} as StudioJobView)).toBeUndefined();
    });
});
