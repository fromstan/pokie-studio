import {MathDefinitionDiffPreview} from "../common/MathDefinitionDiffPreview";
import {Text} from "@mantine/core";
import {IconChecklist, IconEye} from "@tabler/icons-react";
import {useEffect, useRef, useState} from "react";
import {previewGameModel} from "../../api/apiClient";
import type {GameModelProjection} from "../../api/types";
import {useStudioApi} from "../../context/StudioApiProvider";
import {errorMessage} from "../../domain/errorMessage";
import type {BlueprintSectionId} from "../../domain/interpret/BlueprintSections";
import {isStudioOriginError, STUDIO_ORIGIN_ERROR_HELP, STUDIO_ORIGIN_ERROR_MESSAGE} from "../../domain/studioOriginError";
import {ErrorState} from "../common/ErrorState";
import {LoadingState} from "../common/LoadingState";
import {PageSection} from "../common/PageSection";
import {GameModelSections} from "../project/GameModelSections";
import {SummaryCard} from "./SummaryShared";
import {SummaryModelView} from "./SummaryModelView";
import {isLineWinModel} from "./WinModelControls";
import {symbolArtworkFromBlueprint} from "../common/SymbolPresentation";

type PreviewState = {status: "idle"} | {status: "loading"} | {status: "error"; message: string} | {status: "loaded"; projection: GameModelProjection};

// The core projection reports the engine's built-in horizontal lines when a line-model blueprint
// omits "paylines". Studio now always authors that field explicitly (empty on a new design), so the
// preview should describe the draft -- zero paylines to add -- rather than an invisible engine fallback.
function authoredPaylineProjection(
    projection: GameModelProjection,
    blueprint: Record<string, unknown>,
): GameModelProjection {
    if (!isLineWinModel(blueprint)) return projection;
    const authored = blueprint.paylines;
    if (Array.isArray(authored) && authored.length > 0) return projection;
    if (projection.layout.status !== "available") return projection;
    return {
        ...projection,
        layout: {
            ...projection.layout,
            data: {...projection.layout.data, paylineCount: 0, paylines: []},
        },
    };
}

// Design Game's own live preview of the exact same read-only Game Model view the Project Workspace's
// Game Model tab shows for a saved Blueprint project (GameModelTab.tsx) -- both render GameModelSections
// over a GameModelProjection, and both projections come from the exact same core
// buildGameModelProjection() (see StudioBlueprintService.previewGameModel's own doc comment for how this
// panel's own POST reaches it directly against the in-editor draft, with no save/build round trip in
// between). The Summary step shows the model immediately; it loads whenever that step is active and
// aborts when the author leaves it.
export function GameModelPreviewPanel({
    blueprint,
    sourcePath,
    revision,
    embedded = false,
    active = true,
    onEditSection,
}: {
    blueprint: unknown;
    sourcePath?: string;
    revision?: number;
    embedded?: boolean;
    /** The Overview step is selected; hidden steps do not keep a preview request running. */
    active?: boolean;
    onEditSection?: (section: BlueprintSectionId) => void;
}) {
    const fetchImpl = useStudioApi();
    const [state, setState] = useState<PreviewState>({status: "idle"});
    const lifecycle = useRef({generation: 0, active: undefined as AbortController | undefined});
    // Undefined keeps the Reels section's own default, reproducible "symbolWeights"/"default" sample --
    // see GameModelTab's own `sharedWeightsSampleSeed` doc comment for why this is only ever set by the
    // "New sample" action below.
    const [sharedWeightsSampleSeed, setSharedWeightsSampleSeed] = useState<number>();
    // Unknown until the first settled comparison. Unchanged hides the whole card; a later edit keeps
    // the previous decision until the new comparison settles, avoiding a flicker on every keystroke.
    const [sourceComparison, setSourceComparison] = useState<"unknown" | "unchanged" | "changed" | "error">("unknown");

    // Both completed and pending previews belong to one applied draft/source. Keep the request guard as
    // well as abort: a transport may still deliver an obsolete response. The Summary step is the only
    // consumer, so loading it is the action that asks for the model -- there is no separate button.
    useEffect(() => {
        const requests = lifecycle.current;
        requests.generation++;
        requests.active?.abort();
        requests.active = undefined;
        if (!active) {
            setState({status: "idle"});
            return undefined;
        }
        const controller = new AbortController();
        requests.active = controller;
        const generation = requests.generation;
        const isCurrent = (): boolean => requests.generation === generation && !controller.signal.aborted;
        setState({status: "loading"});
        previewGameModel(fetchImpl, blueprint, sharedWeightsSampleSeed, controller.signal)
            .then((projection) => {
                if (isCurrent()) setState({status: "loaded", projection});
            })
            .catch((error: unknown) => {
                if (isCurrent()) setState({status: "error", message: errorMessage(error)});
            });
        return () => {
            requests.generation++;
            controller.abort();
        };
    }, [active, blueprint, fetchImpl, revision, sharedWeightsSampleSeed, sourcePath]);

    function handleNewSample(): void {
        setSharedWeightsSampleSeed(Math.floor(Math.random() * 1_000_000));
    }

    const blueprintRecord = typeof blueprint === "object" && blueprint !== null && !Array.isArray(blueprint)
        ? blueprint as Record<string, unknown>
        : {};

    const artwork = symbolArtworkFromBlueprint(blueprintRecord);
    const content = (
        <>
            {!embedded && (
                <Text size="xs" c="dimmed" mb="xs">
                    Read-only preview of the fields that will be saved. Use Play after saving to try a round.
                </Text>
            )}
            {state.status === "error" && (
                <ErrorState
                    message={isStudioOriginError(state.message)
                        ? STUDIO_ORIGIN_ERROR_MESSAGE
                        : "We couldn't build this game model preview. Check the game design, then try previewing it again."}
                    detail={isStudioOriginError(state.message) ? STUDIO_ORIGIN_ERROR_HELP : state.message}
                />
            )}
            {state.status === "loading" && <LoadingState label="Building preview…" />}
            {state.status === "loaded" && (
                embedded ? (
                    <SummaryModelView
                        projection={authoredPaylineProjection(state.projection, blueprintRecord)}
                        blueprint={blueprintRecord}
                        artwork={artwork}
                        reelsSampleControls={{onNewSample: handleNewSample, loading: false}}
                        onEditSection={onEditSection}
                    />
                ) : (
                    <GameModelSections
                        projection={authoredPaylineProjection(state.projection, blueprintRecord)}
                        reelsSampleControls={{onNewSample: handleNewSample, loading: false}}
                    />
                )
            )}
            {sourcePath !== undefined && sourcePath.length > 0 && (
                <div hidden={sourceComparison === "unknown" || sourceComparison === "unchanged"}>
                    <SummaryCard
                        title="Saved source comparison"
                        icon={<IconChecklist size={17} stroke={1.7} aria-hidden="true" />}
                        className="studio-summary-diff-card"
                    >
                        <MathDefinitionDiffPreview sourcePath={sourcePath} draft={blueprint} revision={revision} autoCompare onComparisonStateChange={setSourceComparison} />
                    </SummaryCard>
                </div>
            )}
        </>
    );
    return embedded
        ? <div data-pokie-model-preview="true">{content}</div>
        : <PageSection legend="Design review" icon={<IconEye size={18} stroke={1.7} />}>{content}</PageSection>;
}
