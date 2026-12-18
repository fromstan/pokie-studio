import type {SessionCommand} from "@fromstan/pokie-core";
import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import {
    createDraftPreviewPlaySession,
    findAnyWinDraftPreviewPlaySession,
    findFreeGamesDraftPreviewPlaySession,
    findSymbolWinDraftPreviewPlaySession,
    findWinningFreeGamesDraftPreviewPlaySession,
    spinDraftPreviewPlaySession,
    type PlaySpinResult,
} from "../api/apiClient";
import type {StudioRuntimeSessionView} from "../api/types";
import {useStudioApi} from "../context/StudioApiProvider";
import {errorMessage} from "../domain/errorMessage";

export type DraftPreviewPhase = "idle" | "starting" | "ready" | "error";

/**
 * Owns the Design Game Preview step's live Play session. It builds from the current in-memory draft
 * through Studio's draft-preview route; the session is replaced whenever the design content changes.
 */
export function useDraftPreviewSession({
    blueprint,
    active,
    ready,
}: {
    blueprint: Record<string, unknown>;
    active: boolean;
    ready: boolean;
}) {
    const fetchImpl = useStudioApi();
    const blueprintKey = useMemo(() => JSON.stringify(blueprint), [blueprint]);
    const requestIdRef = useRef(0);
    const startedKeyRef = useRef<string | undefined>(undefined);
    const sessionIdRef = useRef<string | undefined>(undefined);
    const sessionRef = useRef<StudioRuntimeSessionView | undefined>(undefined);
    const busyRef = useRef(false);
    const [phase, setPhase] = useState<DraftPreviewPhase>("idle");
    const [session, setSession] = useState<StudioRuntimeSessionView | undefined>(undefined);
    const [sessionId, setSessionId] = useState<string | undefined>(undefined);
    const [message, setMessage] = useState<string | undefined>(undefined);
    const [busy, setBusy] = useState(false);
    const [activity, setActivity] = useState<"spin" | "scenario" | undefined>(undefined);

    const setBusyState = useCallback((next: boolean) => {
        busyRef.current = next;
        setBusy(next);
        if (!next) setActivity(undefined);
    }, []);

    const clearSession = useCallback(() => {
        requestIdRef.current++;
        sessionIdRef.current = undefined;
        sessionRef.current = undefined;
        startedKeyRef.current = undefined;
        setBusyState(false);
        setSession(undefined);
        setSessionId(undefined);
        setPhase("idle");
        setMessage(undefined);
    }, [setBusyState]);

    const startSession = useCallback((key: string) => {
        const blueprintSnapshot = JSON.parse(key) as Record<string, unknown>;
        const requestId = ++requestIdRef.current;
        sessionIdRef.current = undefined;
        sessionRef.current = undefined;
        startedKeyRef.current = key;
        setBusyState(false);
        setSession(undefined);
        setSessionId(undefined);
        setMessage(undefined);
        setPhase("starting");
        createDraftPreviewPlaySession(fetchImpl, blueprintSnapshot)
            .then((result) => {
                if (requestId !== requestIdRef.current) return;
                if (result.status === "ok") {
                    sessionRef.current = result.session;
                    sessionIdRef.current = result.session.sessionId;
                    setSession(result.session);
                    setSessionId(result.session.sessionId);
                    setPhase("ready");
                    return;
                }
                setPhase("error");
                setMessage(result.status === "error" ? result.message : "Preview needs an active design.");
            })
            .catch((error: unknown) => {
                if (requestId !== requestIdRef.current) return;
                setPhase("error");
                setMessage(errorMessage(error));
            });
    }, [fetchImpl, setBusyState]);

    useEffect(() => {
        if (!active) {
            return undefined;
        }
        if (!ready) {
            clearSession();
            return undefined;
        }
        if (startedKeyRef.current === blueprintKey) {
            return undefined;
        }
        startSession(blueprintKey);
        return () => {
            requestIdRef.current++;
            if (sessionIdRef.current === undefined) startedKeyRef.current = undefined;
        };
    }, [active, blueprintKey, clearSession, ready, startSession]);

    const restart = useCallback(() => {
        startSession(blueprintKey);
    }, [blueprintKey, startSession]);

    const applyResult = useCallback((result: PlaySpinResult) => {
        if (result.status === "ok") {
            sessionRef.current = result.session;
            sessionIdRef.current = result.session.sessionId;
            setSession(result.session);
            setSessionId(result.session.sessionId);
            setPhase("ready");
            return;
        }
        if (result.status === "blocked" || result.status === "error") {
            if (result.session !== undefined) {
                sessionRef.current = result.session;
                sessionIdRef.current = result.session.sessionId;
                setSession(result.session);
            }
            setMessage(result.message);
            return;
        }
        if (result.status === "not-found") {
            sessionRef.current = undefined;
            sessionIdRef.current = undefined;
            setSession(undefined);
            setSessionId(undefined);
            setPhase("error");
            setMessage("This preview session expired. Start it again.");
            return;
        }
        if (result.status === "no-active-project") {
            setPhase("error");
            setMessage("Open a design before previewing it.");
        }
    }, []);

    const spin = useCallback((finish = false, selection: {bet?: number; mode?: string} = {}) => {
        const current = sessionRef.current;
        const sid = sessionIdRef.current;
        if (current === undefined || sid === undefined || busyRef.current) return;
        const requestId = globalThis.crypto?.randomUUID?.() ?? `preview-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        const pending = current.logicalRound?.status === "pending";
        const delivery = finish ? "composite" : "stepwise";
        let intent: Omit<SessionCommand, "kind" | "bet" | "mode"> & {requestId: string};
        if (current.logicalRoundDeliverySupported) {
            intent = pending && current.logicalRound !== undefined
                ? {requestId, delivery, continuation: {roundId: current.logicalRound.roundId, cursor: current.logicalRound.cursor}}
                : {requestId, delivery, roundId: requestId};
        } else {
            intent = {requestId};
        }
        const requestGeneration = ++requestIdRef.current;
        setBusyState(true);
        setActivity("spin");
        setMessage(undefined);
        spinDraftPreviewPlaySession(
            fetchImpl,
            sid,
            pending ? undefined : selection.bet,
            pending ? undefined : selection.mode,
            intent,
        )
            .then((result) => {
                if (requestGeneration !== requestIdRef.current) return;
                applyResult(result);
            })
            .catch((error: unknown) => {
                if (requestGeneration === requestIdRef.current) setMessage(errorMessage(error));
            })
            .finally(() => {
                if (requestGeneration === requestIdRef.current) setBusyState(false);
            });
    }, [applyResult, fetchImpl, setBusyState]);

    const runScenario = useCallback((
        kind: "any-win" | "symbol-win" | "free-games" | "free-games-win",
        selection: {bet?: number; mode?: string; symbolId?: string; matchCount?: number} = {},
    ) => {
        const current = sessionRef.current;
        const sid = sessionIdRef.current;
        if (current === undefined || sid === undefined || busyRef.current || current.logicalRound?.status === "pending") return;
        const requestGeneration = ++requestIdRef.current;
        setBusyState(true);
        setActivity("scenario");
        setMessage(undefined);
        const action = kind === "symbol-win"
            ? findSymbolWinDraftPreviewPlaySession(fetchImpl, sid, selection.symbolId ?? "", selection.bet, selection.mode, selection.matchCount)
            : kind === "free-games"
                ? findFreeGamesDraftPreviewPlaySession(fetchImpl, sid, selection.bet, selection.mode)
                : kind === "free-games-win"
                    ? findWinningFreeGamesDraftPreviewPlaySession(fetchImpl, sid, selection.bet, selection.mode)
                    : findAnyWinDraftPreviewPlaySession(fetchImpl, sid, selection.bet, selection.mode);
        action
            .then((result) => {
                if (requestGeneration !== requestIdRef.current) return;
                applyResult(result);
            })
            .catch((error: unknown) => {
                if (requestGeneration === requestIdRef.current) setMessage(errorMessage(error));
            })
            .finally(() => {
                if (requestGeneration === requestIdRef.current) setBusyState(false);
            });
    }, [applyResult, fetchImpl, setBusyState]);

    const clearMessage = useCallback(() => setMessage(undefined), []);

    return {phase, session, sessionId, message, busy, activity, spin, runScenario, restart, clearMessage};
}
