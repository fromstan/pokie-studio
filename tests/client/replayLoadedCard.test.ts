import {describeLoadedReplay} from "../../client/src/domain/interpret/Replay.js";
import type {ReplayResultView} from "../../client/src/domain/interpret/Replay.js";

function resultWithSeed(seed: string | null): ReplayResultView {
    return {
        id: "job-1",
        sessionId: "session-1",
        game: {id: "starter-slot", name: "Starter Slot", version: "0.1.0"},
        round: 2,
        seed,
        totalBet: 2,
        totalWin: 0,
        timestamp: 0,
        durationMs: 0,
    };
}

describe("a fresh replay's loaded card", () => {
    it("does not claim a seed before an unseeded replay has run", () => {
        const card = describeLoadedReplay({
            source: "seedRound",
            target: {round: 2},
            currentGame: {id: "starter-slot", version: "0.1.0"},
            canExport: false,
        });
        expect(card.source).toBe("Recreated -- fresh forward replay");
        expect(card.seed).toBe("(not set)");
    });

    it("reports that no seed was recorded after an unseeded runtime replay", () => {
        const card = describeLoadedReplay({
            source: "seedRound",
            target: {round: 2},
            currentGame: {id: "starter-slot", version: "0.1.0"},
            result: resultWithSeed(null),
            canExport: true,
        });
        expect(card.source).toBe("Recreated -- fresh forward replay");
        expect(card.seed).toBe("(none recorded)");
    });

    it("names the seed when the replay did use one", () => {
        const card = describeLoadedReplay({
            source: "seedRound",
            target: {round: 2, seed: "recorded-seed"},
            currentGame: {id: "starter-slot", version: "0.1.0"},
            result: resultWithSeed("recorded-seed"),
            canExport: true,
        });
        expect(card.source).toBe("Recreated -- replay from seed");
        expect(card.seed).toBe("recorded-seed");
    });
});
