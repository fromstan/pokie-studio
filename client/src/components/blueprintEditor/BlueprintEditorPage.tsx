import {Alert, Anchor, Badge, Button, Collapse, Drawer, Group, Menu, SegmentedControl, Tabs, Text, Title} from "@mantine/core";
import {notifications} from "@mantine/notifications";
import {useDisclosure} from "@mantine/hooks";
import {IconArrowLeft, IconChecklist, IconCopy, IconCopyPlus, IconDeviceFloppy, IconPlayerPlay, IconRestore, IconSettings, IconSparkles} from "@tabler/icons-react";
import {useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode} from "react";
import {useLocation, useNavigate} from "react-router-dom";
import {checkBlueprintSource, generateRandomBlueprint, loadBlueprint, previewBlueprintMath, saveBlueprint, saveManagedBlueprint, validateBlueprint} from "../../api/apiClient";
import type {ParSheetConversionEvidence, StudioProjectRegistryView, ValidationIssue} from "../../api/types";
import {useAllowNextDesignNavigation} from "../../context/DesignNavigationGuardContext";
import {BlueprintFieldIssuesProvider} from "../../context/BlueprintFieldIssuesContext";
import {useStudioApi} from "../../context/StudioApiProvider";
import {clearPersistedBlueprintDraft, loadPersistedBlueprintDraft, savePersistedBlueprintDraft, type PersistedBlueprintDraft} from "../../domain/blueprintDraftStorage";
import {createBlankBlueprint, createRecommendedBlueprint} from "../../domain/blueprintEditorState";
import {
    BLUEPRINT_SECTIONS,
    classifyIssuesBySection,
    sectionForFieldIssueKey,
    type BlueprintSectionId,
} from "../../domain/interpret/BlueprintSections";
import {hasEmptyPaytable, applyBlueprintValidationPolicy} from "../../domain/interpret/BlueprintValidationPolicy";
import {clusterGridBounds, extendClusterPaytable} from "../../domain/clusterPaytable";
import {errorMessage} from "../../domain/errorMessage";
import {balanceMetricsFromView, type PaytableBalanceNotice, type PaytableBalanceScope} from "../../domain/paytableBalance";
import {
    describeExistingProjectOpenError,
    describeManagedSaveFailure,
    describePathActionError,
} from "../../domain/pathActionError";
import {
    describeLoadResult,
    describeSaveManagedResult,
    describeSaveResult,
    describeValidation,
    type BlueprintLoadView,
    type BlueprintSaveView,
    type BlueprintValidationView,
} from "../../domain/interpret/BlueprintEditor";
import type {BuiltBlueprintSnapshot} from "../../domain/interpret/Home";
import {useBlueprintEditor, type BlueprintMutate} from "../../hooks/useBlueprintEditor";
import {useConfirm} from "../../hooks/useConfirm";
import {useDoubleSubmitGuard} from "../../hooks/useDoubleSubmitGuard";
import {useDesignFocusVisibility} from "../../hooks/useDesignFocusVisibility";
import {readFreeGames} from "../../domain/blueprintFormOps";
import {
    FIXABLE_SECTION_LABELS,
    fixAllMissingBlueprintValues,
    fixBlueprintMissingSection,
    hasFixableMissingValues,
    type FixableBlueprintSection,
} from "../../domain/fixMissingBlueprint";
import {ProjectSwitchCancelledError, useConfirmedProjectOpen, useOpenProject} from "../../hooks/useOpenProject";
import {CopyableProjectPath} from "../common/CopyableProjectPath";
import {ErrorState} from "../common/ErrorState";
import {QuickActions} from "../common/QuickActions";
import {RecoveryNotice} from "../common/RecoveryNotice";
import {BetsList} from "./BetsList";
import {BlueprintBuildPanel} from "./BlueprintBuildPanel";
import {BlueprintJsonPanel} from "./BlueprintJsonPanel";
import {BlueprintLoadSaveControls} from "./BlueprintLoadSaveControls";
import {BlueprintValidationPanel} from "./BlueprintValidationPanel";
import {MathSnapshotPanel, type BlueprintMathPreviewStatus} from "./MathSnapshotPanel";
import {DraftPreviewPanel} from "./DraftPreviewPanel";
import {GameModelPreviewPanel} from "./GameModelPreviewPanel";
import {StartingPointPanel} from "./StartingPointPanel";
import {LayoutFieldset} from "./LayoutFieldset";
import {MetadataFieldset} from "./MetadataFieldset";
import {NewBlueprintDialog} from "./NewBlueprintDialog";
import {ParSheetImportExportPanel} from "./ParSheetImportExportPanel";
import {PaylinesEditor} from "./PaylinesEditor";
import {PaytableEditor} from "./PaytableEditor";
import {ReelGenerationModeSelector} from "./ReelGenerationModeSelector";
import {SaveAsNewProjectModal} from "./SaveAsNewProjectModal";
import {SectionedFormEditor, friendlyReviewMessage} from "./SectionedFormEditor";
import {SymbolsTable} from "./SymbolsTable";
import {isLineWinModel} from "./WinModelControls";

type StarterModeNotice = "ways" | "clusters";

type DeveloperTab = "files" | "json" | "par" | "build";

type ShapeBalanceNotice =
    | {status: "idle"}
    | {status: "loading"; phase: "before" | "after"; processed?: bigint; total?: bigint}
    | ({status: "ok"; rtp: number} & Extract<PaytableBalanceNotice, {status: "ok"}>)
    | {status: "error"; message: string};

function starterModeTitle(mode: StarterModeNotice): string {
    switch (mode) {
        case "ways": return "243-ways";
        case "clusters": return "Clusters";
        default: return "Starter";
    }
}

/** The retained draft's own Game id, used only to adopt a pre-scope draft for the same project. */
function blueprintInfoId(blueprint: Record<string, unknown>): string | undefined {
    const info = blueprint.info;
    if (info === null || typeof info !== "object") return undefined;
    const id = (info as Record<string, unknown>).id;
    return typeof id === "string" && id.length > 0 ? id : undefined;
}

type BlueprintMode = "form" | "json";
type DebouncedCallbackTimer = {
    schedule: (callback: () => void, delayMs: number) => void;
    cancel: () => void;
    isScheduled: () => boolean;
};

// The guided Design Game editor's own auto-validate debounce (see the revision-bump effect below) --
// long enough that a normal typing burst (several field edits/blurs in quick succession) collapses into
// one request once the user actually pauses, short enough that the "stale" freshness state (see
// BlueprintValidationView's own doc comment) never lingers long enough to read as broken. Only ever
// scheduled in guided mode -- the raw/non-guided editor keeps its existing manual-only "Validate" button.
const AUTO_VALIDATE_DEBOUNCE_MS = 600;
// One entry per field edit; enough to recover a normal paytable experiment without retaining the
// entire editing session in memory.

function useDebouncedCallbackTimer(): DebouncedCallbackTimer {
    const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const cancel = useCallback((): void => {
        if (timerRef.current !== undefined) {
            clearTimeout(timerRef.current);
            timerRef.current = undefined;
        }
    }, []);
    const schedule = useCallback(
        (callback: () => void, delayMs: number): void => {
            cancel();
            timerRef.current = setTimeout(() => {
                timerRef.current = undefined;
                callback();
            }, delayMs);
        },
        [cancel],
    );
    const isScheduled = useCallback((): boolean => timerRef.current !== undefined, []);
    useEffect(() => cancel, [cancel]);
    return {schedule, cancel, isScheduled};
}

// The guided editor's own background check for the opened Blueprint source changing *externally* (see
// sourceVersionRef's own doc comment below) -- same 500ms interval useSimulationPoll/useReplayPoll/
// useProjectContext already use for their own real, setTimeout-based polling (see this project's own
// jest setupTests.ts doc comment), just uncapped in duration: unlike those (each polling a bounded job
// to completion), there's no natural end condition here beyond this page unmounting or the watched
// source itself being cleared (a New/Random/PAR-import replace, or an Undo).
const SOURCE_CHECK_POLL_MS = 500;

// The two ways this session's background source-check poll (see the poll effect below) can find the
// persisted Blueprint source no longer matching what this session believes it last confirmed:
// "changed" (a hand edit, another Studio tab, a CLI command -- the file itself still exists and reads
// fine, just isn't what was last confirmed) or "unavailable" (deleted, moved, or no longer valid JSON).
type SourceDrift = {kind: "changed"} | {kind: "unavailable"; message: string};

// A blank design is still setup, not a broken game. Clearing its identity should stay as calm as
// the initial blank screen, even though the draft now has a later revision.
function isStructurallyBlank(blueprint: Record<string, unknown>): boolean {
    const symbols = blueprint.symbols;
    const paytable = blueprint.paytable;
    return (!Array.isArray(symbols) || symbols.length === 0)
        && (typeof paytable !== "object" || paytable === null || Array.isArray(paytable) || Object.keys(paytable).length === 0);
}

