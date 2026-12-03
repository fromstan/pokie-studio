import {describeProjectTypeWithArticle} from "../../client/src/domain/interpret/ProjectDashboard.js";

describe("project type labels with an article", () => {
    it("uses \"an\" before a vowel-initial project type", () => {
        expect(describeProjectTypeWithArticle("outcomeLibrary")).toBe("an Outcome table");
    });

    it("keeps \"a\" before consonant-initial project types", () => {
        expect(describeProjectTypeWithArticle("blueprint")).toBe("a Game design");
        expect(describeProjectTypeWithArticle("tsPackage")).toBe("a Playable game");
        expect(describeProjectTypeWithArticle("stakeAdapter")).toBe("a Game export");
        expect(describeProjectTypeWithArticle("parWorkbook")).toBe("a PAR spreadsheet");
    });
});
