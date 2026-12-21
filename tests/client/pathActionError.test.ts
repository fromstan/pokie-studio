import {
    classifyPathActionErrorReason,
    describeExistingProjectOpenError,
    describeManagedSaveFailure,
    describePathActionError,
} from "../../client/src/domain/pathActionError.js";

describe("describePathActionError", () => {
    it("turns a rejected managed-project default into an actionable destination message", () => {
        const raw = 'Could not determine a safe default project location (resolved to "/home/user/POKIE Projects/demo"). Choose a destination directory explicitly.';

        expect(classifyPathActionErrorReason(raw)).toBe("destination");
        expect(describePathActionError("Your game", raw)).toBe(
            "Your game needs a destination Studio can use. Use a different Game id, or start Studio from a folder with a writable POKIE Projects location, then try again.",
        );
    });

    it("turns an existing managed Game id into a name-specific message", () => {
        const raw = 'A POKIE project with Game id "starter-slot" already exists at "/home/user/POKIE Projects/starter-slot/blueprint.json". Choose a different Game id, or open the existing project instead.';
        expect(classifyPathActionErrorReason(raw)).toBe("name");
        expect(describePathActionError("Your game", raw)).toBe(
            "That Game id is already taken. Choose a different Game id, or open the existing project.",
        );
    });

    it("still recognizes the older exhausted managed-project wording", () => {
        const raw = 'No free managed project name for "starter-slot" after 1000 attempts. Choose a different Game id.';
        expect(classifyPathActionErrorReason(raw)).toBe("name");
        expect(describePathActionError("Your game", raw)).toBe(
            "That Game id is already taken. Choose a different Game id, or open the existing project.",
        );
    });

    it("keeps the older exhausted-location wording classified as a destination problem", () => {
        const raw = 'Could not find an available managed project location for "starter-slot" after 1000 attempts.';
        expect(classifyPathActionErrorReason(raw)).toBe("destination");
        expect(describePathActionError("Your game", raw)).toMatch(/needs a destination Studio can use/i);
    });

    it("turns a non-workbook file into an actionable workbook message", () => {
        const raw = 'Could not read "/tmp/not-par.xlsx" as a PAR sheet XLSX workbook: The input is not a ZIP archive, so it cannot be an XLSX file.';
        expect(classifyPathActionErrorReason(raw)).toBe("workbook");
        expect(describePathActionError("The PAR sheet file", raw)).toBe(
            "The PAR sheet file isn't a readable PAR workbook. Choose an .xlsx file exported from POKIE or another spreadsheet tool, then try again.",
        );
    });

    it("turns a file without POKIE's JSON suffix into an actionable save-name message", () => {
        const raw = 'A game design must be saved as a file ending in ".json"; "/tmp/saved-noext" does not. Add the suffix so POKIE can reopen it.';
        expect(classifyPathActionErrorReason(raw)).toBe("suffix");
        expect(describePathActionError("The game design file", raw)).toBe(
            'The game design file needs a file name ending in ".json". Choose a name such as "game.blueprint.json", then try again.',
        );
    });

    it("turns a PAR export name without the workbook suffix into an actionable name message", () => {
        const raw = 'A PAR workbook must be saved as a file ending in ".xlsx"; "/tmp/game.par" does not. Add the suffix so POKIE can reopen it.';
        expect(classifyPathActionErrorReason(raw)).toBe("workbook-suffix");
        expect(describePathActionError("The PAR sheet export destination", raw)).toBe(
            'The PAR sheet export destination needs a file name ending in ".xlsx". Choose a name such as "game.par.xlsx", then try again.',
        );
    });

    it("turns a certification source outside the project into an actionable containment message", () => {
        const raw = '"/tmp/other/outcomes" resolves outside the project root.';
        expect(classifyPathActionErrorReason(raw)).toBe("outside-project");
        expect(describePathActionError("The certification pack directory", raw)).toBe(
            "The certification pack directory is outside the open project. Choose a folder inside the open project, or move the outcome table into it, then try again.",
        );
    });

    it("turns certification source/output overlap into a clear outside-the-source message", () => {
        const raw = 'Could not build a certification/evidence bundle from ".": Certification source/output overlap is not permitted, including symlink aliases.';
        expect(classifyPathActionErrorReason(raw)).toBe("overlap");
        expect(describePathActionError("The certification pack directory", raw)).toBe(
            "The certification pack directory overlaps the source outcome table. Choose a folder outside the source bundle, then try again.",
        );
    });

    it("names an occupied certification output folder without blaming the source", () => {
        const raw = 'Could not build a certification/evidence bundle from ".": "/tmp/pack" already exists and is not an empty physical directory. Choose a new or empty --out directory; existing evidence and user files are never replaced.';
        expect(classifyPathActionErrorReason(raw)).toBe("occupied");
        expect(describePathActionError("The certification pack directory", raw)).toBe(
            "The certification pack directory already contains files. Choose a new or empty folder so existing evidence is not replaced, then try again.",
        );
    });

    it("turns a malformed JSON file into a syntax-specific message", () => {
        const raw = 'Could not parse "/tmp/broken.blueprint.json" as JSON: Expected property name or \'}\' in JSON at position 1 (line 1 column 2)';
        expect(classifyPathActionErrorReason(raw)).toBe("json");
        expect(describePathActionError("The game design file", raw)).toBe(
            "The game design file isn't valid JSON. Fix the JSON syntax, then try again.",
        );
    });

    it("keeps ordinary filesystem failures classified as before", () => {
        expect(classifyPathActionErrorReason("ENOENT: no such file or directory")).toBe("absent");
        expect(classifyPathActionErrorReason("EACCES: permission denied")).toBe("permission");
        expect(classifyPathActionErrorReason("Failed to fetch")).toBe("network");
    });

    it("turns an overlong managed project name into actionable length copy", () => {
        const raw = "ENAMETOOLONG: name too long, mkdir '/tmp/POKIE Projects/" + "a".repeat(300) + "'";
        expect(classifyPathActionErrorReason(raw)).toBe("too-long");
        expect(describeManagedSaveFailure(raw)).toBe(
            "That project name or Game id is too long. Use 255 characters or fewer, then try again.",
        );
    });

    it("turns a folder used as a Save file into the wrong-item-kind message", () => {
        const raw = '"/tmp/folder-design.json" is a folder, not a file. Choose a file name for the game design.';
        expect(classifyPathActionErrorReason(raw)).toBe("type");
        expect(describePathActionError("The game design file", raw)).toBe(
            "The game design file points to the wrong kind of item. Check whether it should be a file or a folder, and try again.",
        );
    });

    it("names an older blueprint that cannot be opened", () => {
        const raw =
            'Could not read "/home/user/POKIE Projects/starter-slot/blueprint.json/package.json": ENOTDIR: not a directory, open \'/home/user/POKIE Projects/starter-slot/blueprint.json/package.json\'';
        expect(classifyPathActionErrorReason(raw)).toBe("legacy-project");
        const message = describePathActionError("The game design", raw);
        expect(message).toMatch(/older Studio version/i);
        expect(message).toMatch(/can't be opened/i);
        expect(message).not.toMatch(/ENOTDIR|package\.json/);
    });

    it("turns a legacy project's ENOTDIR into recovery copy instead of raw filesystem text", () => {
        const raw =
            'Could not read "/home/user/POKIE Projects/starter-slot/blueprint.json/package.json": ENOTDIR: not a directory, open \'/home/user/POKIE Projects/starter-slot/blueprint.json/package.json\'';
        const message = describeExistingProjectOpenError(new Error(raw));
        expect(message).toMatch(/could not be opened/i);
        expect(message).toMatch(/older POKIE project or a damaged file/i);
        expect(message).toMatch(/Choose a different Game id/i);
        expect(message).not.toMatch(/ENOTDIR|package\.json/);
    });

    it("uses ProjectOpenError.detail when the friendly message alone does not identify the failure", () => {
        const message = describeExistingProjectOpenError({
            message: "Failed to open project",
            detail: 'Could not read "/tmp/starter-slot/blueprint.json/package.json": ENOTDIR: not a directory',
        });
        expect(message).toMatch(/older POKIE project or a damaged file/i);
        expect(message).not.toMatch(/ENOTDIR|package\.json/);
    });

    it("does not promise an open action when the colliding file is not a current project", () => {
        const message = describeManagedSaveFailure(
            'A game design with Game id "starter-slot" already exists at "/tmp/starter-slot/blueprint.json", but it cannot be opened as a current POKIE project. Choose a different Game id, or move or repair the old file if you still need it.',
        );
        expect(message).toMatch(/can't open as a current project/i);
        expect(message).toMatch(/Choose a different Game id/i);
        expect(message).not.toMatch(/open the existing project/i);
    });
});