// `guided`/`initialPath`/`initialParSheetPath` are purely additive -- omitted (the removed "Advanced
// Tools" raw editor's own usage), this component renders exactly as it always has. `guided` adds a step
// indicator + next-step hint and tucks JSON mode/Load-by-path/Save/PAR Sheet Import-Export/package builds
// behind a "developer tools" disclosure. Create saves the draft and opens its workspace;
// exporting a package works directly off the draft without requiring a saved source. `initialPath`, when set, auto-loads that blueprint
// on mount, reusing the exact same handleLoad a manual Load click would use. `initialParSheetPath` (set
// when Home's own Projects "Import Project" action detects a PAR sheet -- see HomePage's own doc
// comment) opens the advanced disclosure and hands the path to ParSheetImportExportPanel, which
// auto-runs Import against it on mount.
export function BlueprintEditorPage({
    guided = false,
    initialPath,
    returnTo,
    returnLabel,
    initialParSheetPath,
    recoverParImport = false,
    recoveryRequest,
    recoveryGuardedByNavigation = false,
    initialBuildOutDir,
    onDirtyChange,
    onManagedProjectSaved,
    onParImportSettled,
    isVisible = true,
    embedded = false,
    titleAction,
    onProjectSaved,
    visibleDesignSections,
    onRequestSection,
    sectionRequest,
    onlyDesignSection,
}: {
    guided?: boolean;
    initialPath?: string;
    /** A page to return to when this design was opened from an existing project or the Projects list. */
    returnTo?: string;
    /** Visible name for that return destination, e.g. "Back to project". */
    returnLabel?: string;
    initialParSheetPath?: string;
    /** A retained job restores its path for inspection but must not re-run Import automatically. */
    recoverParImport?: boolean;
    recoveryRequest?: Readonly<Record<string, unknown>>;
    /** Home blocks recovery route transitions before replacing a dirty mounted draft. */
    recoveryGuardedByNavigation?: boolean;
    /** Only Design build recovery supplies a package destination; PAR recovery uses a file path. */
    initialBuildOutDir?: string;
    onDirtyChange?: (dirty: boolean) => void;
    onManagedProjectSaved?: (registeredProject?: StudioProjectRegistryView) => void;
    /** Home refreshes its job observation after a PAR import reaches a terminal response. */
    onParImportSettled?: () => void;
    isVisible?: boolean;
    /** Render inside the saved-project workspace: no new-game starts, and Save stays in place. */
    embedded?: boolean;
    /** Project-shell masthead action rendered at the far right of the game-name row. */
    titleAction?: ReactNode;
    /** Called after a successful embedded save so the project shell can invalidate stale results. */
    onProjectSaved?: (path: string) => void;
    /** Restrict the section rail when the project shell owns Overview and Preview as top-level tabs. */
    visibleDesignSections?: readonly BlueprintSectionId[];
    /**
     * Project-shell hosts own which sections exist (Overview and Preview render the embedded editor
     * with a single `onlyDesignSection`), so an Overview card's Edit must ask the shell to switch to
     * the design tab instead of flipping local state the embedded editor would bounce back.
     */
    onRequestSection?: (section: BlueprintSectionId) => void;
    /** A section request from that shell, applied once per nonce. */
    sectionRequest?: {section: BlueprintSectionId; nonce: number};
    /** Render one section only (project-shell Overview or Preview). */
    onlyDesignSection?: BlueprintSectionId;
} = {}) {
    const designRegion = useRef<HTMLDivElement>(null);
    useDesignFocusVisibility(designRegion, guided && isVisible);
    const fetchImpl = useStudioApi();
    const openWithConfirmation = useConfirmedProjectOpen();
    const openProject = useOpenProject();
    const navigate = useNavigate();
    const location = useLocation();
    const designStarted = (location.state as {pokieDesignStarted?: boolean} | null)?.pokieDesignStarted === true;
    const allowNextDesignNavigation = useAllowNextDesignNavigation();
    const confirm = useConfirm();
    // Design Game opens on a real, immediately playable Recommended Project. The raw editor remains
    // intentionally blank when used outside this guided entry point.
    const editor = useBlueprintEditor(guided ? createRecommendedBlueprint() : undefined);
    const [activeDesignSection, setActiveDesignSection] = useState<BlueprintSectionId>(embedded ? "review" : "basics");
    // A wholesale replacement normally returns to Basics. Blank and "Create a random game" ask for
    // Overview instead, so the author lands on the complete picture before editing fields. An embedded
    // saved-project editor also opens on its Overview.
    const nextDesignSectionRef = useRef<BlueprintSectionId | undefined>(undefined);
    // Set by a shell section request (Overview card Edit): a wholesale reload that follows must land
    // on the requested section instead of falling back to the embedded Overview default.
    const pendingSectionRef = useRef<BlueprintSectionId | undefined>(undefined);
    useEffect(() => {
        if (onlyDesignSection !== undefined) {
            setActiveDesignSection(onlyDesignSection);
        }
    }, [onlyDesignSection]);
    // A shell-level Overview card's Edit arrives as a new request: open exactly that section once,
    // after the shell has switched away from its single-section Overview/Preview view.
    const lastSectionRequest = useRef(0);
    useEffect(() => {
        if (sectionRequest === undefined || sectionRequest.nonce === lastSectionRequest.current) return;
        lastSectionRequest.current = sectionRequest.nonce;
        pendingSectionRef.current = sectionRequest.section;
        setActiveDesignSection(sectionRequest.section);
    }, [sectionRequest]);
    useEffect(() => {
        // A wholesale replacement starts a fresh editing lifetime: return to the requested section
        // (Overview for a new blank/random game or an embedded saved project, Basics otherwise) and
        // discard every local numeric draft.
        const nextSection = pendingSectionRef.current ?? nextDesignSectionRef.current ?? (embedded ? "review" : "basics");
        pendingSectionRef.current = undefined;
        nextDesignSectionRef.current = undefined;
        setActiveDesignSection(nextSection);
        fieldIssuesRef.current = {};
        setFieldIssues({});
    }, [editor.formGeneration, embedded]);
    const [mode, setMode] = useState<BlueprintMode>("form");
    const [blueprintPath, setBlueprintPath] = useState<string>();
    const [recoveredDestination, setRecoveredDestination] = useState<string>();
    const [buildOutDir, setBuildOutDir] = useState<string>();
    // A replacement invalidates pending Load/Save responses as well as source observers.
    const draftIdentityRef = useRef(0);
    const [draftIdentity, setDraftIdentity] = useState(0);
    const isCurrentDraft = useCallback(() => draftIdentity === draftIdentityRef.current, [draftIdentity]);
    const [overwriteConfirmedForPath, setOverwriteConfirmedForPath] = useState<string>();
    const [loadView, setLoadView] = useState<BlueprintLoadView>({status: "idle"});
    const [saveView, setSaveView] = useState<BlueprintSaveView>({status: "idle"});
    // The guided flow's own prominent "Save" action (see handleGuidedSave below) -- kept separate from
    // `saveView` above since that one renders inside the developer-tools drawer and would be invisible
    // whenever this action's own result needs to be seen.
    const [managedSaveView, setManagedSaveView] = useState<BlueprintSaveView>({status: "idle"});
    const [workspaceOpenError, setWorkspaceOpenError] = useState<string>();
    const [existingProjectOpenError, setExistingProjectOpenError] = useState<string>();
    const [workspaceOpenPending, setWorkspaceOpenPending] = useState(false);
    // A successful managed save immediately continues into its Workspace. Keep that terminal
    // navigation separate from the creator's save-result UI: once the Workspace has accepted the
    // project, an older creator result must not remain (or reappear) beside the Workspace outcome.
    const workspaceOpenRequestIdRef = useRef(0);
    const [showManagedConflictComparison, setShowManagedConflictComparison] = useState(false);
    const [validationView, setValidationView] = useState<BlueprintValidationView>({status: "idle"});
    // Keep the action disabled while a known-blocked draft is re-checked. Without this, every edit on
    // an invalid design briefly re-enabled Save during "checking", then disabled it again when the same
    // errors came back -- a visible on/off flicker while typing.
    const lastValidationBlockedRef = useRef(false);
    // The exact revision produced by a fresh "Start from scratch" choice. Until the author edits it, the
    // editor stays calm: no auto-validation, no red field errors, and a single neutral next-step hint.
    const blankStartRevisionRef = useRef<number | undefined>(undefined);
    useEffect(() => {
        if (validationView.status === "invalid" || validationView.status === "error" || validationView.status === "inconclusive") {
            lastValidationBlockedRef.current = true;
        } else if (validationView.status === "ok") {
            lastValidationBlockedRef.current = false;
        }
    }, [validationView.status]);
    // Numeric fields keep the exact invalid draft visible while the author corrects it. Those drafts
    // are not in the Blueprint yet, so the page must know about them: otherwise a Save could persist
    // the last valid value while the screen still showed the rejected one.
    const [fieldIssues, setFieldIssues] = useState<Record<string, string>>({});
    const fieldIssuesRef = useRef<Record<string, string>>({});
    // Server validation and the authored-payline requirement stay quiet while the author fills the
    // form. The first Save click reveals them; field-level input errors remain immediate.
    const [validationRevealed, setValidationRevealed] = useState(() =>
        initialPath !== undefined || initialParSheetPath !== undefined || recoveryRequest !== undefined);
    // Only an explicit Create/Save click may move focus to the first problem. Ordinary edits trigger
    // background validation too, and that must never pull the author out of the section they are using.
    const [validationFocusRequest, setValidationFocusRequest] = useState(0);
    // Home keeps this editor mounted while switching between projects and tabs. A saved or imported
    // source can arrive after mount, and its validation must be visible immediately.
    useEffect(() => {
        if (initialPath !== undefined || initialParSheetPath !== undefined || recoveryRequest !== undefined) {
            setValidationRevealed(true);
        }
    }, [initialPath, initialParSheetPath, recoveryRequest]);
    const hasFieldIssues = Object.keys(fieldIssues).length > 0;
    const fieldIssueEntries = (() => {
        const seen = new Set<BlueprintSectionId>();
        const entries: {section?: BlueprintSectionId; label: string; message: string}[] = [];
        for (const [key, message] of Object.entries(fieldIssues)) {
            const section = sectionForFieldIssueKey(key);
            if (section !== undefined && seen.has(section)) continue;
            if (section !== undefined) seen.add(section);
            entries.push({
                section,
                label: section === undefined ? "Form" : BLUEPRINT_SECTIONS.find((candidate) => candidate.id === section)?.label ?? "Form",
                message,
            });
        }
        return entries;
    })();
    const reportFieldIssue = useCallback((key: string, message: string | undefined): void => {
        const current = fieldIssuesRef.current;
        if (message === undefined) {
            if (!(key in current)) return;
            const next = {...current};
            Reflect.deleteProperty(next, key);
            fieldIssuesRef.current = next;
            setFieldIssues(next);
            return;
        }
        if (current[key] === message) return;
        const next = {...current, [key]: message};
        fieldIssuesRef.current = next;
        setFieldIssues(next);
    }, []);
    // A click on the guided primary action must survive the field blur that starts its own
    // validation. Keep the intent while the check runs, then save the validated revision instead
    // of silently dropping the click (the button used to become disabled between mousedown and
    // click, so the click never reached the handler).
    const [guidedSavePending, setGuidedSavePending] = useState(false);
    const guidedSaveStartedRef = useRef(false);
    const guidedSaveTuneRef = useRef(false);
    const beginValidatedGuidedSaveRef = useRef<() => void>(() => undefined);
    const [mathPreviewStatus, setMathPreviewStatus] = useState<BlueprintMathPreviewStatus>("idle");
    // Read this tab's recovery slot once on mount. An explicit source route owns its initial
    // document, so its draft is scoped to that exact source. Same-tab refresh restores it
    // automatically below: asking "Restore/Discard?" for work the browser just retained made the
    // page look as though it had already lost the design.
    const draftScope = initialPath;
    const [retainedDraft] = useState<PersistedBlueprintDraft | undefined>(() =>
        guided && recoveryRequest === undefined && initialParSheetPath === undefined
            ? loadPersistedBlueprintDraft(draftScope)
            : undefined);
    // Drafts written before project scoping lived in the single unscoped slot. It can only be adopted
    // after the project loads, and only when its Game id is the project's own id.
    const [legacyDraft] = useState<PersistedBlueprintDraft | undefined>(() =>
        draftScope === undefined || !guided || recoveryRequest !== undefined || initialParSheetPath !== undefined
            ? undefined
            : loadPersistedBlueprintDraft());
    const [restoredDraftNotice, setRestoredDraftNotice] = useState(retainedDraft !== undefined && draftScope === undefined);
    const autoRestoredDraftRef = useRef(false);
    // The persistent "last successful build" record BlueprintBuildPanel renders -- kept here, not inside
    // that panel's own local state, so it survives that panel's own key={`build-${formGeneration}`}
    // remount on a "Restore built blueprint" (itself a wholesale replace, see handleRestoreBuilt below).
    // Cleared on every wholesale replace *except* a restore -- New/Load/Random/a PAR import all make the
    // draft describe a different blueprint than whatever was last built, so showing that old build's
    // summary (and offering to "restore" back to it) would be actively misleading.
    const [builtSnapshot, setBuiltSnapshot] = useState<BuiltBlueprintSnapshot | undefined>(undefined);
    // The .xlsx PAR sheet workbook this draft was Applied from (see handleApplyImportedBlueprint below),
    // undefined for a draft that was never touched by a PAR import -- carried forward through edits, the
    // guided flow's own first Save (as `sourceWorkbookPath`, see handleGuidedSave), a browser-refresh draft
    // recovery (see blueprintDraftStorage's own PersistedBlueprintDraft), and the New flow's own Undo, so
    // "Imported from PAR" stays true of this draft's identity through the whole Apply -> Save ->
    // reopen-from-Projects lifecycle rather than only for the one request that happens to run right after
    // Apply. Deliberately NOT cleared by a successful guided Save -- the whole point is that this project's
    // provenance survives being saved, exactly like the persisted StudioProjectRegistryEntry it produced
    // (see StudioProjectRegistryEntry's own doc comment).
    const [importedFromParSheetPath, setImportedFromParSheetPath] = useState<string | undefined>(undefined);
    const [parConversionEvidence, setParConversionEvidence] = useState<ParSheetConversionEvidence | undefined>(undefined);
    // `losslessEligible` belongs to the exact imported document.  Keep the
    // import revision separately so ordinary editor mutations cannot keep a
    // green lossless claim in local draft persistence while the save request
    // is waiting for the server's hash check.
    const importedParBlueprintRevisionRef = useRef<number | undefined>(undefined);
    const loadGuard = useDoubleSubmitGuard();
    const saveGuard = useDoubleSubmitGuard();
    const {begin: beginValidate, end: endValidate, isBlocked: isValidateBlocked} = useDoubleSubmitGuard();
    const [developerToolsOpened, {open: openDeveloperToolsDrawer, close: closeDeveloperToolsDrawer}] = useDisclosure(Boolean(initialParSheetPath || recoveryRequest !== undefined));
    const [developerTab, setDeveloperTab] = useState<DeveloperTab>(initialParSheetPath || recoveryRequest !== undefined ? "par" : "files");
    const openDeveloperTools = useCallback((tab: DeveloperTab = "files"): void => {
        setDeveloperTab(tab);
        openDeveloperToolsDrawer();
    }, [openDeveloperToolsDrawer]);
    // The guided landing's three launch cards disappear once the author has committed to a path or
    // started editing. They are a launcher, not a permanent banner on top of every later screen.
    const [startingPointDismissed, setStartingPointDismissed] = useState(false);
    const [starterModeNotice, setStarterModeNotice] = useState<StarterModeNotice | undefined>(undefined);
    useEffect(() => {
        // A wholesale draft replacement (Blank, Random, Load, restore, Undo, Back to starts) is no
        // longer the layout the starter notice described. Ways/Clusters use a direct mutate and keep
        // their own formGeneration, so their notice stays until dismissed or replaced.
        setStarterModeNotice(undefined);
    }, [editor.formGeneration]);
    const [freeGamesBalanceOffer, setFreeGamesBalanceOffer] = useState(false);
    const [shapeBalanceNotice, setShapeBalanceNotice] = useState<ShapeBalanceNotice>({status: "idle"});
    const [saveAsNewProjectOpen, setSaveAsNewProjectOpen] = useState(false);
    const shapeBalanceRequestRef = useRef(0);
    const shapeBalanceAbortRef = useRef<AbortController | undefined>(undefined);
    const latestBlueprintContentRef = useRef(JSON.stringify(editor.state.blueprint));
    useEffect(() => {
        latestBlueprintContentRef.current = JSON.stringify(editor.state.blueprint);
        if (readFreeGames(editor.state.blueprint) === undefined) setFreeGamesBalanceOffer(false);
    }, [editor.state.blueprint]);
    useEffect(() => {
        shapeBalanceAbortRef.current?.abort();
        setShapeBalanceNotice({status: "idle"});
    }, [starterModeNotice]);
    useEffect(() => () => shapeBalanceAbortRef.current?.abort(), []);
    // The PAR path from Projects -> "Open in Start a game" is a one-shot request. Once the user
    // replaces the draft with Blank/Starter/Random/Load, it must not auto-import again into the new
    // draft and leave a stale "Imported — not applied yet" panel beside unrelated content.
    const [pendingParSheetPath, setPendingParSheetPath] = useState(initialParSheetPath);
    useEffect(() => {
        setPendingParSheetPath(initialParSheetPath);
    }, [initialParSheetPath]);
    // useDisclosure's own initial value above only ever covers a fresh mount -- Projects -> Design (both
    // under the same `/home/:tab` route, see HomePage's own routing doc comment) never remounts this page,
    // so a *second* "Import Project" -> "Open in Design Game" click while already on the Design tab would
    // otherwise land on a PAR sheet hidden inside the developer-tools drawer (whose PAR tab is not the
    // active one) and never reveal ParSheetImportExportPanel's auto-import effect. Reacting to
    // initialParSheetPath itself, not just reading it once, closes that gap the same way
    // ParSheetImportExportPanel's own initialImportPath effect below now does.
    useEffect(() => {
        if (initialParSheetPath || recoveryRequest !== undefined) {
            openDeveloperTools("par");
        }
    }, [initialParSheetPath, openDeveloperTools, recoveryRequest]);
    const [newDialogOpened, {open: openNewDialogRaw, close: closeNewDialog}] = useDisclosure(false);
    const [newDialogInitialStep, setNewDialogInitialStep] = useState<"choose" | "random">("choose");
    const openNewDialog = (): void => {
        setNewDialogInitialStep("choose");
        openNewDialogRaw();
    };
    const [createRandomGamePending, setCreateRandomGamePending] = useState(false);
    // A single-level "undo" for the New flow's own Blank/Generate random replace -- see
    // handleChooseBlank/handleUseRandomBlueprint below for where this is captured, and
    // handleUndoReplace for the restore itself. `validAtRevision` is the revision the replace itself
    // produced (see loadBlueprintEditorState's own "always fromRevision + 1"): any further edit bumps
    // `editor.state.revision` past it, which is what makes the "Undo" banner disappear on its own the
    // moment the user commits to the new draft by editing it, without a separate reset effect.
    const [undoSnapshot, setUndoSnapshot] = useState<
        | {
              blueprint: unknown;
              path: string | undefined;
              overwriteConfirmedForPath: string | undefined;
              wasClean: boolean;
              builtSnapshot: BuiltBlueprintSnapshot | undefined;
              validAtRevision: number;
              importedFromParSheetPath: string | undefined;
          }
        | undefined
    >(undefined);

    // Dirty-tracking: `cleanRevisionRef` is the last revision known to be "safe" -- freshly loaded or
    // freshly saved, i.e. matches the source blueprint on disk -- any revision past it means there are
    // edits unsaved to disk. Deliberately NOT also "freshly built": building a package is a separate fact
    // from saving the source (see BlueprintBuildPanel's own `onBuilt` doc comment), so it must never mark
    // this clean -- doing so used to hide a genuinely unsaved draft's own unsaved-changes warning the
    // moment it happened to build successfully. New/Load reset it via `nextFormGenerationIsClean`
    // (consumed in the formGeneration effect below, since only a *post-commit* read of
    // `editor.state.revision` is correct there -- see the stabilization-pass plan for why manual `+1`
    // arithmetic in the click handler isn't reliable). A successful JSON-textarea apply also bumps
    // formGeneration but is deliberately NOT treated as clean -- it's still an unsaved edit, just a
    // wholesale one.
    const cleanRevisionRef = useRef(editor.state.revision);
    const editorRevisionRef = useRef(editor.state.revision);
    useEffect(() => {
        editorRevisionRef.current = editor.state.revision;
    }, [editor.state.revision]);
    const nextFormGenerationIsClean = useRef(false);
    // Whether the JSON-mode textarea currently holds a typed edit that was never "Apply JSON"-ed --
    // reported up by BlueprintJsonPanel's own dirty derivation (live text vs. editor.state.jsonText).
    // Folded into `isDirty` below so this unsaved, in-progress edit gets exactly the same New/navigation/
    // beforeunload protection a Form edit already has, instead of the zero-warning silent loss switching
    // away from JSON mode (or navigating away) used to cause. Reset on every wholesale replace
    // (New/Load/a successful JSON apply all bump formGeneration) since BlueprintJsonPanel remounts fresh,
    // in sync, at that point -- see the formGeneration effect below.
    const [sequenceDraftDirty, setSequenceDraftDirty] = useState(false);
    const [jsonDraftDirty, setJsonDraftDirty] = useState(false);
    const jsonDraftDirtyRef = useRef(false);
    const reportJsonDraftDirty = useCallback((dirty: boolean): void => {
        jsonDraftDirtyRef.current = dirty;
        setJsonDraftDirty(dirty);
    }, []);
    const closeDeveloperTools = useCallback((): void => {
        if (!jsonDraftDirty) {
            closeDeveloperToolsDrawer();
            return;
        }
        confirm("Close developer tools? The unapplied JSON edit will be discarded.", () => {
            reportJsonDraftDirty(false);
            closeDeveloperToolsDrawer();
        });
    }, [closeDeveloperToolsDrawer, confirm, jsonDraftDirty, reportJsonDraftDirty]);
    // A successful raw load/save returns the author to the design, not to a floating file drawer.
    useEffect(() => {
        if (loadView.status === "ok" || saveView.status === "ok") {
            closeDeveloperToolsDrawer();
        }
    }, [closeDeveloperToolsDrawer, loadView.status, saveView.status]);
    // Save success mutates cleanRevisionRef from an async callback, which (being a ref) doesn't itself
    // trigger a re-render -- this forces one so `isDirty` below gets recomputed against whatever
    // editor.state.revision *actually* is by then (which may have moved past what was saved, if the user
    // kept editing during the round-trip -- markClean must never just report "not dirty").
    const [cleanRevisionVersion, forceRerenderAfterMarkClean] = useState(0);
    const markClean = (revisionThatWasPersisted: number): void => {
        cleanRevisionRef.current = revisionThatWasPersisted;
        forceRerenderAfterMarkClean((n) => n + 1);
    };
    useEffect(() => {
        if (nextFormGenerationIsClean.current) {
            cleanRevisionRef.current = editorRevisionRef.current;
            nextFormGenerationIsClean.current = false;
        }
        reportJsonDraftDirty(false);
        setSequenceDraftDirty(false);
    }, [editor.formGeneration, reportJsonDraftDirty]);
    // Refs must never be read during render (react-hooks/refs), so this effect reads
    // cleanRevisionRef.current after commit. It runs when the revision or either draft marker changes;
    // cleanRevisionVersion also advances on markClean, when the revision itself did not move.
    // `isDirty` mirrors the same computation into render-readable state -- the New flow's own dialog
    // needs it synchronously (to decide whether to gate behind a Save/Discard/Cancel confirm) rather
    // than only as a side-effecting callback.
    const [isDirty, setIsDirty] = useState(false);
    useEffect(() => {
        const dirty = editor.state.revision !== cleanRevisionRef.current || jsonDraftDirty || sequenceDraftDirty;
        setIsDirty(dirty);
        onDirtyChange?.(dirty);
    }, [cleanRevisionVersion, editor.state.revision, jsonDraftDirty, onDirtyChange, sequenceDraftDirty]);

    // A second, independent staleness signal alongside revision: incremented once per validate request
    // that actually starts, so a request whose *response* arrives after a *newer* validate request began
    // is recognized as stale even in the (currently impossible, since the validate guard already
    // serializes validate calls) case that guarantee ever changes.
    const validateRequestIdRef = useRef(0);
    const validationAbortRef = useRef<AbortController | undefined>(undefined);
    const validationMountedRef = useRef(true);
    // A transient validation-request failure (for example while a parallel simulation is saturating
    // the local server) must not leave the guided Create action permanently disabled. Retry exactly
    // once for the revision that failed; a second failure remains visible and the explicit Retry
    // validation control stays available. Never retry a superseded revision.
    const autoRetriedValidationRevisionRef = useRef<number | undefined>(undefined);
    const autoRetryValidationTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    useEffect(() => {
        validationMountedRef.current = true;
        return () => {
            validationMountedRef.current = false;
            validateRequestIdRef.current++;
            validationAbortRef.current?.abort();
            if (autoRetryValidationTimerRef.current !== undefined) {
                clearTimeout(autoRetryValidationTimerRef.current);
                autoRetryValidationTimerRef.current = undefined;
            }
        };
    }, []);
    // Bind a completed check to the exact model snapshot. A rendered ok control may lose
    // readiness when focus commits a field blur, before its activation finishes.
    const completedValidationRef = useRef<{
        revision: number;
        blueprint: Record<string, unknown>;
        validation: BlueprintValidationView;
    } | undefined>(undefined);
    // Clear a completed result at the event boundary too. React may batch a field change and the
    // following Create Project click, so waiting for the revision effect would leave the preceding
    // valid result observable by that click.
    const mutateBlueprint: BlueprintMutate = (mutate) => {
        completedValidationRef.current = undefined;
        validationAbortRef.current?.abort();
        // The scale result describes the exact draft it was computed from. Any ordinary edit makes it
        // stale, so clear it (and the "exact preview available" badge) at the same event boundary.
        setShapeBalanceNotice({status: "idle"});
        // A focus transfer to Create can commit a field's blur edit. Invalidate the rendered
        // result in that same batch, before the revision effect schedules the next check.
        setValidationView((previous) => {
            if (guided && isValidateBlocked()) {
                return {status: "loading"};
            }
            return previous.status === "ok" || previous.status === "invalid" ? {status: "stale"} : previous;
        });
        editor.mutate(mutate);
    };
    const handleBalancePaytable = async (
        targetRtp: number = 0.96,
        scope: PaytableBalanceScope = readFreeGames(editor.state.blueprint) === undefined ? "paid" : "whole",
    ): Promise<void> => {
        const sourceJson = JSON.stringify(editor.state.blueprint);
        const source = JSON.parse(sourceJson) as Record<string, unknown>;
        shapeBalanceAbortRef.current?.abort();
        const controller = new AbortController();
        shapeBalanceAbortRef.current = controller;
        const request = ++shapeBalanceRequestRef.current;
        setShapeBalanceNotice({status: "loading", phase: "before"});
        try {
            const sourceView = await previewBlueprintMath(fetchImpl, source, controller.signal, (processed, total) => {
                if (request === shapeBalanceRequestRef.current) {
                    setShapeBalanceNotice({status: "loading", phase: "before", processed, total});
                }
            });
            if (request !== shapeBalanceRequestRef.current) return;
            if (sourceView.status !== "ok") {
                const capGuidance = (/exact preview cap/i).test(sourceView.message)
                    ? " The one-click scale needs an exact current RTP. Save the design, compute its exact table on Overview, then use Optimize math for a field-level adjustment."
                    : "";
                setShapeBalanceNotice({status: "error", message: `${sourceView.message}${capGuidance}`});
                return;
            }
            const before = balanceMetricsFromView(sourceView, scope);
            if (before === undefined || !Number.isFinite(before.rtp) || before.rtp <= 0) {
                setShapeBalanceNotice({
                    status: "error",
                    message: scope === "whole"
                        ? "This draft has no finite exact whole-round RTP to scale from. Check the free-games cap and awards."
                        : "This shape has no positive exact paid-spin RTP to scale from.",
                });
                return;
            }
            const scale = targetRtp / before.rtp;
            const balanced = JSON.parse(sourceJson) as Record<string, unknown>;
            const paytable = balanced.paytable as Record<string, Record<string, unknown>> | undefined;
            if (paytable === undefined) {
                setShapeBalanceNotice({status: "error", message: "This draft has no paytable to balance."});
                return;
            }
            for (const payouts of Object.values(paytable)) for (const count of Object.keys(payouts)) {
                const value = payouts[count];
                if (typeof value === "number" && value > 0) payouts[count] = Math.max(0.0001, Math.round(value * scale * 10000) / 10000);
            }
            setShapeBalanceNotice({status: "loading", phase: "after"});
            const balancedView = await previewBlueprintMath(fetchImpl, balanced, controller.signal, (processed, total) => {
                if (request === shapeBalanceRequestRef.current) {
                    setShapeBalanceNotice({status: "loading", phase: "after", processed, total});
                }
            });
            if (request !== shapeBalanceRequestRef.current) return;
            if (balancedView.status !== "ok") {
                const capGuidance = (/exact preview cap/i).test(balancedView.message)
                    ? " The scaled draft would exceed the draft exact-preview cap; save the design and compute its exact table on Overview, or reduce the reel space."
                    : "";
                setShapeBalanceNotice({status: "error", message: `${balancedView.message}${capGuidance}`});
                return;
            }
            const after = balanceMetricsFromView(balancedView, scope);
            if (after === undefined || !Number.isFinite(after.rtp)) {
                setShapeBalanceNotice({status: "error", message: "The balanced preview did not report a finite exact RTP for the selected scope."});
                return;
            }
            if (latestBlueprintContentRef.current !== sourceJson) {
                setShapeBalanceNotice({status: "error", message: "The draft changed while exact math was running; balance was not applied. Try again on the current draft."});
                return;
            }
            mutateBlueprint((draft) => {
                draft.paytable = balanced.paytable;
            });
            setShapeBalanceNotice({status: "ok", rtp: after.rtp, targetRtp, scope, before, after});
            // The scale action computed exact math for the applied draft; keep the readiness badge honest
            // until the next edit clears this notice.
            setMathPreviewStatus("ok");
        } catch (error) {
            if (request !== shapeBalanceRequestRef.current || controller.signal.aborted) return;
            setShapeBalanceNotice({status: "error", message: errorMessage(error)});
        }
    };
    const {schedule: scheduleAutoValidate, cancel: cancelAutoValidate, isScheduled: isAutoValidateScheduled} = useDebouncedCallbackTimer();

    // Declared here (rather than down among the other handlers) so the auto-validate debounce inside the
    // revision-bump effect just below can call it directly -- an equivalent ref-indirection would only
    // obscure the same thing ESLint's own react-hooks/immutability rule is asking for: a function used by
    // an earlier-declared effect must itself be declared first.
    const handleValidate = (): void => {
        if (!beginValidate()) {
            return;
        }
        if (autoRetryValidationTimerRef.current !== undefined) {
            clearTimeout(autoRetryValidationTimerRef.current);
            autoRetryValidationTimerRef.current = undefined;
        }
        // Captured now, at request-send time -- compared against the *current* refs at response time, so
        // a response for a blueprint that's since changed (an edit, New, Load, JSON Apply -- anything
        // that bumped revision) or been superseded by a newer validate request is discarded rather than
        // clobbering whatever the current, already-reset-to-idle state should be.
        const currentState = editor.getCurrentState();
        const requestedRevision = currentState.revision;
        const requestId = ++validateRequestIdRef.current;
        const controller = new AbortController();
        validationAbortRef.current?.abort();
        validationAbortRef.current = controller;
        // A new check of even the same revision supersedes the cached result.
        // An activation must never save using a superseded completed result.
        completedValidationRef.current = undefined;
        const isStale = (): boolean => requestId !== validateRequestIdRef.current || requestedRevision !== editor.getCurrentState().revision;
        setValidationView({status: "loading"});
        validateBlueprint(fetchImpl, currentState.blueprint, controller.signal)
            .then((result) => {
                if (isStale() || controller.signal.aborted) {
                    return;
                }
                const validation = describeValidation(result);
                completedValidationRef.current = {revision: requestedRevision, blueprint: currentState.blueprint, validation};
                autoRetriedValidationRevisionRef.current = undefined;
                setValidationView(validation);
            })
            .catch((error: unknown) => {
                if (isStale() || controller.signal.aborted) {
                    return;
                }
                const validation: BlueprintValidationView = {status: "error", message: errorMessage(error)};
                completedValidationRef.current = {revision: requestedRevision, blueprint: currentState.blueprint, validation};
                setValidationView(validation);
                if (guided && isVisible && autoRetriedValidationRevisionRef.current !== requestedRevision) {
                    autoRetriedValidationRevisionRef.current = requestedRevision;
                    autoRetryValidationTimerRef.current = setTimeout(() => {
                        autoRetryValidationTimerRef.current = undefined;
                        if (validationMountedRef.current && requestedRevision === editor.getCurrentState().revision) {
                            handleValidateRef.current();
                        }
                    }, 1_000);
                }
            })
            .finally(() => {
                endValidate();
                // An edit can outlive the 600ms debounce while this request still owns the validate guard.
                // In that case the scheduled check already fired, observed the guard, and returned;
                // re-run now so the edited revision does not remain permanently unvalidated. When the
                // debounce is still pending it remains the single owner of that follow-up instead.
                if (
                    validationMountedRef.current &&
                    guided &&
                    isVisible &&
                    requestedRevision !== editor.getCurrentState().revision &&
                    !isAutoValidateScheduled()
                ) {
                    handleValidateRef.current();
                }
            });
    };

    // Always the *latest* handleValidate closure -- kept up to date every render so the background
    // source-check poll below (whose own recursive setTimeout chain is set up once, at mount, and would
    // otherwise keep calling back into whichever handleValidate closure happened to exist that one time)
    // always revalidates against the editor's current blueprint/revision, not a stale mount-time snapshot.
    const handleValidateRef = useRef(handleValidate);
    useEffect(() => {
        handleValidateRef.current = handleValidate;
    });

    // The path + content-hash of the persisted Blueprint source this session currently believes it's
    // watching for external changes -- set together with `blueprintPath` on a successful Load or Save
    // (this exact content is now known to match what's on disk), and cleared (`undefined`) by every
    // wholesale replace that leaves `blueprintPath` describing something this ref's own hash no longer
    // corresponds to (New/Random/PAR-import/Undo -- see each handler's own assignment below). The
    // background poll effect below only ever calls checkBlueprintSource while this is set, and treats a
    // resolved check's own object identity (captured as `watched` at request-send time) as its staleness
    // guard: once a newer Load/Save/change-detection has replaced `sourceVersionRef.current` with a
    // different object, an earlier, now-late response for the *previous* one is recognized as no longer
    // describing what's open and is discarded -- the same current-revision comparison
    // style guard handleValidate's own isStale() uses, just keyed on this ref's identity instead of a
    // revision number, since a source-check response doesn't carry (or need) one of its own.
    const sourceVersionRef = useRef<{path: string; hash: string} | undefined>(undefined);
    // Once drift is found, retain sourceVersionRef as the save's expected hash but stop repeatedly
    // polling the same known-conflicted snapshot. Load or a successful Save clears this pause together
    // with establishing a new source baseline.
    const sourceCheckPausedRef = useRef(false);

    // Set once the background source-check poll below (never any other caller) confirms the persisted
    // Blueprint source `sourceVersionRef` was watching either changed externally ("changed") or has
    // become unreadable (deleted, moved, or no longer valid JSON -- "load-error", see SourceDrift's own
    // doc comment for the two kinds). Deliberately independent of `validationView`: the whole point is
    // that a stale-but-still-"ok"-looking validation of the in-memory draft must never again read as
    // authorizing Build once the persisted source it was last confirmed against has moved on, even after
    // a later content-only edit/auto-validate legitimately re-earns "ok" for the draft itself (see
    // guidedBuildBlocked below, which ANDs both) -- a "changed" result's own guarded revalidate (below)
    // is purely informational about the *current* in-memory draft and must never, by itself, restore the
    // normal Valid/Ready-to-build presentation. Cleared -- the only way out, matching this step's own
    // "block ... until an appropriate reload/save action" contract -- by every handler that establishes a
    // fresh known-good `sourceVersionRef` baseline (Load, Save, guided Save) or that replaces the draft
    // wholesale with something that has no persisted source of its own to complain about (New/Random/
    // Undo/PAR-import, which also clear `sourceVersionRef` itself).
    const [sourceDrift, setSourceDrift] = useState<SourceDrift | undefined>(undefined);

    // A form edit, New, Load, and a successful JSON Apply all bump `revision` (see
    // blueprintEditorState.ts's own doc comment). Every run of this effect, including the very first
    // (component mount):
    //   - resets validationView, uniformly making *any* revision bump stale a previous validation result
    //     -- section statuses (describeSectionStatus already returns "neutral" for "idle"), the guided
    //     progress list/NextStepCallout ("Ready to build" only shows for "ok"), and guided Build-gating
    //     (below, keyed off "ok") all revert for free, with no separate reset needed at each call site.
    //     Guided mode resets to "stale" (not "idle") when the *previous* result was itself a completed
    //     check ("ok"/"invalid"/already-"stale") -- see BlueprintValidationView's own doc comment for why
    //     that's a more truthful state than "never checked" here; every other case (never validated yet,
    //     or non-guided) still resets to plain "idle", exactly as before this pass. The very first run's
    //     own `prev` is always the initial {status: "idle"}, so this step alone is a no-op then.
    //   - (guided only) schedules a debounced auto-validate -- freshness-aware validation running on
    //     every edit *and*, this step's own addition, on the guided editor's very first open, so a
    //     freshly opened blueprint is validated without requiring an edit first (see this step's own
    //     "runs on initial open/load" contract). Skipped on the very first run when `initialPath` is set:
    //     that mount is about to be wholesale-replaced within a tick or two by handleLoad's own
    //     initialPath effect below, whose *own* revision bump reaches this same branch again (this time
    //     not the first run) and reschedules against the real, loaded content -- validating the
    //     throwaway starter blueprint first would only flash a misleading result and waste a request.
    //     Every run except the very first one also autosaves the current draft to this tab's own
    //     recovery slot first -- skipped on mount so the starter (or initialPath's own load) cannot
    //     replace a draft the same tab is about to restore automatically. The non-guided/raw editor
    //     keeps its previous manual-only contract throughout.
    // handleChooseBlank/handleUseRandomBlueprint set validationView explicitly too (see their own doc
    // comments) purely to avoid a one-frame stale-validation flash between their own replace and this
    // effect running; every other bump still relies on this alone.
    const hasRunRevisionEffectRef = useRef(false);
    // While the start screen is deliberately restored over a clean draft, the autosave effect must not
    // write that throwaway starter back into the tab's recovery slot -- otherwise a refresh would drop
    // the user into the editor again instead of the start choices.
    const suppressDraftAutosaveRef = useRef(false);
    useEffect(() => {
        if (startingPointDismissed) {
            suppressDraftAutosaveRef.current = false;
        }
    }, [startingPointDismissed]);
    // Visibility changes and StrictMode's repeated mount effects are not document edits. In
    // particular, neither may replace the retained draft with this mount's starter document.
    const lastPersistedRevisionRef = useRef(editor.state.revision);
    // Kept separately from the validation debounce: this one only yields a primary action until React
    // has drained the input's preceding blur batch (see handleGuidedSave below).
    const guidedSaveTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    const endSave = saveGuard.end;
    const cancelDeferredGuidedSave = useCallback((): void => {
        if (guidedSaveTimerRef.current === undefined) return;
        clearTimeout(guidedSaveTimerRef.current);
        guidedSaveTimerRef.current = undefined;
        // Only the deferred, unsubmitted activation owns this timer. Submitted saves release
        // the same guard in their request's finally; replacement must not unlock those requests.
        endSave();
    }, [endSave]);
    useEffect(() => {
        const isInitialMount = !hasRunRevisionEffectRef.current;
        hasRunRevisionEffectRef.current = true;
        // A fresh blank draft is a setup form, not an invalid design yet. Keep it calm until the
        // author actually edits something; only then start validating and autosaving.
        if (guided && blankStartRevisionRef.current !== undefined && isStructurallyBlank(editor.state.blueprint)) {
            cancelAutoValidate();
            setValidationView({status: "idle"});
            lastPersistedRevisionRef.current = editor.state.revision;
            return undefined;
        }
        // Typing can outlast the debounce while an older check is still in flight. Keep its busy
        // boundary visible until the current revision's follow-up settles; the old result is discarded.
        setValidationView((prev) => {
            if (guided && isVisible && isValidateBlocked()) {
                return {status: "loading"};
            }
            return guided && (prev.status === "ok" || prev.status === "invalid" || prev.status === "stale") ? {status: "stale"} : {status: "idle"};
        });
        if (!guided || !isVisible) {
            cancelAutoValidate();
            return undefined;
        }
        if (isInitialMount && initialPath) {
            return undefined;
        }
        if (!isInitialMount && editor.state.revision !== lastPersistedRevisionRef.current) {
            lastPersistedRevisionRef.current = editor.state.revision;
            // The retained draft is a backup of the current design; a later edit replaces it.
            if (!suppressDraftAutosaveRef.current) {
                savePersistedBlueprintDraft(editor.state.blueprint, importedFromParSheetPath, parConversionEvidence, draftScope);
            }
        }
        scheduleAutoValidate(() => handleValidateRef.current(), AUTO_VALIDATE_DEBOUNCE_MS);
        return cancelAutoValidate;
    }, [cancelAutoValidate, draftScope, editor.state.blueprint, editor.state.revision, guided, importedFromParSheetPath, initialPath, isValidateBlocked, isVisible, parConversionEvidence, scheduleAutoValidate]);

    // Cancel the unsubmitted guided action on unmount as well as on draft replacement.
    useEffect(() => cancelDeferredGuidedSave, [cancelDeferredGuidedSave]);

    // Detects the persisted Blueprint source (whatever sourceVersionRef above is currently watching)
    // changing *externally* -- a hand edit, another Studio tab, a CLI command, anything that isn't this
    // same editor's own Load/Save round trip -- so that a stale-on-disk baseline is never silently kept
    // authorizing Build. Runs continuously in the background for as long as this page (guided mode only,
    // matching every other freshness trigger here -- see handleBuilt's own `if (guided)`) is mounted,
    // recursively self-scheduling via setTimeout the same way useSimulationPoll/useReplayPoll's own
    // `poll()` does, rather than `setInterval` -- so a slow in-flight check request (or the app tab going
    // backgrounded/throttled) can never stack up overlapping requests.
    //
    // A "changed" result invalidates the prior validation result (bumped to "stale", the same truthful
    // "checked, then changed" state a revision-bump/Build already produce) and the materialized runtime
    // cache (`builtSnapshot` -- see its own doc comment for why any record of "this exact content was
    // successfully built" must not survive the baseline it was built against moving out from under it),
    // then kicks off a fresh handleValidate() of the *current* in-editor content, never the changed
    // file's own content: this deliberately does not reload/replace the editor's blueprint (an
    // in-progress, unsaved edit must never be silently clobbered by a background check), only
    // re-establishes whether that content is still known-valid on its own terms. It also sets
    // `sourceDrift` to a persistent "changed" diagnostic: the file this session believed it was watching
    // has moved on, and no amount of revalidating the (unchanged) in-memory draft can make that untrue --
    // Build and the "Ready to build"/"Validate" step presentation stay blocked/withheld regardless of
    // what that guarded revalidate finds, until an actual reload or save re-establishes a fresh baseline
    // (see sourceDrift's own doc comment).
    //
    // A "load-error" result -- the persisted source has gone missing, unparseable, or otherwise
    // unreadable, mirroring load()'s own outcome for the same path -- invalidates the same two things a
    // "changed" result does, but never re-arms `sourceVersionRef` (there's no fresh hash to watch) and
    // sets `sourceDrift`'s other kind ("unavailable"), the same persistent diagnostic that a guarded
    // content-only revalidate can never clear on its own (see sourceDrift's own doc comment for why
    // Build stays blocked even once that revalidate reports "ok" again).
    //
    // `watched` is captured once, at request-send time, and compared by identity (not by value) against
    // `sourceVersionRef.current` when the response arrives -- see that ref's own doc comment for why an
    // identity mismatch (a newer Load/Save, or a previous, faster-resolving check already having detected
    // and applied this same change) means this response no longer describes what's open and must be
    // discarded outright, the same "late response for the pre-change source" guard handleValidate's own
    // isStale() already gives every validate request.
    const sourceCheckCancelledRef = useRef(false);
    const sourceCheckTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    useEffect(() => {
        if (!guided) {
            return undefined;
        }
        sourceCheckCancelledRef.current = false;

        function scheduleNextCheck(): void {
            if (sourceCheckCancelledRef.current) {
                return;
            }
            sourceCheckTimerRef.current = setTimeout(runCheck, SOURCE_CHECK_POLL_MS);
        }

        function runCheck(): void {
            if (sourceCheckCancelledRef.current) {
                return;
            }
            if (sourceCheckPausedRef.current) {
                scheduleNextCheck();
                return;
            }
            const watched = sourceVersionRef.current;
            if (watched === undefined) {
                scheduleNextCheck();
                return;
            }
            checkBlueprintSource(fetchImpl, watched.path, watched.hash)
                .then((result) => {
                    if (sourceCheckCancelledRef.current || sourceVersionRef.current !== watched) {
                        return;
                    }
                    if (result.status === "changed") {
                        sourceCheckPausedRef.current = true;
                        setBuiltSnapshot(undefined);
                        setValidationView((prev) =>
                            prev.status === "ok" || prev.status === "invalid" || prev.status === "stale" ? {status: "stale"} : prev,
                        );
                        handleValidateRef.current();
                        // The persisted source itself moved on -- see sourceDrift's own doc comment for
                        // why this persists regardless of what that guarded revalidate above finds for
                        // the (unchanged) in-memory draft.
                        setSourceDrift({kind: "changed"});
                    } else if (result.status === "load-error") {
                        // No fresh hash to re-arm with, and nothing left to watch until a real
                        // reload/save re-establishes a source -- see sourceDrift's own doc comment.
                        sourceVersionRef.current = undefined;
                        sourceCheckPausedRef.current = true;
                        setBuiltSnapshot(undefined);
                        setValidationView((prev) =>
                            prev.status === "ok" || prev.status === "invalid" || prev.status === "stale" ? {status: "stale"} : prev,
                        );
                        handleValidateRef.current();
                        setSourceDrift({kind: "unavailable", message: describePathActionError("The opened game design source", result.error)});
                    }
                })
                .catch(() => undefined)
                .finally(scheduleNextCheck);
        }

        scheduleNextCheck();
        return () => {
            sourceCheckCancelledRef.current = true;
            if (sourceCheckTimerRef.current !== undefined) {
                clearTimeout(sourceCheckTimerRef.current);
            }
        };
    }, [fetchImpl, guided]);

    // Captures whatever's in the editor right now, right before a New-flow replace (Blank or Generate
    // random) overwrites it -- what handleUndoReplace restores from. `wasClean` records whether *this*
    // draft itself was a safe checkpoint (freshly loaded/saved) so restoring it doesn't misreport
    // dirtiness in either direction; `builtSnapshot` is this same draft's own last-build record (see its
    // own doc comment), carried along so an Undo also brings back whichever build summary/Restore option
    // went with it, not whatever the replacement draft's own (cleared) build state was; `validAtRevision`
    // is filled in by the caller once loadFrom/newBlueprint has actually produced the replace's own new
    // revision (see undoSnapshot's own doc comment for why that's what gates the "Undo" banner's
    // visibility rather than a separate dismiss).
    const captureReplaceSnapshot = () => ({
        blueprint: editor.state.blueprint,
        path: blueprintPath,
        overwriteConfirmedForPath,
        wasClean: editor.state.revision === cleanRevisionRef.current,
        builtSnapshot,
        importedFromParSheetPath,
    });

    useEffect(() => {
        if (importedParBlueprintRevisionRef.current !== undefined && editor.state.revision !== importedParBlueprintRevisionRef.current) {
            setParConversionEvidence((evidence) => evidence?.losslessEligible === true ? {...evidence, losslessEligible: false} : evidence);
        }
    }, [editor.state.revision]);

    const resetDraftIdentity = useCallback((): void => {
        draftIdentityRef.current += 1;
        setDraftIdentity(draftIdentityRef.current);
        workspaceOpenRequestIdRef.current += 1;
        cancelDeferredGuidedSave();
        setGuidedSavePending(false);
        guidedSaveStartedRef.current = false;
        guidedSaveTuneRef.current = false;
        endSave();
        sourceVersionRef.current = undefined;
        sourceCheckPausedRef.current = false;
        setSourceDrift(undefined);
        completedValidationRef.current = undefined;
        validateRequestIdRef.current += 1;
        validationAbortRef.current?.abort();
        setOverwriteConfirmedForPath(undefined);
        setLoadView({status: "idle"});
        setSaveView({status: "idle"});
        setManagedSaveView({status: "idle"});
        setWorkspaceOpenPending(false);
        setWorkspaceOpenError(undefined);
        setShowManagedConflictComparison(false);
        setValidationView({status: "idle"});
        setBuiltSnapshot(undefined);
        setImportedFromParSheetPath(undefined);
        setParConversionEvidence(undefined);
        importedParBlueprintRevisionRef.current = undefined;
        setBuildOutDir(undefined);
        setRecoveredDestination(undefined);
    }, [cancelDeferredGuidedSave, endSave]);

    // New -> Blank: the New flow's minimal option (see NewBlueprintDialog's own doc comment) -- same
    // wholesale-replace bookkeeping New always did, now reached through the dialog's dirty-confirm gate
    // instead of directly from the "New Blueprint" button. `setValidationView` here is set explicitly
    // (rather than relying solely on the revision-bump effect below) so the Validation panel can never
    // paint even one frame of the *replaced* draft's own errors/warnings still describing the prior one.
    // `setBuiltSnapshot(undefined)` for the same reason -- the prior draft's own last build describes a
    // blueprint this one has nothing to do with (see builtSnapshot's own doc comment).
    // Returning to the start screen never silently keeps an old recovery slot alive: a new choice
    // discards it only after the author acts. A draft that was just restored automatically is the
    // current design, so dismissing the start screen must not erase its backup.
    const forgetRecoveredDraft = useCallback((): void => {
        clearPersistedBlueprintDraft(draftScope);
    }, [draftScope]);
    useEffect(() => {
        if (startingPointDismissed && !autoRestoredDraftRef.current) forgetRecoveredDraft();
    }, [forgetRecoveredDraft, startingPointDismissed]);

    const handleChooseBlank = (): void => {
        setStartingPointDismissed(true);
        setValidationRevealed(false);
        lastValidationBlockedRef.current = true;
        forgetRecoveredDraft();
        const snapshot = captureReplaceSnapshot();
        resetDraftIdentity();
        setPendingParSheetPath(undefined);
        const revisionBeforeReplace = editor.state.revision;
        nextFormGenerationIsClean.current = true;
        nextDesignSectionRef.current = "review";
        editor.newBlueprint(createBlankBlueprint());
        setBlueprintPath(undefined);
        setOverwriteConfirmedForPath(undefined);
        sourceVersionRef.current = undefined;
        sourceCheckPausedRef.current = false;
        setSourceDrift(undefined);
        setLoadView({status: "idle"});
        setSaveView({status: "idle"});
        blankStartRevisionRef.current = revisionBeforeReplace + 1;
        setValidationView({status: "idle"});
        setBuiltSnapshot(undefined);
        setImportedFromParSheetPath(undefined);
        setParConversionEvidence(undefined);
        setUndoSnapshot(snapshot.wasClean && snapshot.path === undefined
            ? undefined
            : {...snapshot, validAtRevision: revisionBeforeReplace + 1});
        closeNewDialog();
        scrollDesignTop();
    };

    const handleChooseRecommended = (): void => {
        handleUseRandomBlueprint(createRecommendedBlueprint());
    };

    // New -> Generate random -> Use this blueprint: same wholesale-replace bookkeeping as Blank/Load,
    // just sourced from NewBlueprintDialog's own POST /api/home/blueprints/random call instead of a
    // starter object or a loaded file -- see StudioBlueprintService.random()'s own doc comment for why
    // this is the exact same RandomGameBlueprintGenerator "pokie build random"/"pokie create --random"
    // use. A standalone draft has no path of its own, so `blueprintPath` clears exactly like Blank.
    // Embedded in a saved project, Create random game is an edit of that project: keep its source path
    // and overwrite authority so the comparison and the normal Save-back remain available.
    const handleUseRandomBlueprint = (blueprint: unknown, options: {preserveSource?: boolean} = {}): void => {
        setStartingPointDismissed(true);
        setValidationRevealed(false);
        forgetRecoveredDraft();
        const snapshot = captureReplaceSnapshot();
        const keptSource = options.preserveSource === true && blueprintPath !== undefined
            ? {path: blueprintPath, overwrite: overwriteConfirmedForPath, version: sourceVersionRef.current}
            : undefined;
        resetDraftIdentity();
        setPendingParSheetPath(undefined);
        const revisionBeforeReplace = editor.state.revision;
        nextFormGenerationIsClean.current = true;
        editor.loadFrom(blueprint);
        blankStartRevisionRef.current = undefined;
        if (keptSource === undefined) {
            setBlueprintPath(undefined);
            setOverwriteConfirmedForPath(undefined);
        } else {
            setBlueprintPath(keptSource.path);
            if (keptSource.overwrite === keptSource.path) setOverwriteConfirmedForPath(keptSource.path);
        }
        sourceVersionRef.current = keptSource?.version;
        sourceCheckPausedRef.current = keptSource?.version !== undefined;
        setSourceDrift(undefined);
        setLoadView({status: "idle"});
        setSaveView({status: "idle"});
        setValidationView({status: "loading"});
        setBuiltSnapshot(undefined);
        setImportedFromParSheetPath(undefined);
        setParConversionEvidence(undefined);
        setUndoSnapshot(snapshot.wasClean && snapshot.path === undefined
            ? undefined
            : {...snapshot, validAtRevision: revisionBeforeReplace + 1});
        closeNewDialog();
        scrollDesignTop();
    };

    // Overview's own action for a complete model. The server generator produces a playable draft
    // across every section; no seed is requested or kept in the UI. An untouched blank draft is
    // replaced immediately; anything authored asks before it is overwritten.
    const handleCreateRandomGame = (): void => {
        if (createRandomGamePending) return;
        const fill = (): void => {
            setCreateRandomGamePending(true);
            generateRandomBlueprint(fetchImpl, {})
                .then((result) => {
                    nextDesignSectionRef.current = "review";
                    handleUseRandomBlueprint(result.blueprint, {preserveSource: embedded});
                    notifications.show({
                        color: "teal",
                        title: "Random game created",
                        message: "Every section has a new value. Review it here, then continue editing or save.",
                    });
                })
                .catch((error: unknown) => {
                    notifications.show({
                        color: "red",
                        title: "Couldn't create a random game",
                        message: errorMessage(error),
                    });
                })
                .finally(() => setCreateRandomGamePending(false));
        };
        if (isDirty || blueprintPath !== undefined || !isStructurallyBlank(editor.state.blueprint)) {
            confirm("Create a random game? Every section in this draft will be overwritten.", fill);
            return;
        }
        fill();
    };

    // Discard the current draft and return to the original start screen. Dirty designs and saved
    // projects ask first; the reset is deliberate, not a side effect of opening a tool. When the
    // editor was opened from the start menu, it has its own history entry, so Back to starts uses
    // the browser's own Back path and leaves no stale editor entry behind.
    const resetToStartChoices = (): void => {
        closeDeveloperToolsDrawer();
        setValidationRevealed(false);
        setStarterModeNotice(undefined);
        suppressDraftAutosaveRef.current = true;
        clearPersistedBlueprintDraft(draftScope);
        setRestoredDraftNotice(false);
        handleChooseRecommended();
        setUndoSnapshot(undefined);
        setStartingPointDismissed(false);
        window.scrollTo({top: 0, behavior: "smooth"});
    };
    const resetToStartChoicesRef = useRef(resetToStartChoices);
    useEffect(() => {
        resetToStartChoicesRef.current = resetToStartChoices;
    });
    const canStepBack = (): boolean => {
        const index = (window.history.state as {idx?: unknown} | null)?.idx;
        return typeof index === "number" && index > 0;
    };
    const returnToStartChoices = (): void => {
        const leave = (): void => {
            // Choosing the start menu is an explicit discard of this tab's retained draft, including a
            // draft that was just auto-restored after a refresh.
            suppressDraftAutosaveRef.current = true;
            clearPersistedBlueprintDraft(draftScope);
            setRestoredDraftNotice(false);
            if (designStarted && canStepBack()) {
                // This transition was already confirmed above; don't make the router's dirty guard
                // ask the same question a second time.
                allowNextDesignNavigation();
                navigate(-1);
                return;
            }
            resetToStartChoices();
        };
        if (isDirty || blueprintPath !== undefined) {
            confirm("Start over? This discards the current draft and returns to the starting choices.", leave);
        } else {
            leave();
        }
    };

    // A start row is usually tapped after the landing page scrolled down. Once the row disappears,
    // return to the top so the sticky save bar never covers the first controls of the editor.
    const scrollDesignTop = (): void => {
        window.requestAnimationFrame(() => window.scrollTo({top: 0, behavior: "auto"}));
    };

    // Restores exactly what a New-flow replace overwrote -- see undoSnapshot's own doc comment for why
    // this is only ever offered for the revision the replace itself produced (any further edit hides it
    // instead of this needing its own dismiss). Only ever reachable while that condition holds, so
    // `undoSnapshot` is never read as possibly-undefined here beyond the type checker's own caution.
    const handleUndoReplace = (): void => {
        if (!undoSnapshot) {
            return;
        }
        resetDraftIdentity();
        nextFormGenerationIsClean.current = undoSnapshot.wasClean;
        editor.loadFrom(undoSnapshot.blueprint);
        setBlueprintPath(undoSnapshot.path);
        setOverwriteConfirmedForPath(undoSnapshot.overwriteConfirmedForPath);
        // The snapshot itself doesn't carry a content hash for `undoSnapshot.path` -- background source-
        // change detection (see sourceVersionRef's own doc comment) simply stays off for this path until
        // the next Load/Save re-establishes a known-good baseline for it.
        sourceVersionRef.current = undefined;
        sourceCheckPausedRef.current = false;
        setSourceDrift(undefined);
        setLoadView({status: "idle"});
        setSaveView({status: "idle"});
        setBuiltSnapshot(undoSnapshot.builtSnapshot);
        setImportedFromParSheetPath(undoSnapshot.importedFromParSheetPath);
        setParConversionEvidence(undefined);
        setUndoSnapshot(undefined);
    };

    const runLoad = (path: string, options?: {discardRetainedDraft?: boolean}): void => {
        blankStartRevisionRef.current = undefined;
        if (!loadGuard.begin()) {
            return;
        }
        const draftIdentity = draftIdentityRef.current;
        const loadedRevision = editor.getCurrentState().revision;
        const sequenceDraft = JSON.stringify(editor.modeDrafts.current.wholeSequenceDraft);
        setLoadView({status: "loading"});
        loadBlueprint(fetchImpl, path)
            .then((result) => {
                if (draftIdentity !== draftIdentityRef.current) return;
                if (result.status === "ok") {
                    if (editor.getCurrentState().revision !== loadedRevision || JSON.stringify(editor.modeDrafts.current.wholeSequenceDraft) !== sequenceDraft) {
                        setLoadView({status: "error", message: "The draft changed while loading. Load again when you are ready to replace it."});
                        return;
                    }
                    resetDraftIdentity();
                    setPendingParSheetPath(undefined);
                    nextFormGenerationIsClean.current = true;
                    editor.loadFrom(result.blueprint);
                    setBlueprintPath(result.path);
                    setOverwriteConfirmedForPath(result.path);
                    // A freshly loaded blueprint has nothing to do with whatever the *previous* draft was
                    // last built into -- see builtSnapshot's own doc comment.
                    setBuiltSnapshot(undefined);
                    // A JSON Load opens a blueprint by its own already-established identity (this exact
                    // path's own registry entry, if any, already carries whatever provenance it has) --
                    // never inherits whatever the *previous* in-editor draft's own importedFromParSheetPath
                    // happened to be.
                    setImportedFromParSheetPath(undefined);
                    setParConversionEvidence(undefined);
                    // This exact content is now known to match `result.path` on disk -- the background
                    // source-check poll starts watching it from here (see sourceVersionRef's own doc
                    // comment).
                    sourceVersionRef.current = {path: result.path, hash: result.blueprintHash};
                    sourceCheckPausedRef.current = false;
                    // A fresh Load is one of the two "reload/save" actions that re-establishes trust --
                    // see sourceDrift's own doc comment.
                    setSourceDrift(undefined);
                    if (options?.discardRetainedDraft === true) {
                        clearPersistedBlueprintDraft(draftScope);
                        setRestoredDraftNotice(false);
                        setUndoSnapshot(undefined);
                    }
                }
                setLoadView(describeLoadResult(result));
            })
            .catch((error: unknown) => {
                if (draftIdentity === draftIdentityRef.current) setLoadView({status: "error", message: errorMessage(error)});
            })
            .finally(() => loadGuard.end());
    };

    const handleLoad = (path: string, options?: {skipDirtyConfirm?: boolean}): void => {
        // The Projects "Edit design" and PAR import actions are already routed through the shared
        // navigation guard, so their initial load must not ask a second time. An explicit Load from the
        // advanced file tools has not been through that guard and must protect every kind of unsaved
        // edit, not only whole-sequence drafts.
        const dirtyNow = editor.getCurrentState().revision !== cleanRevisionRef.current
            || jsonDraftDirty
            || sequenceDraftDirty;
        if (dirtyNow && options?.skipDirtyConfirm !== true) {
            confirm("Load another game design? The unsaved design and unapplied JSON edits will be replaced.", () => runLoad(path));
            return;
        }
        runLoad(path);
    };

    // Same-tab draft restore. A refresh in this tab is not a fresh session, so the retained draft is
    // applied automatically instead of asking whether to restore the work the browser just kept. It is
    // still deliberately NOT marked clean the way a real Load is: a recovered draft was never confirmed
    // saved, valid or not (see this step's own "invalid drafts recover/autosave but cannot run
    // required-valid operations" contract).
    const applyRetainedDraft = useCallback((draft: PersistedBlueprintDraft, options?: {keepPath?: boolean}): void => {
        // A scoped restore continues the loaded project: keep the exact Save target and the source
        // hash the load established. Without this, resetDraftIdentity below would make the next Save
        // look like "no project owns this design" and try to create a second one.
        const keptSource = options?.keepPath === true
            ? {path: blueprintPath, overwrite: overwriteConfirmedForPath, version: sourceVersionRef.current}
            : undefined;
        autoRestoredDraftRef.current = true;
        resetDraftIdentity();
        setPendingParSheetPath(undefined);
        nextFormGenerationIsClean.current = false;
        importedParBlueprintRevisionRef.current = editor.getCurrentState().revision + 1;
        editor.loadFrom(draft.blueprint);
        if (keptSource?.path !== undefined) {
            setBlueprintPath(keptSource.path);
            if (keptSource.overwrite === keptSource.path) setOverwriteConfirmedForPath(keptSource.path);
            if (keptSource.version !== undefined) {
                sourceVersionRef.current = keptSource.version;
                sourceCheckPausedRef.current = false;
            }
        } else {
            setBlueprintPath(undefined);
        }
        setImportedFromParSheetPath(draft.importedFromParSheetPath);
        setParConversionEvidence(draft.conversionEvidence as ParSheetConversionEvidence | undefined);
        setStartingPointDismissed(true);
        blankStartRevisionRef.current = undefined;
        setRestoredDraftNotice(true);
    }, [blueprintPath, editor, overwriteConfirmedForPath, resetDraftIdentity]);

    const standaloneDraftAppliedRef = useRef(false);
    useLayoutEffect(() => {
        if (standaloneDraftAppliedRef.current) return;
        standaloneDraftAppliedRef.current = true;
        if (draftScope !== undefined || retainedDraft === undefined) return;
        applyRetainedDraft(retainedDraft);
        // This restores exactly what the first mount read from this tab's slot.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // A route-owned source (saved project, Load path) loads first; apply its scoped draft only after
    // that baseline exists so Save still targets the same project. An identical draft is stale
    // bookkeeping, not recoverable work.
    const scopedDraftPendingRef = useRef(draftScope !== undefined && (retainedDraft !== undefined || legacyDraft !== undefined));
    useEffect(() => {
        if (!scopedDraftPendingRef.current) return;
        if (loadView.status !== "ok" && loadView.status !== "load-error") return;
        const loadedId = blueprintInfoId(editor.state.blueprint);
        const legacyMatches = legacyDraft !== undefined
            && loadView.status === "ok"
            && loadedId !== undefined
            && blueprintInfoId(legacyDraft.blueprint) === loadedId;
        const candidate = retainedDraft ?? (legacyMatches ? legacyDraft : undefined);
        scopedDraftPendingRef.current = false;
        if (candidate === undefined) return;
        if (loadView.status === "ok" && JSON.stringify(candidate.blueprint) === JSON.stringify(editor.state.blueprint)) {
            clearPersistedBlueprintDraft(draftScope);
            if (candidate === legacyDraft) clearPersistedBlueprintDraft();
            return;
        }
        applyRetainedDraft(candidate, {keepPath: true});
        if (candidate === legacyDraft) {
            // Move the pre-scope draft into its project's own slot so another project can never see it.
            savePersistedBlueprintDraft(candidate.blueprint, candidate.importedFromParSheetPath, candidate.conversionEvidence, draftScope);
            clearPersistedBlueprintDraft();
        }
    }, [applyRetainedDraft, draftScope, editor.state.blueprint, legacyDraft, loadView.status, retainedDraft]);

    const dismissRestoredDraftNotice = (): void => setRestoredDraftNotice(false);

    // A successful PAR sheet Apply is a wholesale blueprint replace exactly like Load (see
    // ParSheetImportExportPanel's own doc comment) -- same "clean starting point" bookkeeping handleLoad's
    // own success branch does, reusing `sourcePath` (the .xlsx path) as this blueprint's own
    // BlueprintBuildPanel `sourcePath` going forward. `overwriteConfirmedForPath` resets since this isn't
    // a JSON path Save has ever confirmed overwriting.
    const applyImportedBlueprint = (importedBlueprint: unknown, sourcePath: string, conversionEvidence: ParSheetConversionEvidence): void => {
        blankStartRevisionRef.current = undefined;
        resetDraftIdentity();
        // The Projects -> "Open in Start a game" path is one-shot. Clear it before the form-generation
        // remount so the import panel does not reopen on the just-applied draft and offer to import it
        // again (which previously made Apply look as though it had not taken effect).
        setPendingParSheetPath(undefined);
        nextFormGenerationIsClean.current = true;
        editor.loadFrom(importedBlueprint);
        setBlueprintPath(sourcePath);
        setOverwriteConfirmedForPath(undefined);
        // `sourcePath` is the .xlsx workbook, not a JSON blueprint file checkBlueprintSource can read --
        // background source-change detection stays off until a JSON Load/Save gives it a real path to
        // watch (see sourceVersionRef's own doc comment).
        sourceVersionRef.current = undefined;
        sourceCheckPausedRef.current = false;
        setSourceDrift(undefined);
        setLoadView({status: "idle"});
        setSaveView({status: "idle"});
        // Same reasoning as handleLoad's own success branch -- see builtSnapshot's own doc comment.
        setBuiltSnapshot(undefined);
        // This draft's own identity from here on -- see importedFromParSheetPath's own doc comment for how
        // it survives through to the guided flow's first Save (handleGuidedSave) and beyond.
        setImportedFromParSheetPath(sourcePath);
        setParConversionEvidence(conversionEvidence);
        importedParBlueprintRevisionRef.current = editor.state.revision + 1;
    };

    const handleApplyImportedBlueprint = (importedBlueprint: unknown, sourcePath: string, conversionEvidence: ParSheetConversionEvidence): void => {
        if (sequenceDraftDirty) confirm("Apply this workbook and discard unapplied whole-sequence edits?", () => applyImportedBlueprint(importedBlueprint, sourcePath, conversionEvidence));
        else applyImportedBlueprint(importedBlueprint, sourcePath, conversionEvidence);
    };

    // "Restore built blueprint"/"Discard unbuilt changes" (BlueprintBuildPanel's own confirm already
    // gated this before calling it) -- a wholesale replace exactly like Load, except it deliberately does
    // NOT touch `builtSnapshot` itself: the whole point is landing back on the exact content that record
    // describes, so it must stay attached to this draft afterward rather than being cleared as if this
    // were some unrelated blueprint (contrast every other wholesale-replace handler above, which does
    // clear it). Also does not mark the draft clean -- the restored content may still differ from
    // whatever's saved to `blueprintPath` on disk (a build can run against never-saved content), and
    // reporting "no unsaved changes" without knowing that would repeat exactly the mistake `onBuilt` no
    // longer makes (see BlueprintBuildPanel's own `onBuilt` doc comment).
    const handleRestoreBuilt = (blueprintToRestore: unknown): void => {
        editor.loadFrom(blueprintToRestore);
    };

    // A successful Build materializes a real runtime package from exactly the blueprint content this
    // render's own `blueprint` closure describes (see BlueprintBuildPanel's own `onBuilt` doc comment) --
    // a distinct event from editing or loading, but one this step's own freshness contract still covers:
    // "invalidate/revalidate ... when runtime materialization occurs". Re-running guided validation here
    // (guarded by handleValidate's own revision/requestId staleness check -- same guard an auto-validate
    // from the revision-bump effect above relies on) keeps the displayed result provably current with
    // the exact revision that was just materialized, rather than silently continuing to trust whatever
    // "ok" result merely *authorized* the build to start. `builtSnapshot` itself is never invalidated
    // here -- it must keep describing exactly what was materialized regardless of what a later validate
    // finds, the same "never touched" contract handleRestoreBuilt's own doc comment already relies on.
    const handleBuilt = (snapshot: BuiltBlueprintSnapshot): void => {
        // This callback belongs to the submitting draft, even if its panel's cleanup has not
        // run yet. Ordinary edits keep that identity and still compare against the sent snapshot.
        if (!isCurrentDraft()) return;
        setBuiltSnapshot(snapshot);
        if (guided) {
            setValidationView((prev) => (prev.status === "ok" || prev.status === "invalid" || prev.status === "stale" ? {status: "stale"} : prev));
            handleValidate();
        }
    };

    const handleLoadRef = useRef(handleLoad);
    useEffect(() => {
        handleLoadRef.current = handleLoad;
    });
    useEffect(() => {
        if (initialPath && recoveryRequest?.blueprint === undefined) {
            // The router guard already asked before allowing this source-replacing navigation.
            handleLoadRef.current(initialPath, {skipDirtyConfirm: true});
        }
        // A retained Design card can navigate to Home without remounting this
        // permanently mounted editor. Treat its captured source exactly like
        // an initial load so recovery reconstructs the visible form.
    }, [initialPath, recoveryRequest]);

    const applyRecoveryRequest = useCallback((request: NonNullable<typeof recoveryRequest>, isCancelled: () => boolean): void => {
        const replaceDraft = (): void => {
            if (isCancelled()) return;
            resetDraftIdentity();
            // Captured job content is a recoverable draft, not a confirmed disk baseline.
            nextFormGenerationIsClean.current = false;
            editor.loadFrom(request.blueprint);
            setBlueprintPath(typeof request.sourcePath === "string" ? request.sourcePath : undefined);
            setBuildOutDir(initialBuildOutDir);
            setRecoveredDestination(typeof request.destinationPath === "string" ? request.destinationPath : undefined);
            setUndoSnapshot(undefined);
            setRestoredDraftNotice(false);
        };
        if (!recoveryGuardedByNavigation && (editor.getCurrentState().revision !== cleanRevisionRef.current || jsonDraftDirty || sequenceDraftDirty)) {
            confirm("Recover this Design job? The unsaved design and unapplied JSON edits will be replaced.", replaceDraft);
        } else {
            replaceDraft();
        }
    }, [confirm, editor, initialBuildOutDir, jsonDraftDirty, recoveryGuardedByNavigation, resetDraftIdentity, sequenceDraftDirty]);
    const applyRecoveryRequestRef = useRef(applyRecoveryRequest);
    useEffect(() => {
        applyRecoveryRequestRef.current = applyRecoveryRequest;
    }, [applyRecoveryRequest]);
    useEffect(() => {
        if (recoveryRequest?.blueprint === undefined) return undefined;
        const cancellation = {cancelled: false};
        applyRecoveryRequestRef.current(recoveryRequest, () => cancellation.cancelled);
        return () => {
            cancellation.cancelled = true;
        };
        // The recovery request identifies one replacement; edits while a confirmation is open must not retrigger it.
    }, [recoveryRequest]);

    const runSave = (path: string, overwrite: boolean): void => {
        if (Object.keys(fieldIssuesRef.current).length > 0) {
            setSaveView({status: "error", message: "Fix the highlighted field values before saving."});
            return;
        }
        if (sequenceDraftDirty || editor.modeDrafts.current.wholeSequenceDraft?.dirty) {
            setSaveView({status: "error", message: "Apply or cancel whole-sequence edits before saving."});
            return;
        }
        if (!saveGuard.begin()) {
            return;
        }
        // Captured now, at request-send time -- so a further edit made while this save is in flight can
        // never get attributed as "saved" by markClean below once the response actually arrives.
        const snapshot = editor.getCurrentState();
        const savedRevision = snapshot.revision;
        const draftIdentity = draftIdentityRef.current;
        setSaveView({status: "loading"});
        const expectedHash = sourceVersionRef.current?.path === path ? sourceVersionRef.current.hash : undefined;
        saveBlueprint(fetchImpl, path, snapshot.blueprint, overwrite, expectedHash)
            .then((result) => {
                if (draftIdentity !== draftIdentityRef.current) return;
                setSaveView(describeSaveResult(result));
                if (result.status === "ok") {
                    setBlueprintPath(result.path);
                    setOverwriteConfirmedForPath(result.path);
                    markClean(savedRevision);
                    // This exact content is now known to match `result.path` on disk -- see
                    // sourceVersionRef's own doc comment.
                    sourceVersionRef.current = {path: result.path, hash: result.blueprintHash};
                    sourceCheckPausedRef.current = false;
                    // A fresh Save is the other of the two "reload/save" actions that re-establishes
                    // trust -- see sourceDrift's own doc comment.
                    setSourceDrift(undefined);
                }
            })
            .catch((error: unknown) => {
                if (draftIdentity === draftIdentityRef.current) setSaveView({status: "error", message: errorMessage(error)});
            })
            .finally(() => saveGuard.end());
    };

    const handleSave = (path: string): void => {
        runSave(path, overwriteConfirmedForPath === path);
    };

    const handleOverwrite = (path: string): void => {
        confirm(`Overwrite the game design at "${path}"?`, () => runSave(path, true));
    };

    // Only activation of the terminal ok control saves this exact validated model. The first
    // save chooses a managed project; subsequent saves overwrite its confirmed source path.
    // Success clears the recoverable draft and opens the saved project's workspace.
    const saveGuidedProject = (savedRevision: number, savedBlueprint: Record<string, unknown>, tuneRtp = false): void => {
        if (editor.modeDrafts.current.wholeSequenceDraft?.dirty) {
            setManagedSaveView({status: "error", message: "Apply or cancel whole-sequence edits before saving."});
            saveGuard.end();
            return;
        }
        // A retry begins a new Workspace-open lifecycle too, so an older open request cannot reconcile
        // this attempt's UI after it settles.
        workspaceOpenRequestIdRef.current += 1;
        const draftIdentity = draftIdentityRef.current;
        const hasNewerEdits = (): boolean => draftIdentity !== draftIdentityRef.current
            || editor.getCurrentState().revision !== savedRevision
            || Boolean(editor.modeDrafts.current.wholeSequenceDraft?.dirty)
            || jsonDraftDirtyRef.current;
        setWorkspaceOpenError(undefined);
        setExistingProjectOpenError(undefined);
        setManagedSaveView({status: "loading"});
        const alreadyOwnsPath = blueprintPath !== undefined && overwriteConfirmedForPath === blueprintPath;
        // Kept as `{raw, view}` pairs (rather than mapping straight to `describeSaveResult`/
        // `describeSaveManagedResult`, which drop `blueprintHash`) so the success branch below can still
        // read the just-written content's own hash off `raw` for sourceVersionRef.
        const request = alreadyOwnsPath
            ? saveBlueprint(
                fetchImpl,
                blueprintPath,
                savedBlueprint,
                true,
                sourceVersionRef.current?.path === blueprintPath ? sourceVersionRef.current.hash : undefined,
            ).then((raw) => ({raw, view: describeSaveResult(raw)}))
            // PAR evidence is retained by the server's prepared import, keyed
            // to its workbook.  Do not let a browser-retained draft payload
            // become the authority for a durable conversion sidecar.
            : saveManagedBlueprint(fetchImpl, savedBlueprint, importedFromParSheetPath).then((raw) => ({
                raw,
                view: describeSaveManagedResult(raw),
            }));
        request
            .then(({raw, view}) => {
                if (draftIdentity !== draftIdentityRef.current) return;
                setManagedSaveView(view);
                if (view.status === "ok" && raw.status === "ok") {
                    setBlueprintPath(view.path);
                    setOverwriteConfirmedForPath(view.path);
                    markClean(savedRevision);
                    sourceVersionRef.current = {path: view.path, hash: raw.blueprintHash};
                    sourceCheckPausedRef.current = false;
                    // Same as runSave's own success branch -- see sourceDrift's own doc comment.
                    setSourceDrift(undefined);
                    // Home keeps Projects mounted beside this editor, but Projects fetches only when
                    // visible. Give its owner the just-persisted row as well as asking it to reconcile
                    // its list, so the visible Projects update never waits on that request settling.
                    // A guided Save always promises to open the resulting workspace. This includes a
                    // Blueprint loaded from the CLI or another Studio session: its ordinary overwrite
                    // save must still cross Home's Open boundary, which records that recognized project
                    // in the durable Projects registry. Limiting Open to save-managed left those loaded
                    // designs with a visible success claim but no workspace or Projects entry.
                    if (!alreadyOwnsPath) {
                        if ("registeredProject" in raw && raw.registeredProject !== undefined) {
                            onManagedProjectSaved?.(raw.registeredProject);
                        }
                    }
                    // Open the exact source this Save just persisted, rather than treating the
                    // save-managed registry projection as the creation result. The path is both the
                    // concrete Blueprint file the save confirmed and, for a loaded CLI Blueprint, the
                    // source Home must register while opening.
                    // The disk contains the submitted snapshot. Keep newer work in Design instead
                    // of opening that older snapshot and silently abandoning the current draft.
                    if (hasNewerEdits()) {
                        setManagedSaveView({status: "idle"});
                        return;
                    }
                    if (embedded) {
                        clearPersistedBlueprintDraft(draftScope);
                        setManagedSaveView({status: "idle"});
                        setWorkspaceOpenPending(false);
                        setWorkspaceOpenError(undefined);
                        onProjectSaved?.(view.path);
                        return;
                    }
                    const workspaceOpenRequestId = ++workspaceOpenRequestIdRef.current;
                    setWorkspaceOpenPending(true);
                    openWithConfirmation(view.path)
                        .then(({context}) => {
                            if (workspaceOpenRequestId !== workspaceOpenRequestIdRef.current) {
                                return;
                            }
                            setWorkspaceOpenPending(false);
                            if (hasNewerEdits()) {
                                setManagedSaveView({status: "idle"});
                                return;
                            }
                            clearPersistedBlueprintDraft(draftScope);
                            // The saved project is now visibly represented by its Workspace, not by
                            // the hidden creator. Clear the creator result before navigating so a
                            // late render cannot pair a successful Workspace with stale save error
                            // remediation from the previous editor state.
                            setManagedSaveView({status: "idle"});
                            setWorkspaceOpenPending(false);
                            setWorkspaceOpenError(undefined);
                            allowNextDesignNavigation();
                            // Commit the saved workspace before retiring the pending editor action.
                            // A deferred route render otherwise leaves Home actionable under Overview.
                            // Tuning needs the optimizer in view; a plain Save continues into the
                            // design workspace.
                            const destinationState = {
                                ...(mathPreviewStatus === "ok" && !tuneRtp ? {exactMathAfterOpen: true} : {}),
                                ...(tuneRtp ? {focusOptimize: true} : {}),
                            };
                            const destination = tuneRtp ? "optimize" : "gameModel";
                            navigate(`/project/${encodeURIComponent(context.projectRoot)}/${destination}`, {
                                flushSync: true,
                                ...(Object.keys(destinationState).length > 0 ? {state: destinationState} : {}),
                            });
                        })
                        .catch((error: unknown) => {
                            if (workspaceOpenRequestId === workspaceOpenRequestIdRef.current) {
                                setWorkspaceOpenPending(false);
                                // The project was saved successfully; the only thing that stopped was
                                // the follow-up workspace switch. Keep the editor ready to retry without
                                // reporting a scary red failure after an explicit Cancel.
                                if (error instanceof ProjectSwitchCancelledError) {
                                    setManagedSaveView({status: "idle"});
                                    setWorkspaceOpenError("Your game was saved. Opening its workspace was cancelled; return to Your projects to open it when the other work has finished.");
                                    return;
                                }
                                setWorkspaceOpenError(errorMessage(error));
                            }
                        });
                }
            })
            .catch((error: unknown) => {
                if (draftIdentity === draftIdentityRef.current) setManagedSaveView({status: "error", message: errorMessage(error)});
            })
            .finally(() => {
                guidedSaveStartedRef.current = false;
                saveGuard.end();
            });
    };

    const getValidatedGuidedSaveState = (): ReturnType<typeof editor.getCurrentState> | undefined => {
        if (Object.keys(fieldIssuesRef.current).length > 0) return undefined;
        const currentState = editor.getCurrentState();
        if (hasEmptyPaytable(currentState.blueprint)) return undefined;
        const completedValidation = completedValidationRef.current;
        return !editor.modeDrafts.current.wholeSequenceDraft?.dirty && sourceDrift === undefined && completedValidation?.validation.status === "ok"
            && completedValidation.revision === currentState.revision
            && completedValidation.blueprint === currentState.blueprint ? currentState : undefined;
    };

    const beginValidatedGuidedSave = (): void => {
        if (guidedSaveStartedRef.current) return;
        guidedSaveStartedRef.current = true;
        const tuneRtp = guidedSaveTuneRef.current;
        guidedSaveTuneRef.current = false;
        setGuidedSavePending(false);
        setManagedSaveView({status: "loading"});
        // Let React commit any preceding field blur, then recheck the same validated boundary.
        guidedSaveTimerRef.current = setTimeout(() => {
            guidedSaveTimerRef.current = undefined;
            const current = getValidatedGuidedSaveState();
            if (!current) {
                guidedSaveStartedRef.current = false;
                setManagedSaveView({status: "idle"});
                saveGuard.end();
                return;
            }
            saveGuidedProject(current.revision, current.blueprint, tuneRtp);
        }, 0);
    };
    useEffect(() => {
        beginValidatedGuidedSaveRef.current = beginValidatedGuidedSave;
    });

    const handleGuidedSave = (tuneRtp = false): void => {
        setValidationRevealed(true);
        setValidationFocusRequest((request) => request + 1);
        if (isFreshBlank || hasFieldIssues || paytableEmpty || lineModelWithoutPaylines) {
            if (validationView.status !== "loading") {
                handleValidateRef.current();
            }
            return;
        }
        if (shapeBalanceNotice.status === "loading") {
            // The paytable scale is still being calculated and applied. Saving now would persist the
            // pre-scale design while the page is about to show the scaled one -- the exact race that
            // produced a saved 645% draft after the author had seen a 96% preview.
            return;
        }
        if (workspaceOpenPending || guidedSavePending || managedSaveView.status === "loading" || sequenceDraftDirty) {
            return;
        }
        if (!saveGuard.begin()) {
            return;
        }
        guidedSaveTuneRef.current = tuneRtp;
        setGuidedSavePending(true);
        // A focus transfer to the button can commit a blur edit after this click. Give React one
        // task to publish that revision, then either use the already-validated snapshot or ask the
        // normal freshness-aware validator to check the edited revision. The click is no longer
        // lost when the button briefly changes to "Checking design…".
        window.setTimeout(() => {
            const savedState = getValidatedGuidedSaveState();
            if (savedState !== undefined) {
                beginValidatedGuidedSaveRef.current();
                return;
            }
            if (validationView.status === "invalid" || validationView.status === "error" ||
                validationView.status === "inconclusive") {
                setGuidedSavePending(false);
                guidedSaveStartedRef.current = false;
                guidedSaveTuneRef.current = false;
                saveGuard.end();
                return;
            }
            handleValidateRef.current();
        }, 0);
    };

    // Complete a queued Create/Save as soon as the current revision's validation succeeds. An
    // invalid or unavailable result releases the same guard so the button can report the problem.
    useEffect(() => {
        if (!guidedSavePending) return;
        if (validationView.status === "ok") {
            const savedState = getValidatedGuidedSaveState();
            if (savedState !== undefined) {
                beginValidatedGuidedSaveRef.current();
            }
            return;
        }
        if (validationView.status === "invalid" || validationView.status === "error" || validationView.status === "inconclusive") {
            setGuidedSavePending(false);
            guidedSaveStartedRef.current = false;
            guidedSaveTuneRef.current = false;
            saveGuard.end();
        }
        // getValidatedGuidedSaveState reads the same current editor/refs this effect is keyed on;
        // adding its changing function identity would re-arm the queued-save check on every render.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [editor.state.revision, guidedSavePending, saveGuard, validationView]);

    // A collision is recoverable without asking the author to invent an id: the server offers the first
    // free managed sibling (for example classic-slot-2), and this applies it to the draft so the next
    // Create click is valid. Never applied automatically: a Game id is identity, not a cosmetic name.
    const applySuggestedGameId = (suggestedGameId: string): void => {
        mutateBlueprint((draft) => {
            const info = typeof draft.info === "object" && draft.info !== null && !Array.isArray(draft.info)
                ? {...(draft.info as Record<string, unknown>)}
                : {};
            info.id = suggestedGameId;
            draft.info = info;
        });
        setManagedSaveView({status: "idle"});
        setExistingProjectOpenError(undefined);
    };
    const suggestedGameId = managedSaveView.status === "failed" ? managedSaveView.suggestedGameId : undefined;
    // Older/damaged collisions may not carry a server suggestion. Never invent a clickable id in that
    // case: the client cannot know which sibling ids are free, and a "try classic-slot-2" that is
    // itself taken reads as a broken product. Keep the field error, let the author choose, and only
    // offer a one-click candidate when the server has actually checked one.
    const collisionNeedsFieldError = managedSaveView.status === "failed"
        && (/Game id|already exists|belongs to a game design/i).test(managedSaveView.message);
    const gameIdConflict = guided && (suggestedGameId !== undefined || collisionNeedsFieldError)
        ? {
            ...(suggestedGameId === undefined ? {} : {suggestedGameId}),
            ...(suggestedGameId === undefined ? {} : {onUseSuggested: () => applySuggestedGameId(suggestedGameId)}),
        }
        : undefined;
    // The collision message describes the id that was submitted. Once the author changes that id,
    // keeping the old red error (and its suggestion) visible would be misleading.
    const dismissSaveFailureOnGameIdEdit = (): void => {
        if (managedSaveView.status !== "failed") return;
        if (managedSaveView.suggestedGameId === undefined
            && managedSaveView.existingProjectPath === undefined
            && !(/Game id|already exists/i).test(managedSaveView.message)) {
            return;
        }
        setManagedSaveView({status: "idle"});
        setExistingProjectOpenError(undefined);
    };

    const {blueprint, revision} = editor.state;
    const lineModelWithoutPaylines = guided
        && isLineWinModel(blueprint)
        && (!Array.isArray(blueprint.paylines) || blueprint.paylines.length === 0);
    const blueprintInfo = typeof blueprint.info === "object" && blueprint.info !== null && !Array.isArray(blueprint.info)
        ? blueprint.info as Record<string, unknown>
        : undefined;
    const gameName = typeof blueprintInfo?.name === "string" && blueprintInfo.name.trim().length > 0
        ? blueprintInfo.name.trim()
        : "Untitled game";
    const isFreshBlank = guided
        && blankStartRevisionRef.current !== undefined
        && isStructurallyBlank(blueprint)
        && blueprintPath === undefined
        && importedFromParSheetPath === undefined;
    const symbolsEmpty = !Array.isArray(blueprint.symbols) || blueprint.symbols.length === 0;
    const showFixMissingAction = validationRevealed && hasFixableMissingValues(blueprint);
    const paytableEmpty = hasEmptyPaytable(blueprint);
    // The shared validator calls an empty paytable a warning because a zero-pay model still executes.
    // Studio does not consider such a game ready to save, so its display view promotes that warning
    // to an error while the canonical server result stays available for source/validation bookkeeping.
    const displayValidationView = useMemo(
        () => applyBlueprintValidationPolicy(validationView, blueprint),
        [blueprint, validationView],
    );
    // Save must not look like it only found one problem because the server response has not arrived
    // yet. These prompts mirror the validator's own required-field checks, so every empty required
    // section gets its badge and message immediately; once the canonical result lands, its identical
    // issue replaces the prompt instead of being counted twice.
    const requiredIssues = useMemo<ValidationIssue[]>(() => {
        if (!validationRevealed) return [];
        const issues: ValidationIssue[] = [];
        const info = blueprint.info;
        if (typeof info !== "object" || info === null || Array.isArray(info)) {
            issues.push({
                code: "blueprint-info-missing",
                severity: "error",
                message: '"info" must be an object with non-empty "id"/"name"/"version" strings.',
            });
        } else {
            for (const field of ["name", "id", "version"] as const) {
                const value = (info as Record<string, unknown>)[field];
                if (typeof value !== "string" || value.trim().length === 0) {
                    issues.push({
                        code: `blueprint-info-invalid-${field}`,
                        severity: "error",
                        path: `info.${field}`,
                        message: `"info.${field}" must be a non-empty string.`,
                    });
                }
            }
        }
        const symbols = blueprint.symbols;
        if (!Array.isArray(symbols) || symbols.length === 0 || symbols.some((symbol) => typeof symbol !== "string" || symbol.length === 0)) {
            issues.push({
                code: "blueprint-symbols-invalid",
                severity: "error",
                message: '"symbols" must be a non-empty array of non-empty strings.',
            });
        }
        const paytable = blueprint.paytable;
        if (typeof paytable !== "object" || paytable === null || Array.isArray(paytable)) {
            issues.push({
                code: "blueprint-paytable-missing",
                severity: "error",
                message: '"paytable" must be an object mapping symbol ids to {matchCount: betMultiplier}.',
            });
        } else if (paytableEmpty) {
            issues.push({
                code: "blueprint-paytable-empty",
                severity: "error",
                message: 'The authored empty "paytable" pays zero for every symbol.',
            });
        }
        const bets = blueprint.availableBets;
        if (bets !== undefined && (!Array.isArray(bets) || bets.length === 0 || !bets.every((bet) => typeof bet === "number" && Number.isFinite(bet) && bet > 0))) {
            issues.push({
                code: "blueprint-availablebets-invalid",
                severity: "error",
                message: '"availableBets", if present, must be a non-empty array of finite positive numbers.',
            });
        }
        return issues;
    }, [blueprint, validationRevealed]);

    // A pending automatic validation is a prerequisite of the guided save, so the one conflicting
    // primary action must look and behave busy for that whole validation/save sequence. Editing stays
    // available: it is how an author corrects the model while the older validation becomes stale.
    // The saved design is not yet an opened workspace. Retain the same busy
    // primary action through Open so a valid model cannot authorize another
    // Create/Save while the first pointer's Overview transition is pending.
    const paytableBalancePending = shapeBalanceNotice.status === "loading";
    const guidedActionPending = managedSaveView.status === "loading" || validationView.status === "loading" || workspaceOpenPending || guidedSavePending;
    // Server validation and the authored-payline requirement are revealed by the first Save click.
    // Local field issues (an invalid number still visible in an input) remain immediate and blocking.
    // Operational work (a running paytable scale or save) always blocks.
    // Create is deliberately clickable even when required fields are missing. Its job on that click is
    // to reveal the first validation problem and highlight the fields, not to look dead. Only work that
    // would race an in-flight operation keeps it disabled.
    const guidedActionDisabled = sequenceDraftDirty || paytableBalancePending || managedSaveView.status === "loading" || workspaceOpenPending || guidedSavePending || sourceDrift !== undefined;
    let guidedActionTitle: string | undefined;
    if (paytableBalancePending) {
        guidedActionTitle = "Wait for the paytable scale to finish so the saved design matches the preview.";
    } else if (sourceDrift !== undefined) {
        guidedActionTitle = "Reload the changed saved version before saving.";
    } else if (guidedSavePending) {
        guidedActionTitle = "Studio is checking the latest edit, then it will save and open the workspace.";
    }
    let saveAndTuneDisabledReason: string | undefined;
    if (paytableBalancePending) {
        saveAndTuneDisabledReason = "Wait for the paytable scale to finish before saving and tuning.";
    } else if (validationRevealed && paytableEmpty) {
        saveAndTuneDisabledReason = "Add at least one payout before saving and tuning.";
    } else if (managedSaveView.status === "loading" || workspaceOpenPending || guidedSavePending) {
        saveAndTuneDisabledReason = "Wait for the current save to finish.";
    } else if (sequenceDraftDirty) {
        saveAndTuneDisabledReason = "Apply or cancel whole-sequence edits first.";
    } else if (sourceDrift !== undefined) {
        saveAndTuneDisabledReason = "Reload or resolve the changed source first.";
    }
    // Mantine hides a Button's label while `loading` is true. During validation that left the primary
    // action as an unlabeled spinner, so keep the validation phase labelled and reserve the loading
    // treatment for the actual save/open writes.
    const savingBackToSource = blueprintPath !== undefined && overwriteConfirmedForPath === blueprintPath;
    let guidedActionLabel: string;
    if (managedSaveView.status === "loading") {
        guidedActionLabel = savingBackToSource ? "Saving…" : "Creating…";
    } else if (workspaceOpenPending) {
        guidedActionLabel = "Opening…";
    } else {
        guidedActionLabel = savingBackToSource ? "Save" : "Create";
    }
    let guidedActionDescriptionId: string | undefined;
    if (validationRevealed && isFreshBlank) {
        guidedActionDescriptionId = "blueprint-symbols-empty";
    } else if (validationRevealed && symbolsEmpty) {
        guidedActionDescriptionId = "blueprint-symbols-required";
    } else if (validationRevealed && paytableEmpty) {
        guidedActionDescriptionId = "blueprint-paytable-required";
    } else if (validationRevealed && lineModelWithoutPaylines) {
        guidedActionDescriptionId = "blueprint-paylines-required";
    } else if (workspaceOpenPending) {
        guidedActionDescriptionId = "blueprint-create-game-opening";
    } else if (managedSaveView.status === "loading") {
        guidedActionDescriptionId = "blueprint-create-game-saving";
    } else if (sequenceDraftDirty) {
        guidedActionDescriptionId = "blueprint-create-game-sequences";
    } else if (guidedSavePending) {
        guidedActionDescriptionId = "blueprint-create-game-queued";
    }
    let buildBlockedMessage: string | undefined;
    if (guided) {
        buildBlockedMessage = "Studio must finish validating this design before building.";
        if (sourceDrift !== undefined) {
            buildBlockedMessage = "Reload or save the changed source before building.";
        } else if (jsonDraftDirty) {
            buildBlockedMessage = "Apply or discard the JSON edit before building.";
        } else if (displayValidationView.status === "invalid") {
            buildBlockedMessage = "Fix the validation errors above before building.";
        } else if (managedSaveView.status === "loading" || workspaceOpenPending) {
            buildBlockedMessage = "Wait for this design to finish saving and opening before building.";
        }
    }

    const showStartingPoint = guided &&
        !embedded &&
        !startingPointDismissed &&
        blueprintPath === undefined &&
        !isDirty &&
        importedFromParSheetPath === undefined &&
        initialParSheetPath === undefined &&
        recoveryRequest === undefined;
    // The start rows are usually tapped after scrolling down on a phone. Once the chosen card hides
    // them, return to the top before the sticky save bar paints over the new editor controls.
    const wasShowingStartingPointRef = useRef(showStartingPoint);
    useEffect(() => {
        if (wasShowingStartingPointRef.current && !showStartingPoint) {
            // Give the editor its own history entry when it was opened from the in-page start menu.
            // The URL does not change, but Browser Back can then return to the choices instead of
            // skipping past Home. Route-driven entries (a project, the Projects list, a recovery job)
            // already have their own history entry and must not gain a duplicate one.
            if (initialPath === undefined && initialParSheetPath === undefined && recoveryRequest === undefined && !designStarted) {
                navigate(`${location.pathname}${location.search}`, {
                    state: {...(location.state as Record<string, unknown> | null), pokieDesignStarted: true},
                });
            }
            // Layout replacement and browser scroll anchoring can land after the first frame, so hold
            // the top position through a short settle window instead of racing them once.
            const timers = [0, 150, 400].map((delay) => window.setTimeout(() => {
                window.scrollTo({top: 0, behavior: "auto"});
            }, delay));
            wasShowingStartingPointRef.current = false;
            return () => timers.forEach((timer) => window.clearTimeout(timer));
        }
        wasShowingStartingPointRef.current = showStartingPoint;
        return undefined;
    }, [showStartingPoint]);

    // Browser Back from a start-card editor lands on the previous (start chooser) entry. Reset the
    // in-memory editor without adding another history entry so the visible start screen and the
    // address bar agree. A dirty draft was already confirmed by the shared navigation guard.
    const designStartedRef = useRef(designStarted);
    useEffect(() => {
        const wasStarted = designStartedRef.current;
        designStartedRef.current = designStarted;
        if (wasStarted && !designStarted && !showStartingPoint) {
            resetToStartChoicesRef.current();
        }
    }, [designStarted, showStartingPoint]);
    const validationPanel = (
        <BlueprintValidationPanel view={displayValidationView} fieldIssueCount={Object.keys(fieldIssues).length} onValidate={handleValidate} automatic={guided} onCancel={() => {
            validateRequestIdRef.current++;
            validationAbortRef.current?.abort();
            completedValidationRef.current = undefined;
            setValidationView({status: "error", message: "Validation cancelled. Retry to check the current design."});
        }} />
    );
    // A uniform paytable scale is exact for paytable-driven wins, including free-game wins. Fixed feature
    // awards do not scale, so the panel shows the exact before/after result and recommends reviewing it
    // instead of hiding the action whenever a mechanic exists (the old behavior forced feature games into
    // the much slower multi-field optimizer for even a simple uniform RTP move).
    const canBalanceSavedPaytable = guided && blueprintPath !== undefined;
    const hasFreeGamesConfigured = readFreeGames(editor.state.blueprint) !== undefined;
    const canUndoReplace = undoSnapshot !== undefined && undoSnapshot.validAtRevision === revision;
    const canRevertToSaved = savingBackToSource && isDirty;
    const handleUndoChanges = (): void => {
        if (canUndoReplace) {
            handleUndoReplace();
            return;
        }
        if (blueprintPath !== undefined) runLoad(blueprintPath, {discardRetainedDraft: true});
    };

    let balancePaytableNotice: PaytableBalanceNotice | undefined;
    if (shapeBalanceNotice.status === "ok") {
        balancePaytableNotice = {
            status: "ok",
            targetRtp: shapeBalanceNotice.targetRtp,
            scope: shapeBalanceNotice.scope,
            before: shapeBalanceNotice.before,
            after: shapeBalanceNotice.after,
        };
    } else if (shapeBalanceNotice.status === "error") {
        balancePaytableNotice = {status: "error", message: shapeBalanceNotice.message};
    }
    const balancePaytableProgress = shapeBalanceNotice.status === "loading"
        ? {
            phase: shapeBalanceNotice.phase,
            ...(shapeBalanceNotice.processed === undefined ? {} : {processed: shapeBalanceNotice.processed}),
            ...(shapeBalanceNotice.total === undefined ? {} : {total: shapeBalanceNotice.total}),
        }
        : undefined;
    const fixMissingValues = (target: FixableBlueprintSection | "all"): void => {
        let fixed: FixableBlueprintSection[] = [];
        mutateBlueprint((draft) => {
            if (target === "all") {
                fixed = fixAllMissingBlueprintValues(draft);
            } else if (fixBlueprintMissingSection(draft, target)) {
                fixed = [target];
            }
        });
        if (fixed.length > 0) {
            if (fixed.includes("basics")) dismissSaveFailureOnGameIdEdit();
            notifications.show({
                color: "teal",
                title: "Missing values filled",
                message: `Auto-filled ${fixed.map((section) => FIXABLE_SECTION_LABELS[section]).join(", ")}.`,
            });
        } else {
            notifications.show({
                color: "gray",
                title: "Nothing to fill",
                message: target === "all" ? "No missing required values were found." : `No missing values were found in ${FIXABLE_SECTION_LABELS[target]}.`,
            });
        }
    };

    const reviewContent = (
        <div className="studio-summary" data-pokie-summary="true">
            <header className="studio-summary-header">
                <div className="studio-summary-heading">
                    <Group gap="xs" align="center">
                        <span className="studio-summary-title-icon" aria-hidden="true">
                            <IconChecklist size={22} stroke={1.7} />
                        </span>
                        <Title order={2} className="studio-summary-title">Overview</Title>
                    </Group>
                    <Text size="sm" c="dimmed">
                        Design overview and math snapshot.
                    </Text>
                </div>
                <Button
                    variant="default"
                    size="sm"
                    leftSection={<IconSparkles size={16} stroke={1.7} aria-hidden="true" />}
                    loading={createRandomGamePending}
                    onClick={handleCreateRandomGame}
                    data-pokie-create-random-game="true"
                    title="Create a whole game with random values in every section."
                >
                    Create a random game
                </Button>
            </header>
            <div data-pokie-check-model-math="true" className="studio-summary-content">
                <GameModelPreviewPanel
                    key={`gamemodel-${editor.formGeneration}`}
                    embedded
                    active={activeDesignSection === "review"}
                    blueprint={blueprint}
                    sourcePath={blueprintPath}
                    revision={editor.state.revision}
                    onEditSection={onRequestSection ?? setActiveDesignSection}
                />
                <MathSnapshotPanel
                    key={`mathpreview-${editor.formGeneration}`}
                    embedded
                    disabledReason={lineModelWithoutPaylines ? "Add at least one payline in Layout before calculating math." : undefined}
                    blueprint={blueprint}
                    projectRoot={blueprintPath}
                    onStatusChange={setMathPreviewStatus}
                    onSaveAndTune={guided ? () => handleGuidedSave(true) : undefined}
                    saveAndTuneDisabledReason={guided ? saveAndTuneDisabledReason : undefined}
                    onBalancePaytable={canBalanceSavedPaytable ? (request) => {
                        handleBalancePaytable(request.targetRtp, request.scope).catch(() => undefined);
                    } : undefined}
                    balancePaytablePending={shapeBalanceNotice.status === "loading"}
                    balancePaytableNotice={canBalanceSavedPaytable ? balancePaytableNotice : undefined}
                    balancePaytableProgress={canBalanceSavedPaytable ? balancePaytableProgress : undefined}
                    hasFreeGames={hasFreeGamesConfigured}
                    onSaveAsNewProject={canBalanceSavedPaytable ? () => setSaveAsNewProjectOpen(true) : undefined}
                    onOpenOverview={savingBackToSource ? () => {
                        const root = blueprintPath?.replace(/[\/][^\/]*$/, "");
                        if (root !== undefined && root.length > 0) {
                            navigate(`/project/${encodeURIComponent(root)}/overview`, {
                                state: {exactMathAfterOpen: true},
                            });
                        }
                    } : undefined}
                />
            </div>
        </div>
    );

    const previewBlockingIssues: Array<{section?: BlueprintSectionId; message: string}> = [];
    const seenPreviewIssues = new Set<string>();
    const addPreviewIssue = (message: string, section?: BlueprintSectionId): void => {
        const key = `${section ?? "other"}\u0000${message}`;
        if (seenPreviewIssues.has(key)) return;
        seenPreviewIssues.add(key);
        previewBlockingIssues.push({message, ...(section === undefined ? {} : {section})});
    };
    for (const entry of fieldIssueEntries) addPreviewIssue(entry.message, entry.section);
    if (sequenceDraftDirty) addPreviewIssue("Apply or cancel whole-sequence edits first.", "reels");
    if (paytableBalancePending) addPreviewIssue("Wait for the paytable scale to finish.", "paytable");
    if (displayValidationView.status === "invalid") {
        const classified = classifyIssuesBySection(displayValidationView.errors);
        for (const section of BLUEPRINT_SECTIONS) {
            if (section.id === "review" || section.id === "preview") continue;
            for (const issue of classified.bySection[section.id]) {
                addPreviewIssue(friendlyReviewMessage(issue.code, issue.message), section.id);
            }
        }
        for (const issue of classified.unclassified) addPreviewIssue(friendlyReviewMessage(issue.code, issue.message));
    }
    if (lineModelWithoutPaylines) addPreviewIssue("Add at least one payline.", "layout");
    if (symbolsEmpty) addPreviewIssue("Add at least one symbol.", "symbols");
    if (paytableEmpty) addPreviewIssue("Add at least one payout.", "paytable");
    if (isFreshBlank && previewBlockingIssues.length === 0) addPreviewIssue("Choose a starting point or add symbols and payouts.");
    const previewErrors = displayValidationView.status === "invalid" ? displayValidationView.errors.length : 0;
    let previewBlockReason: string | undefined;
    if (hasFieldIssues) {
        previewBlockReason = "Fix the highlighted field values.";
    } else if (sequenceDraftDirty) {
        previewBlockReason = "Apply or cancel whole-sequence edits first.";
    } else if (paytableBalancePending) {
        previewBlockReason = "Wait for the paytable scale to finish.";
    } else if (lineModelWithoutPaylines) {
        previewBlockReason = "Add at least one payline in Layout.";
    } else if (symbolsEmpty) {
        previewBlockReason = "Add at least one symbol.";
    } else if (paytableEmpty) {
        previewBlockReason = "Add at least one payout.";
    } else if (previewErrors > 0) {
        previewBlockReason = `${previewErrors} error${previewErrors === 1 ? "" : "s"} to fix.`;
    } else if (displayValidationView.status === "error" || displayValidationView.status === "inconclusive") {
        previewBlockReason = "The design check couldn't complete. Run validation again.";
    } else if (isFreshBlank) {
        previewBlockReason = "Choose a starting point or add symbols and payouts.";
    }
    const previewReady = displayValidationView.status === "ok" && previewBlockReason === undefined;
    const previewChecking = !previewReady && previewBlockReason === undefined
        && (displayValidationView.status === "idle" || displayValidationView.status === "loading" || displayValidationView.status === "stale" || validationView.status === "loading");
    const previewContent = (
        <div className="studio-preview" data-pokie-preview="true">
            <header className="studio-preview-header">
                <Group gap="xs" align="center">
                    <span className="studio-preview-title-icon" aria-hidden="true">
                        <IconPlayerPlay size={22} stroke={1.7} />
                    </span>
                    <Title order={2} className="studio-preview-title">Preview</Title>
                </Group>
                <Text size="sm" c="dimmed">
                    Play the current design.
                </Text>
            </header>
            <DraftPreviewPanel
                blueprint={blueprint}
                active={activeDesignSection === "preview" && isVisible}
                ready={previewReady}
                checking={previewChecking}
                blockReason={previewBlockReason}
                blockingIssues={previewBlockingIssues}
                onOpenSummary={() => setActiveDesignSection("review")}
                onOpenSection={(section) => setActiveDesignSection(section)}
            />
        </div>
    );

    const formModeContent = guided ? (
        <SectionedFormEditor
            key={editor.formGeneration}
            blueprint={blueprint}
            mutate={mutateBlueprint}
            drafts={editor.drafts}
            modeDrafts={editor.modeDrafts}
            revision={revision}
            validationView={displayValidationView}
            fieldIssues={fieldIssues}
            gameIdConflict={gameIdConflict}
            onGameIdChanged={dismissSaveFailureOnGameIdEdit}
            onSequenceDirtyChange={setSequenceDraftDirty}
            initialSection={activeDesignSection}
            onSectionChange={setActiveDesignSection}
            onFreeGamesAdded={() => setFreeGamesBalanceOffer(true)}
            reviewContent={reviewContent}
            previewContent={previewContent}
            visibleSections={visibleDesignSections}
            onlySection={onlyDesignSection}
            layoutErrorMessage={validationRevealed && lineModelWithoutPaylines ? "At least one payline is required." : undefined}
            validationRevealed={validationRevealed}
            localIssues={requiredIssues}
            focusRequest={validationFocusRequest}
        />
    ) : (
        <div key={editor.formGeneration}>
            <MetadataFieldset blueprint={blueprint} mutate={mutateBlueprint} />
            <LayoutFieldset blueprint={blueprint} mutate={mutateBlueprint} />
            <SymbolsTable blueprint={blueprint} mutate={mutateBlueprint} />
            <BetsList blueprint={blueprint} mutate={mutateBlueprint} />
            <PaylinesEditor blueprint={blueprint} mutate={mutateBlueprint} />
            <PaytableEditor blueprint={blueprint} mutate={mutateBlueprint} />
            <ReelGenerationModeSelector blueprint={blueprint} mutate={mutateBlueprint} drafts={editor.drafts} modeDrafts={editor.modeDrafts} revision={revision} onDirtyChange={setSequenceDraftDirty} />
        </div>
    );

    const jsonPanel = (
        // Keyed the same way ParSheetImportExportPanel is -- an uncontrolled Textarea would otherwise
        // keep showing the previous blueprint's JSON after a wholesale replace (New/Random/Load).
        <BlueprintJsonPanel
            key={`json-${editor.formGeneration}`}
            jsonText={editor.state.jsonText}
            jsonError={editor.state.jsonError}
            onApply={text => {
                if (sequenceDraftDirty) confirm("Replace the game design and discard unapplied whole-sequence edits?", () => editor.applyJson(text));
                else editor.applyJson(text);
            }}
            onDraftDirtyChange={reportJsonDraftDirty}
        />
    );

    const parSheetPanel = (
        <div id="par-sheet-import-export">
            <ParSheetImportExportPanel
                // A wholesale blueprint replace (New/Load/a successful JSON apply) must reset this
                // panel's own in-progress import/export state entirely -- same "remount via a
                // formGeneration-keyed ancestor" technique ReelStripGenerationEditor relies on.
                key={editor.formGeneration}
                blueprint={blueprint}
                blueprintPath={blueprintPath}
                allowExport={!guided}
                revision={revision}
                onApplyImportedBlueprint={handleApplyImportedBlueprint}
                initialImportPath={recoverParImport ? undefined : pendingParSheetPath}
                initialImportFieldPath={recoverParImport ? pendingParSheetPath : undefined}
                initialExportPath={typeof recoveryRequest?.destinationPath === "string" && recoveryRequest.blueprint !== undefined ? recoveryRequest.destinationPath : undefined}
                onImportSettled={onParImportSettled}
            />
        </div>
    );

    const buildPanel = (
        <div>
            {guided && (
                <Text size="sm" c="dimmed" mb="sm">
                    Build exports the validated draft to a new or empty directory. It does not save or write
                    back to the source file.
                </Text>
            )}
            <BlueprintBuildPanel
                // Output directory/Build Preview/current build-attempt status are this panel's own
                // local, transient state; `builtSnapshot` deliberately lives in the page so it survives
                // this remount.
                key={`build-${editor.formGeneration}`}
                blueprint={blueprint}
                sourcePath={blueprintPath}
                initialOutDir={buildOutDir}
                builtSnapshot={builtSnapshot}
                isCurrentDraft={isCurrentDraft}
                onBuilt={handleBuilt}
                onRestoreBuilt={handleRestoreBuilt}
                blocked={guided ? displayValidationView.status !== "ok" || sourceDrift !== undefined || jsonDraftDirty || guidedActionPending : displayValidationView.status === "invalid"}
                blockedMessage={buildBlockedMessage}
            />
        </div>
    );

    const fileToolsPanel = (
        <BlueprintLoadSaveControls
            onNew={openNewDialog}
            onLoad={handleLoad}
            onSave={handleSave}
            onOverwrite={handleOverwrite}
            onReloadConflict={handleLoad}
            // NewBlueprintDialog reuses these exact same handlers; suppress the page copy while it is
            // open so a load/save error never renders twice.
            loadView={newDialogOpened ? {status: "idle"} : loadView}
            saveView={newDialogOpened ? {status: "idle"} : saveView}
            initialLoadPath=""
            initialSavePath=""
            saveBlockedReason={hasFieldIssues ? "Fix the highlighted field values in the form before saving." : undefined}
            showNewAction={!guided && !showStartingPoint}
        />
    );

    return (
        <BlueprintFieldIssuesProvider report={reportFieldIssue}>
        <div ref={designRegion} className="studio-design-editor">
            {guided && (
                <>
                    {(!showStartingPoint || returnTo !== undefined) && !embedded && (
                        <Button
                            className="studio-back-to-starts"
                            variant="subtle"
                            size="compact-sm"
                            mb="xs"
                            leftSection={<IconArrowLeft size={16} />}
                            onClick={returnTo === undefined ? returnToStartChoices : () => navigate(returnTo)}
                        >
                            {returnTo === undefined ? "Back to starts" : (returnLabel ?? "Back")}
                        </Button>
                    )}
                    <Group
                        justify="space-between"
                        align="center"
                        wrap="wrap"
                        gap="sm"
                        mb={showStartingPoint ? undefined : (blueprintPath === undefined ? "md" : "xs")}
                    >
                        <Group gap="sm" align="center" wrap="wrap">
                            <Title id="design-game-heading" order={1}>{showStartingPoint ? "Design Your Game" : gameName}</Title>
                            {!showStartingPoint && isDirty && (
                                <Badge
                                    color="yellow"
                                    variant="light"
                                    size="sm"
                                    tt="none"
                                    data-pokie-unsaved-indicator="true"
                                    title="This draft differs from the saved design. Save before leaving if you want to keep it."
                                >
                                    Unsaved
                                </Badge>
                            )}
                            {!showStartingPoint && onlyDesignSection === "review" && (canUndoReplace || canRevertToSaved) && (
                                <Anchor component="button" type="button" size="sm" onClick={handleUndoChanges} data-pokie-undo-title="true" title="Discard unsaved changes and restore the saved design">
                                    Undo
                                </Anchor>
                            )}
                        </Group>
                        {titleAction}
                    </Group>
                    {!showStartingPoint && blueprintPath !== undefined && (
                        <CopyableProjectPath path={blueprintPath} className="studio-design-project-path" />
                    )}
                    {restoredDraftNotice && (
                        <div className="studio-draft-restored" data-pokie-draft-restored="true" role="status">
                            <IconRestore size={18} stroke={1.8} aria-hidden="true" className="studio-draft-restored-icon" />
                            <div className="studio-draft-restored-copy">
                                <Text size="sm" fw={600}>Unsaved draft restored</Text>
                                <Text size="sm" c="dimmed">
                                    Your edits from this tab are back. Nothing has been saved yet.
                                </Text>
                            </div>
                            <Button className="studio-draft-restored-dismiss" variant="subtle" size="compact-sm" onClick={dismissRestoredDraftNotice}>
                                Dismiss
                            </Button>
                        </div>
                    )}
                    {showStartingPoint && (
                        <div data-pokie-starting-point>
                            <StartingPointPanel
                                onStartLine={() => {
                                    setStarterModeNotice(undefined);
                                    setValidationRevealed(false);
                                    setStartingPointDismissed(true);
                                    scrollDesignTop();
                                }}
                                onStartWays={() => {
                                    setStarterModeNotice("ways");
                                    setValidationRevealed(false);
                                    setStartingPointDismissed(true);
                                    mutateBlueprint((draft) => {
                                        // Ways do not read the line table. Remove the dormant authored
                                        // table here so this standard shape starts without a
                                        // "paylines ... has no effect" validation warning.
                                        Reflect.deleteProperty(draft, "paylines");
                                        draft.winModel = {type: "ways"};
                                    });
                                    scrollDesignTop();
                                }}
                                onStartClusters={() => {
                                    setStarterModeNotice("clusters");
                                    setValidationRevealed(false);
                                    setStartingPointDismissed(true);
                                    mutateBlueprint((draft) => {
                                        Reflect.deleteProperty(draft, "paylines");
                                        draft.winModel = {type: "clusters", minimumClusterSize: 5};
                                        extendClusterPaytable(draft);
                                    });
                                    scrollDesignTop();
                                }}
                                onStartBlank={handleChooseBlank}
                                onDeveloperTools={() => openDeveloperTools("files")}
                            />
                        </div>
                    )}
                    {!showStartingPoint && starterModeNotice !== undefined && (
                        <Alert color="yellow" variant="light" title={`${starterModeTitle(starterModeNotice)} layout applied`} mb="md" data-pokie-starter-mode-notice={starterModeNotice}>
                            {starterModeNotice === "clusters"
                                ? `The win model is now Clusters. The paytable was extended to connected groups from ${clusterGridBounds(blueprint)?.minimum ?? 5} to ${clusterGridBounds(blueprint)?.maximum ?? "the whole grid"} symbols. Reel weights are unchanged, so exact RTP will differ. Open Overview to see the current exact result.`
                                : `The win model is now ${starterModeTitle(starterModeNotice)}. The paytable and reel weights are unchanged, so exact RTP will differ. Open Overview to see the current exact result.`}
                            <Group gap="xs" mt="xs" align="center" wrap="wrap">
                                <Button
                                    size="sm"
                                    variant="filled"
                                    loading={shapeBalanceNotice.status === "loading"}
                                    onClick={() => {
                                        handleBalancePaytable().catch(() => undefined);
                                    }}
                                    data-pokie-balance-standard-shape="true"
                                >
                                    Scale to 96%
                                </Button>
                                <Text size="xs" c="dimmed">
                                    Scales every paytable payout to the 96% target and applies the result to the draft.
                                    Overview reruns exact math after scaling. Save stays disabled until the calculation finishes.
                                </Text>
                            </Group>
                            <Text size="xs" mt={4}>
                                <Anchor component="button" type="button" onClick={() => setStarterModeNotice(undefined)}>Dismiss</Anchor>
                            </Text>
                        </Alert>
                    )}
                    {!showStartingPoint && (
                    <div className="studio-create-action-bar studio-editor-toolbar" data-pokie-primary-action-bar>
                        <div className="studio-editor-toolbar-row studio-editor-toolbar-row--save-only">
                            <QuickActions className={`studio-save-actions${showFixMissingAction ? " studio-save-actions--fixable" : ""}`}>
                            {showFixMissingAction && (
                                <Button
                                    variant="default"
                                    size="sm"
                                    leftSection={<IconSparkles size={15} stroke={1.7} aria-hidden="true" />}
                                    onClick={() => fixMissingValues("all")}
                                    data-pokie-fix-missing="true"
                                >
                                    Fix missing
                                </Button>
                            )}
                            <Button
                                id="blueprint-create-game"
                                data-pokie-validation-state={displayValidationView.status}
                                leftSection={savingBackToSource ? <IconDeviceFloppy size={16} stroke={1.7} aria-hidden="true" /> : undefined}
                                onClick={() => handleGuidedSave()}
                                disabled={guidedActionDisabled || (savingBackToSource && !isDirty)}
                                aria-describedby={guidedActionDescriptionId}
                                loading={managedSaveView.status === "loading" || workspaceOpenPending}
                                aria-busy={guidedActionPending || undefined}
                                title={guidedActionTitle}
                            >
                                {guidedActionLabel}
                            </Button>
                            {(canUndoReplace || canRevertToSaved) && (
                                <Button
                                    variant="default"
                                    h={44}
                                    onClick={handleUndoChanges}
                                    data-pokie-undo-changes="true"
                                    title={canUndoReplace ? "Restore the previous design" : "Discard unsaved changes and restore the saved design"}
                                >
                                    Undo
                                </Button>
                            )}
                            <Menu shadow="md" position="bottom-end" withinPortal>
                                <Menu.Target>
                                    <Button
                                        className="studio-save-more"
                                        variant="default"
                                        aria-label="More actions"
                                        title="More actions"
                                    >
                                        <span aria-hidden="true">…</span>
                                    </Button>
                                </Menu.Target>
                                <Menu.Dropdown>
                                    <Menu.Item leftSection={<IconSettings size={15} stroke={1.7} />} onClick={() => openDeveloperTools("files")}>
                                        Developer tools
                                    </Menu.Item>
                                    {savingBackToSource && <Menu.Divider />}
                                    {savingBackToSource && (
                                        <Menu.Item
                                            leftSection={<IconCopyPlus size={15} stroke={1.7} />}
                                            onClick={() => setSaveAsNewProjectOpen(true)}
                                            title="Create a separate managed project from this draft with a fresh Game id. The current project is not changed."
                                        >
                                            Save as new project
                                        </Menu.Item>
                                    )}
                                    {savingBackToSource && (
                                        <Menu.Item leftSection={<IconCopy size={15} stroke={1.7} />} onClick={() => openDeveloperTools("files")}>
                                            Save JSON copy
                                        </Menu.Item>
                                    )}
                                </Menu.Dropdown>
                            </Menu>
                        </QuickActions>
                        </div>
                        {managedSaveView.status === "loading" && !workspaceOpenPending && (
                            <Text id="blueprint-create-game-saving" role="status" c="dimmed" size="sm" mb="sm">
                            Studio is saving your game before opening its workspace.
                            </Text>
                        )}
                        {workspaceOpenPending && (
                            <Text id="blueprint-create-game-opening" role="status" c="dimmed" size="sm" mb="sm">
                            Your game was saved. Studio is opening its workspace.
                            </Text>
                        )}
                        {validationRevealed && !isFreshBlank && symbolsEmpty && (
                            <Alert id="blueprint-symbols-required" color="red" variant="light" mb="sm" title="Add at least one symbol" data-pokie-symbols-required="true">
                                <Group justify="space-between" align="center" wrap="wrap" gap="sm">
                                    <Text size="sm">The Symbols section is still empty. A game needs at least one symbol on its reels before it can be saved.</Text>
                                    <Button size="sm" variant="default" aria-label="Fix symbols" onClick={() => fixMissingValues("symbols")} data-pokie-fix-symbols="true">Fix</Button>
                                </Group>
                            </Alert>
                        )}
                        {validationRevealed && !isFreshBlank && paytableEmpty && (
                            <Alert id="blueprint-paytable-required" color="red" variant="light" mb="sm" title="Add at least one payout" data-pokie-paytable-required="true">
                                <Group justify="space-between" align="center" wrap="wrap" gap="sm">
                                    <Text size="sm">The paytable is still empty, so this game would pay zero. Add at least one payout row before saving.</Text>
                                    <Button size="sm" variant="default" aria-label="Fix paytable" onClick={() => fixMissingValues("paytable")} data-pokie-fix-paytable="true">Fix</Button>
                                </Group>
                            </Alert>
                        )}
                        {validationRevealed && lineModelWithoutPaylines && !isFreshBlank && (
                            <Alert id="blueprint-paylines-required" color="red" variant="light" mb="sm" title="Add at least one payline" data-pokie-paylines-required="true">
                                <Group justify="space-between" align="center" wrap="wrap" gap="sm">
                                    <Text size="sm">A line-model game needs at least one authored payline before it can be saved.</Text>
                                    <Button size="sm" variant="default" aria-label="Fix paylines" onClick={() => fixMissingValues("layout")} data-pokie-fix-paylines="true">Fix</Button>
                                </Group>
                            </Alert>
                        )}
                        {hasFieldIssues && (
                            <Alert color="red" variant="light" mb="sm" title="Fix the highlighted field values before saving" data-pokie-field-issues="true">
                                {fieldIssueEntries.slice(0, 3).map((entry) => (
                                    <Text key={entry.label} size="sm">
                                        {entry.section === undefined ? (
                                            <strong>{entry.label}:</strong>
                                        ) : (
                                            <Anchor component="button" type="button" onClick={() => {
                                                if (entry.section !== undefined) setActiveDesignSection(entry.section);
                                            }}>
                                                {entry.label}:
                                            </Anchor>
                                        )}{" "}
                                        {entry.message}
                                    </Text>
                                ))}
                            </Alert>
                        )}
                        {guidedSavePending && validationView.status === "ok" && (
                            <Text id="blueprint-create-game-queued" role="status" c="dimmed" size="sm" mb="sm">
                                Checking the latest edit before saving…
                            </Text>
                        )}
                        {sequenceDraftDirty && (
                            <Text id="blueprint-create-game-sequences" c="dimmed" size="sm" mb="sm">
                            Apply or cancel whole-sequence edits before saving.
                            </Text>
                        )}
                        {sourceDrift !== undefined && (
                            <div data-pokie-source-drift="true">
                                <RecoveryNotice
                                    title={sourceDrift.kind === "changed"
                                        ? "This saved game design changed on disk"
                                        : "The saved game design source is no longer readable"}
                                    message={sourceDrift.kind === "changed"
                                        ? "Reload the saved version before saving so changes made outside Studio are not overwritten."
                                        : sourceDrift.message}
                                    actionLabel={sourceDrift.kind === "changed" && blueprintPath !== undefined
                                        ? "Reload saved version"
                                        : "Open file tools"}
                                    onAction={() => {
                                        if (sourceDrift.kind === "changed" && blueprintPath !== undefined) {
                                            handleLoad(blueprintPath);
                                        } else {
                                            openDeveloperTools("files");
                                        }
                                    }}
                                />
                            </div>
                        )}
                        {workspaceOpenError && (
                            <RecoveryNotice
                                title="Your game was saved, but Studio couldn't open its workspace"
                                message="Return to Your projects and open the game again. Your saved work is safe."
                                actionLabel="Go to Your projects"
                                onAction={() => navigate("/home/projects")}
                            />
                        )}
                        {managedSaveView.status === "conflict" && managedSaveView.reason === "stale" && (
                            <div>
                                <RecoveryNotice
                                    title="This saved game design changed while you were editing"
                                    message={managedSaveView.message}
                                    actionLabel="Reload saved version"
                                    onAction={() => handleLoad(managedSaveView.path)}
                                    secondaryActionLabel="Compare"
                                    onSecondaryAction={() => setShowManagedConflictComparison((shown) => !shown)}
                                />
                                {managedSaveView.canSaveAs && (
                                    <Button variant="default" size="xs" mb="sm" onClick={() => openDeveloperTools("files")}>
                                    Save JSON copy
                                    </Button>
                                )}
                                {showManagedConflictComparison && (
                                    <Text component="pre" size="xs" mb="sm" style={{whiteSpace: "pre-wrap", overflowWrap: "anywhere"}}>
                                        {JSON.stringify(
                                            {
                                                currentHash: managedSaveView.currentHash,
                                                editedHash: managedSaveView.editedHash,
                                                currentBlueprint: managedSaveView.currentBlueprint,
                                                editedBlueprint: managedSaveView.editedBlueprint,
                                            },
                                            null,
                                            2,
                                        )}
                                    </Text>
                                )}
                            </div>
                        )}
                        {managedSaveView.status === "failed" && (suggestedGameId !== undefined || managedSaveView.existingProjectPath !== undefined) ? (
                            <div>
                                <RecoveryNotice
                                    title="Game id already in use"
                                    message={suggestedGameId !== undefined
                                        ? `A POKIE project with this Game id already exists. Use ${suggestedGameId} instead, or open the existing project if you need it.`
                                        : "A POKIE project with this Game id already exists. Open it, or change the Game id and create a new design."}
                                    actionLabel={suggestedGameId !== undefined ? `Use ${suggestedGameId}` : "Open existing project"}
                                    onAction={() => {
                                        setExistingProjectOpenError(undefined);
                                        if (suggestedGameId !== undefined) {
                                            applySuggestedGameId(suggestedGameId);
                                            return;
                                        }
                                        openProject(managedSaveView.existingProjectPath as string).catch((error: unknown) => {
                                            setExistingProjectOpenError(describeExistingProjectOpenError(error));
                                        });
                                    }}
                                    secondaryActionLabel={suggestedGameId !== undefined && managedSaveView.existingProjectPath !== undefined ? "Open existing project" : undefined}
                                    onSecondaryAction={suggestedGameId !== undefined && managedSaveView.existingProjectPath !== undefined
                                        ? () => {
                                            setExistingProjectOpenError(undefined);
                                            openProject(managedSaveView.existingProjectPath as string).catch((error: unknown) => {
                                                setExistingProjectOpenError(describeExistingProjectOpenError(error));
                                            });
                                        }
                                        : undefined}
                                />
                                {existingProjectOpenError !== undefined && (
                                    <Text size="sm" c="red" role="alert" mb="sm">
                                        {existingProjectOpenError}
                                    </Text>
                                )}
                            </div>
                        ) : (managedSaveView.status === "failed" || managedSaveView.status === "error") && (
                            <ErrorState message={describeManagedSaveFailure(managedSaveView.message)} />
                        )}
                    </div>
                    )}

                    {!showStartingPoint && !embedded && (
                        <div className="studio-action-bar-footer" data-pokie-design-return>
                            <Anchor
                                component="button"
                                type="button"
                                aria-label={returnTo === undefined ? "Back to the starting choices" : (returnLabel ?? "Back").replace(/^Back to /, "Return to ")}
                                onClick={returnTo === undefined ? returnToStartChoices : () => navigate(returnTo)}
                            >
                                {returnTo === undefined ? "← Back to starts" : `← ${returnLabel ?? "Back"}`}
                            </Anchor>
                            {returnTo !== undefined && (
                                <Anchor component="button" type="button" c="dimmed" onClick={returnToStartChoices}>
                                    Start over from choices
                                </Anchor>
                            )}
                        </div>
                    )}

                    {freeGamesBalanceOffer && (
                        <Alert
                            color="orange"
                            variant="light"
                            title="Free games changed the RTP scope"
                            mb="md"
                            data-pokie-free-games-balance-offer="true"
                        >
                            <Text size="sm">
                                A paid round now includes the free games it triggers, so the paytable alone is no
                                longer the player-facing RTP. Scale the whole paid round to your target before
                                treating the design as balanced.
                            </Text>
                            <Group gap="xs" mt="xs">
                                <Button
                                    size="sm"
                                    loading={shapeBalanceNotice.status === "loading"}
                                    onClick={() => {
                                        handleBalancePaytable(0.96, "whole").finally(() => setFreeGamesBalanceOffer(false)).catch(() => undefined);
                                    }}
                                >
                                    Scale whole paid round to 96%
                                </Button>
                                <Button size="sm" variant="subtle" onClick={() => setFreeGamesBalanceOffer(false)}>
                                    Dismiss
                                </Button>
                            </Group>
                        </Alert>
                    )}
                    {blueprintPath === undefined && shapeBalanceNotice.status === "ok" && (
                        <Alert className="studio-success-alert" color="teal" variant="light" title="Paytable scaled to 96%" mb="md" data-pokie-balanced-shape-result="true">
                            <Text size="sm">
                                Exact RTP after paytable scaling: <strong>{(shapeBalanceNotice.rtp * 100).toFixed(4)}%</strong>.
                                The paytable was scaled uniformly from the current values. Review the reels, volatility and
                                max win before building the final package.
                            </Text>
                            <Text size="xs" mt={4}>
                                <Anchor component="button" type="button" onClick={() => setShapeBalanceNotice({status: "idle"})}>Dismiss</Anchor>
                            </Text>
                        </Alert>
                    )}
                    {blueprintPath === undefined && shapeBalanceNotice.status === "error" && (
                        <Alert color="yellow" variant="light" title="Could not balance this shape" mb="md" data-pokie-balanced-shape-error="true">
                            {shapeBalanceNotice.message}
                        </Alert>
                    )}
                </>
            )}

            {guided && recoveredDestination !== undefined && (
                <Text size="sm" mb="sm" style={{overflowWrap: "anywhere"}}>
                    Recovered the draft for the previous build output destination: {recoveredDestination}.
                    Save this design and open its workspace to build or export again in Build/Export.
                    No build output was published by this recovery.
                </Text>
            )}

            {guided && importedFromParSheetPath && (
                <Group gap="xs" mb="xs">
                    <Badge color="grape">Imported from PAR</Badge>
                    <Text size="sm" c="dimmed" style={{overflowWrap: "anywhere"}}>
                        Source: {importedFromParSheetPath}
                    </Text>
                </Group>
            )}

            {!guided && fileToolsPanel}

            <NewBlueprintDialog
                opened={newDialogOpened}
                initialStep={newDialogInitialStep}
                onClose={closeNewDialog}
                isDirty={isDirty}
                blueprintPath={blueprintPath}
                saveView={saveView}
                onSave={handleSave}
                onOverwrite={handleOverwrite}
                loadView={loadView}
                onLoad={handleLoad}
                onChooseRecommended={handleChooseRecommended}
                onChooseBlank={handleChooseBlank}
                onUseRandomBlueprint={handleUseRandomBlueprint}
            />

            {!guided && (
                <Collapse expanded>
                    <SegmentedControl
                        value={mode}
                        onChange={(value) => {
                            const nextMode = value as BlueprintMode;
                            // Same "confirm before discarding an unapplied edit" gate
                            // ReelStripGenerationEditor's own selectReel() uses for a dirty reel draft --
                            // switching away from JSON mode while jsonDraftDirty would otherwise unmount
                            // BlueprintJsonPanel (and its never-applied draft) with zero warning.
                            if (mode === "json" && jsonDraftDirty && nextMode !== mode) {
                                confirm("Switch away from JSON mode? The unapplied JSON edit will be discarded.", () => {
                                    reportJsonDraftDirty(false);
                                    setMode(nextMode);
                                });
                                return;
                            }
                            if (sequenceDraftDirty && nextMode !== mode) {
                                confirm("Switch editor mode? Unapplied whole-sequence edits are saved until Apply or Cancel.", () => setMode(nextMode));
                                return;
                            }
                            setMode(nextMode);
                        }}
                        data={[
                            {label: "Form", value: "form"},
                            {label: "JSON", value: "json"},
                        ]}
                        mb="md"
                        aria-label="Game design editor mode"
                    />
                    {parSheetPanel}
                </Collapse>
            )}

            {!showStartingPoint && ((!guided && mode === "json") ? jsonPanel : formModeContent)}

            {!guided && validationPanel}
            {!guided && buildPanel}
            {guided && (
                <Drawer
                    opened={developerToolsOpened}
                    onClose={closeDeveloperTools}
                    title="Developer tools"
                    position="right"
                    size="xl"
                    padding="md"
                >
                    <Tabs value={developerTab} onChange={(value) => setDeveloperTab(value as DeveloperTab)} keepMounted keepMountedMode="display-none">
                        <Tabs.List>
                            <Tabs.Tab value="files">Files</Tabs.Tab>
                            <Tabs.Tab value="json">JSON</Tabs.Tab>
                            <Tabs.Tab value="par">PAR</Tabs.Tab>
                            <Tabs.Tab value="build">Build</Tabs.Tab>
                        </Tabs.List>
                        <Tabs.Panel value="files" pt="md">{fileToolsPanel}</Tabs.Panel>
                        <Tabs.Panel value="json" pt="md">{jsonPanel}</Tabs.Panel>
                        <Tabs.Panel value="par" pt="md">{parSheetPanel}</Tabs.Panel>
                        <Tabs.Panel value="build" pt="md">{buildPanel}</Tabs.Panel>
                    </Tabs>
                </Drawer>
            )}
            <SaveAsNewProjectModal
                opened={saveAsNewProjectOpen}
                onClose={() => setSaveAsNewProjectOpen(false)}
                blueprint={editor.state.blueprint}
                onCreated={(registeredProject) => onManagedProjectSaved?.(registeredProject)}
                onOpenProject={openProject}
                onOpen={() => setSaveAsNewProjectOpen(false)}
            />
        </div>
        </BlueprintFieldIssuesProvider>
    );
}
