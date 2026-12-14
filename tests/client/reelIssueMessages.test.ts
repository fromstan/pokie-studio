import {describeReelIssue} from "../../client/src/domain/reelIssueMessages.js";

describe("reel issue messages", () => {
    it("turns sequence and reel paths into author-facing sentences", () => {
        expect(describeReelIssue("reelSequences[0].variants: expected a nonempty variant array.")).toBe("Reel 1: add at least one weighted variant.");
        expect(describeReelIssue('"reelStripGeneration[2].length" must be a positive integer.')).toBe("Reel 3: length must be a positive whole number.");
        expect(describeReelIssue('"reelStripGeneration[1].symbolCounts.A" must be a non-negative integer.')).toBe("Reel 2: count for A must be a whole number of 0 or more.");
        expect(describeReelIssue('"reelStrips[0]" must be a non-empty array of known symbol ids.')).toBe("Reel 1: add at least one known symbol.");
        expect(describeReelIssue('"symbolWeights.A" must be a positive integer.')).toBe("Symbol A: weight must be a positive whole number.");
    });

    it("keeps messages it does not recognize", () => {
        expect(describeReelIssue("Something else went wrong.")).toBe("Something else went wrong.");
    });
});
