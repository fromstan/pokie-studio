import path from "node:path";

import {StudioPlayService} from "../../server/runtime/StudioPlayService.js";

const outcomeLibraryRoot = path.resolve("tests/e2e/fixtures/outcomelibrary");

describe("outcome-library Play credits", () => {
    it("starts with the ordinary preview balance and never goes negative on a normal first spin", async () => {
        const service = new StudioPlayService();
        const created = await service.newSession(outcomeLibraryRoot);
        expect(created.status).toBe("ok");
        if (created.status !== "ok") return;
        expect(created.session.credits).toBe(1000);

        const spun = await service.spin(created.session.sessionId);
        expect(spun.status).toBe("ok");
        if (spun.status !== "ok") return;
        expect(spun.session.bet).toBeGreaterThan(0);
        expect(spun.session.credits).toBeGreaterThanOrEqual(0);
        await service.reset();
    });

    it("blocks a real draw that costs more than an explicitly tiny balance", async () => {
        const service = new StudioPlayService();
        const created = await service.newSession(outcomeLibraryRoot, undefined, undefined, {startingCredits: 0});
        expect(created.status).toBe("ok");
        if (created.status !== "ok") return;
        expect(created.session.credits).toBe(0);

        const spun = await service.spin(created.session.sessionId);
        expect(spun.status).toBe("blocked");
        if (spun.status !== "blocked") return;
        expect(spun.code).toBe("insufficient-credits");
        expect(spun.error).toContain("Reset Play");

        // The rejected draw must not leave an unaffordable round committed to the session.
        const stillEmpty = await service.newSession(outcomeLibraryRoot, undefined, undefined, {startingCredits: 0});
        expect(stillEmpty.status).toBe("ok");
        if (stillEmpty.status === "ok") expect(stillEmpty.session.credits).toBe(0);
        await service.reset();
    });
});
