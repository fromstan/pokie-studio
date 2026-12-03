import {certificationSourceIsProjectRoot, defaultCertificationOutputDirectory} from "../../client/src/domain/interpret/Certification.js";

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
