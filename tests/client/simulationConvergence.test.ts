import {buildSimulationConvergence, getSimulationPrecisionError, resolveSimulationExecution, toSimulationConvergenceRequest} from "../../client/src/domain/simulationConvergence.js";

describe("simulation target precision", () => {
    it("forces one Worker and no adaptive policy for a WASM browser artifact", () => {
        expect(resolveSimulationExecution({
            singleWorker: true,
            targetPpHalfWidth: undefined,
            rounds: 10_000,
            capturedConvergence: {minRounds: 5_000, rtpTolerance: 0.01, checkIntervalRounds: 500, stableChecks: 3},
            requestedWorkers: 4,
        })).toEqual({workers: 1, convergence: undefined});
    });

    it("uses one Worker and no adaptive policy for a fixed-budget outcome source", () => {
        expect(resolveSimulationExecution({
            singleWorker: false,
            fixedBudget: true,
            targetPpHalfWidth: 1,
            rounds: 10_000,
            capturedConvergence: {minRounds: 5_000, rtpTolerance: 0.01, checkIntervalRounds: 500, stableChecks: 3},
            requestedWorkers: 4,
        })).toEqual({workers: 1, convergence: undefined});
    });

    it("uses one Worker for a target precision and keeps parallel workers otherwise", () => {
        expect(resolveSimulationExecution({
            singleWorker: false,
            targetPpHalfWidth: 1,
            rounds: 10_000,
            capturedConvergence: undefined,
            requestedWorkers: 4,
        }).workers).toBe(1);
        expect(resolveSimulationExecution({
            singleWorker: false,
            targetPpHalfWidth: undefined,
            rounds: 10_000,
            capturedConvergence: undefined,
            requestedWorkers: 4,
        })).toEqual({workers: 4, convergence: undefined});
    });

    it("turns a ±1 pp target into an adaptive stop policy with the play budget as a ceiling", () => {
        expect(buildSimulationConvergence(200_000, 1)).toEqual({
            minRounds: 5_000,
            rtpTolerance: 0.01,
            checkIntervalRounds: 1_000,
            stableChecks: 3,
        });
    });

    it("scales the check cadence for a small quick-look budget", () => {
        expect(buildSimulationConvergence(10_000, 0.5)).toEqual({
            minRounds: 5_000,
            rtpTolerance: 0.005,
            checkIntervalRounds: 500,
            stableChecks: 3,
        });
    });

    it("caps adaptive chunks so a long run keeps reporting progress and can be cancelled", () => {
        expect(buildSimulationConvergence(5_000_000, 2)).toEqual({
            minRounds: 5_000,
            rtpTolerance: 0.02,
            checkIntervalRounds: 1_000,
            stableChecks: 3,
        });
        expect(buildSimulationConvergence(10_000_000, 2).checkIntervalRounds).toBe(1_000);
    });

    it("returns no adaptive policy when the target is empty or invalid", () => {
        expect(buildSimulationConvergence(10_000, undefined)).toBeUndefined();
        expect(buildSimulationConvergence(10_000, 0)).toBeUndefined();
        expect(buildSimulationConvergence(10_000, 21)).toBeUndefined();
        expect(buildSimulationConvergence(0, 1)).toBeUndefined();
    });

    it("validates the browser input without rejecting an empty optional target", () => {
        expect(getSimulationPrecisionError("")).toBeNull();
        expect(getSimulationPrecisionError(undefined)).toBeNull();
        expect(getSimulationPrecisionError(0.5)).toBeNull();
        expect(getSimulationPrecisionError("1")).toBeNull();
        expect(getSimulationPrecisionError(0)).toContain("between 0.01 and 20 pp");
        expect(getSimulationPrecisionError(25)).toContain("between 0.01 and 20 pp");
        expect(getSimulationPrecisionError("abc")).toContain("between 0.01 and 20 pp");
    });
});

describe("captured simulation convergence", () => {
    it("drops report-only fields before a captured policy is sent again", () => {
        const captured = {
            minRounds: 5_000,
            rtpTolerance: 0.001,
            checkIntervalRounds: 1_000,
            stableChecks: 3,
            checksPerformed: 20,
            consecutiveStableChecks: 0,
            achievedRtpHalfWidth: 0.04637057000112865,
        };
        expect(toSimulationConvergenceRequest(captured)).toEqual({
            minRounds: 5_000,
            rtpTolerance: 0.001,
            checkIntervalRounds: 1_000,
            stableChecks: 3,
        });
    });

    it("omits an absent stableChecks and refuses malformed captured values", () => {
        expect(toSimulationConvergenceRequest({minRounds: 1, rtpTolerance: 0.01, checkIntervalRounds: 1})).toEqual({
            minRounds: 1,
            rtpTolerance: 0.01,
            checkIntervalRounds: 1,
        });
        expect(toSimulationConvergenceRequest(undefined)).toBeUndefined();
        expect(toSimulationConvergenceRequest({minRounds: -1, rtpTolerance: 0.01, checkIntervalRounds: 1})).toBeUndefined();
        expect(toSimulationConvergenceRequest({minRounds: 1, rtpTolerance: 0, checkIntervalRounds: 1})).toBeUndefined();
        expect(toSimulationConvergenceRequest({minRounds: 1, rtpTolerance: 0.01, checkIntervalRounds: 0})).toBeUndefined();
        expect(toSimulationConvergenceRequest({minRounds: 1, rtpTolerance: 0.01, checkIntervalRounds: 1, stableChecks: 0})).toBeUndefined();
    });
});
