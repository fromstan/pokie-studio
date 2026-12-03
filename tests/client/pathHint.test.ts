import {resolvePathHintBase} from "../../client/src/domain/pathHint.js";

describe("resolvePathHintBase", () => {
    it("resolves a destination relative to the server process directory", () => {
        expect(resolvePathHintBase("destination")).toBe(".");
        expect(resolvePathHintBase("destination", "   ")).toBe(".");
    });

    it("keeps an explicit project root for project-scoped fields", () => {
        expect(resolvePathHintBase("destination", "/projects/game")).toBe("/projects/game");
        expect(resolvePathHintBase("existing", "/projects/game")).toBe("/projects/game");
    });

    it("leaves existing-file fields on the server's default root when no base was supplied", () => {
        expect(resolvePathHintBase("existing")).toBeUndefined();
    });
});
