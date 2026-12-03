import {classifyRuntimeActionErrorReason, describeRuntimeActionError} from "../../client/src/domain/runtimeActionError.js";

describe("runtime action error copy", () => {
    it("classifies a canPlayNextGame refusal as a blocked bet/credits outcome", () => {
        const reason = classifyRuntimeActionErrorReason(
            "Session cannot play the next round (canPlayNextGame() returned false).",
        );

        expect(reason).toBe("blocked");
        expect(describeRuntimeActionError("This spin", "Session cannot play the next round (canPlayNextGame() returned false)."))
            .toBe("This spin was blocked by the game. Check the selected bet, bet mode and remaining credits, then try again.");
    });

    it("keeps an unknown runtime failure in the retryable category", () => {
        expect(classifyRuntimeActionErrorReason("Unexpected renderer failure.")).toBe("other");
    });

    it("points a changed or unreadable outcome table at Overview instead of retrying forever", () => {
        const changed = 'mode "base": its index is invalid (ENOENT: no such file or directory); the bundle has changed since this session began.';
        expect(classifyRuntimeActionErrorReason(changed)).toBe("outcome-source-changed");
        expect(describeRuntimeActionError("This spin", changed)).toBe(
            "This spin couldn't be completed because the saved outcome table changed or can't be read. " +
            "Check the outcome table on Overview, regenerate or replace it if needed, then start a new session.",
        );
        expect(classifyRuntimeActionErrorReason('mode "base": outcomes file is missing.')).toBe("outcome-source-changed");
    });
});
