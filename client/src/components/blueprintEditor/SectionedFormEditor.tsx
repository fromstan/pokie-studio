import {MechanicsWorkspace} from "./mechanics/MechanicsWorkspace";
import {BetModesEditor} from "./BetModesEditor";
import {Alert, Anchor, Button, Group, List, Stack, Tabs, Text} from "@mantine/core";
import {notifications} from "@mantine/notifications";
import {useMediaQuery} from "@mantine/hooks";
import {IconCards, IconChecklist, IconCoins, IconCurrencyDollar, IconInfoCircle, IconLayoutGrid, IconPlayerPlay, IconRecycle, IconSettings} from "@tabler/icons-react";
import {useCallback, useEffect, useMemo, useRef, useState, type ReactNode} from "react";
import type {ValidationIssue} from "../../api/types";
import {
    BLUEPRINT_SECTIONS,
    classifyIssuesBySection,
    crossFieldOnly,
    describeSectionStatus,
    describeSectionStatusText,
    fieldIssueCountsBySection,
    mergeValidationIssues,
    sectionForFieldIssueKey,
    withFieldErrors,
    withSectionIssues,
    type BlueprintSectionId,
    type SectionStatus,
} from "../../domain/interpret/BlueprintSections";
import type {BlueprintValidationView} from "../../domain/interpret/BlueprintEditor";
import {hasEmptyPaytable} from "../../domain/interpret/BlueprintValidationPolicy";
import {describeReelIssue} from "../../domain/reelIssueMessages";
import {randomGameBasics} from "../../domain/gameRandomizer";
import {
    FIXABLE_BLUEPRINT_SECTIONS,
    FIXABLE_SECTION_LABELS,
    fixAllMissingBlueprintValues,
    fixBlueprintMissingSection,
    isAutoFixableIssueCode,
    needsMissingFixForSection,
    type FixableBlueprintSection,
} from "../../domain/fixMissingBlueprint";
import type {BlueprintMutate, ReelGenerationModeDraftsRef, ReelStripGenerationDraftsRef} from "../../hooks/useBlueprintEditor";
import {PickForMeButton} from "../common/PickForMeButton";
import {IssueList} from "../common/IssueList";
import {StatusBadge} from "../common/StatusBadge";
import {BetsList} from "./BetsList";
import {LayoutWorkspace} from "./LayoutWorkspace";
import {MetadataFieldset} from "./MetadataFieldset";
import {PaytableEditor} from "./PaytableEditor";
import {ReelGenerationModeSelector} from "./ReelGenerationModeSelector";
import {SymbolsTable} from "./SymbolsTable";

function emptySymbols(blueprint: Record<string, unknown>): boolean {
    return !Array.isArray(blueprint.symbols) || blueprint.symbols.length === 0;
}

function isCompletedValidation(view: BlueprintValidationView): boolean {
    return view.status === "invalid" || view.status === "ok" || view.status === "error" || view.status === "inconclusive";
}

function ReelIssuesNotice({errors, warnings}: {errors: ValidationIssue[]; warnings: ValidationIssue[]}) {
    const total = errors.length + warnings.length;
    if (total === 0) return null;
    const all = [...errors, ...warnings];
    const primary = all[0];
    if (primary === undefined) return null;
    const hasErrors = errors.length > 0;
    const title = hasErrors
        ? `Reels has ${errors.length} error${errors.length === 1 ? "" : "s"} to fix`
        : `Reels has ${warnings.length} warning${warnings.length === 1 ? "" : "s"}`;
    return (
        <Alert color={hasErrors ? "red" : "yellow"} variant="light" mb="sm" title={title} data-pokie-reels-issues="true">
            <Text size="sm">{describeReelIssue(primary.message)}</Text>
            {total > 1 && (
                <details className="studio-reels-issue-details">
                    <summary>Show all {total} issues</summary>
                    <List size="sm" spacing={2} mt="xs">
                        {all.map((issue, index) => (
                            <List.Item key={`${issue.code}-${index}`} c={issue.severity === "warning" ? "dimmed" : undefined}>
                                {describeReelIssue(issue.message)}
                            </List.Item>
                        ))}
                    </List>
                </details>
            )}
        </Alert>
    );
}

const FRIENDLY_REVIEW_MESSAGES: Record<string, string> = {
    "blueprint-info-missing": "Enter the game name, id and version.",
    "blueprint-info-invalid-name": "Enter a game name.",
    "blueprint-info-invalid-id": "Enter a game id.",
    "blueprint-info-invalid-version": "Enter a version.",
    "blueprint-symbols-invalid": "Add at least one symbol.",
    "blueprint-paylines-invalid": "Add at least one payline.",
    "blueprint-paytable-missing": "Add a paytable.",
    "blueprint-paytable-empty": "Add at least one payout.",
    "blueprint-availablebets-invalid": "Add at least one valid bet.",
};

export function friendlyReviewMessage(code: string, message: string): string {
    return FRIENDLY_REVIEW_MESSAGES[code] ?? message;
}

type ReviewProblem = {key: string; code: string; message: string};
type ReviewGroup = {id: BlueprintSectionId | "other"; label: string; errors: ReviewProblem[]; warnings: ReviewProblem[]};

function reviewProblemGroups(
    errors: ReturnType<typeof classifyIssuesBySection>,
    warnings: ReturnType<typeof classifyIssuesBySection>,
    fieldIssues: Record<string, string>,
    requiredPaylineMessage?: string,
): ReviewGroup[] {
    const groups = new Map<string, ReviewGroup>();
    const group = (id: BlueprintSectionId | "other", label: string): ReviewGroup => {
        const existing = groups.get(id);
        if (existing !== undefined) return existing;
        const created: ReviewGroup = {id, label, errors: [], warnings: []};
        groups.set(id, created);
        return created;
    };
    for (const section of BLUEPRINT_SECTIONS) {
        if (section.id === "review" || section.id === "preview") continue;
        const sectionGroup = group(section.id, section.label);
        for (const issue of errors.bySection[section.id]) {
            sectionGroup.errors.push({key: `${issue.code}-${issue.path ?? ""}-${issue.message}`, code: issue.code, message: friendlyReviewMessage(issue.code, issue.message)});
        }
        for (const issue of warnings.bySection[section.id]) {
            sectionGroup.warnings.push({key: `${issue.code}-${issue.path ?? ""}-${issue.message}`, code: issue.code, message: friendlyReviewMessage(issue.code, issue.message)});
        }
    }
    const other = group("other", "Other");
    for (const issue of [...errors.unclassified, ...warnings.unclassified]) {
        const target = issue.severity === "error" ? other.errors : other.warnings;
        target.push({key: `${issue.code}-${issue.path ?? ""}-${issue.message}`, code: issue.code, message: friendlyReviewMessage(issue.code, issue.message)});
    }
    for (const [key, message] of Object.entries(fieldIssues)) {
        const section = BLUEPRINT_SECTIONS.find((candidate) => candidate.id === sectionForFieldIssueKey(key));
        const target = section === undefined ? other : group(section.id, section.label);
        target.errors.push({key: `field-${key}`, code: `field-${key}`, message});
    }
    if (requiredPaylineMessage !== undefined) {
        group("layout", "Layout").errors.push({key: "layout-required-payline", code: "blueprint-paylines-required", message: requiredPaylineMessage});
    }
    return [...groups.values()].filter((candidate) => candidate.errors.length > 0 || candidate.warnings.length > 0);
}

const SECTION_ICONS: Record<BlueprintSectionId, ReactNode> = {
    basics: <IconInfoCircle size={16} stroke={1.7} aria-hidden="true" />,
    layout: <IconLayoutGrid size={16} stroke={1.7} aria-hidden="true" />,
    symbols: <IconCards size={16} stroke={1.7} aria-hidden="true" />,
    reels: <IconRecycle size={16} stroke={1.7} aria-hidden="true" />,
    paytable: <IconCoins size={16} stroke={1.7} aria-hidden="true" />,
    bets: <IconCurrencyDollar size={16} stroke={1.7} aria-hidden="true" />,
    mechanics: <IconSettings size={16} stroke={1.7} aria-hidden="true" />,
    review: <IconChecklist size={16} stroke={1.7} aria-hidden="true" />,
    preview: <IconPlayerPlay size={16} stroke={1.7} aria-hidden="true" />,
};

// The guided Design Game editor's field groups, reorganized into seven editable sections plus a
// read-only Summary step instead of one long flat scroll -- same field components as the raw/non-guided
// editor (SymbolsTable, BetsList, etc.),
// just regrouped and each now showing its own filtered slice of the *same* validateBlueprint result
// (see BlueprintSections.ts's own doc comment on why this is a display categorization, not a new
// validation layer). BlueprintValidationPanel/BlueprintBuildPanel stay outside this component entirely
// (rendered by BlueprintEditorPage itself, below) -- they remain the single, unfiltered "общий summary
// проблем" and the one Build action, for both guided and raw editors alike.
//
// Deliberately does *not* move focus into the newly active panel on section change (unlike HomePage's
// own top-level tabs) -- Mantine's Tabs already keeps focus on the clicked/arrow-navigated tab itself,
// which is the correct, standard behavior for a roving-tabindex tablist; forcing focus into the panel
// on every change (as a naive copy of HomePage's pattern once did here) fights that and breaks
// multi-hop arrow-key navigation between tabs (confirmed: it moves focus to the panel after the first
// arrow press, so a second arrow press no longer lands on any tab at all). The one exception is the
// auto-jump-to-first-error effect below, which focuses a *tab button* (not a panel) exactly once per new
// invalid result -- that's the standard ARIA tabs target and doesn't interfere with roving-tabindex.
export function SectionedFormEditor({
    blueprint,
    mutate,
    drafts,
    modeDrafts,
    revision,
    validationView,
    fieldIssues,
    gameIdConflict,
    onGameIdChanged,
    onSequenceDirtyChange,
    initialSection,
    onSectionChange,
    onFreeGamesAdded,
    reviewContent,
    previewContent,
    layoutErrorMessage,
    validationRevealed,
    localIssues = [],
    focusRequest,
    visibleSections,
    onlySection,
}: {
    blueprint: Record<string, unknown>;
    mutate: BlueprintMutate;
    drafts: ReelStripGenerationDraftsRef;
    modeDrafts: ReelGenerationModeDraftsRef;
    revision: number;
    validationView: BlueprintValidationView;
    /** Visible numeric drafts that cannot be saved yet, keyed by their field issue id. */
    fieldIssues?: Record<string, string>;
    gameIdConflict?: {suggestedGameId?: string; onUseSuggested?: () => void};
    onGameIdChanged?: () => void;
    onSequenceDirtyChange?: (dirty: boolean) => void;
    /** Survives the form remount that a wholesale restore (Undo/Redo) performs. */
    initialSection?: BlueprintSectionId;
    onSectionChange?: (section: BlueprintSectionId) => void;
    /** Lets the guided editor recommend a whole-round RTP scale as soon as free games are added. */
    onFreeGamesAdded?: () => void;
    /** The read-only model and exact-math checks, shown as the final Summary step. */
    reviewContent?: ReactNode;
    /** Design Game's playable draft Preview step. */
    previewContent?: ReactNode;
    /** A page-level Layout requirement that is not a server validation issue, e.g. required paylines. */
    layoutErrorMessage?: string;
    /** Server validation is quiet until the first Save click. Local field issues remain visible. */
    validationRevealed: boolean;
    /**
     * Immediate prompts for required-but-empty fields, computed from the current draft. They fill the
     * gap between the Save click and the asynchronous validation response and reuse the server's own
     * issue text, so a settled response replaces them without duplicating the message.
     */
    localIssues?: ValidationIssue[];
    /**
     * Incremented by an explicit Create/Save click. Only that request is allowed to move focus to the
     * first problem; background validation after an ordinary edit must never pull the author out of
     * the field or section they are working in.
     */
    focusRequest?: number;
    /** Restrict the editable rail when Overview and Preview live in the project shell. */
    visibleSections?: readonly BlueprintSectionId[];
    /** Render exactly one section without its own tab rail (project-shell Overview/Preview). */
    onlySection?: BlueprintSectionId;
}) {
    const availableSections = useMemo(() => {
        const allowed = visibleSections === undefined
            ? BLUEPRINT_SECTIONS
            : BLUEPRINT_SECTIONS.filter((section) => visibleSections.includes(section.id));
        return onlySection === undefined
            ? allowed
            : allowed.filter((section) => section.id === onlySection);
    }, [onlySection, visibleSections]);
    const [activeSection, setActiveSection] = useState<BlueprintSectionId>(onlySection ?? initialSection ?? "basics");
    // The wide workspace gets a vertical step rail; compact widths keep the horizontal tab strip.
    const usesVerticalSteps = useMediaQuery("(min-width: 90em)");
    const fieldErrorCounts = useMemo(() => fieldIssueCountsBySection(fieldIssues ?? {}), [fieldIssues]);
    // Mantine's keepMounted mode preserves local field state, but mounting every heavy editor panel on
    // first paint makes even the basic screen pay for Reels, Paytable, and the remaining hidden forms.
    // Mount each section on first visit and keep it from then on: startup stays small without losing an
    // in-progress local input when the user switches away and back.
    const [visitedSections, setVisitedSections] = useState<ReadonlySet<BlueprintSectionId>>(
        () => new Set([onlySection ?? initialSection ?? "basics"]),
    );
    // Show a section without reporting it upward. Prop-driven sync and the "this section is not in
    // the visible rail" fallback are corrections of our own state, not user navigation; reporting
    // them would overwrite a section the page itself just asked for.
    const showSection = useCallback((section: BlueprintSectionId): void => {
        setActiveSection(section);
        setVisitedSections((visited) => visited.has(section) ? visited : new Set([...visited, section]));
    }, []);
    const activateSection = useCallback((section: BlueprintSectionId): void => {
        showSection(section);
        onSectionChange?.(section);
    }, [onSectionChange, showSection]);

    // The page-level save-error banner can name a section and open it directly. Only react to an
    // external change of this prop: a normal tab click already updates the local state and lifts the
    // same value, so treating every prop render as a command would fight the tab's own selection.
    const lastExternalSection = useRef(initialSection);
    useEffect(() => {
        if (onlySection !== undefined) {
            showSection(onlySection);
            return;
        }
        if (initialSection !== undefined && initialSection !== lastExternalSection.current) {
            lastExternalSection.current = initialSection;
            showSection(initialSection);
        }
    }, [initialSection, onlySection, showSection]);

    // Moving between project-shell Overview, Design and Preview can leave the previous section out of
    // the visible set. Fall back to the section the page asked for when it is available (an Overview
    // card's Edit does exactly that), otherwise to the first section instead of an empty tab.
    useEffect(() => {
        if (onlySection !== undefined) return;
        if (!availableSections.some((section) => section.id === activeSection)) {
            const preferred = initialSection !== undefined && availableSections.some((section) => section.id === initialSection)
                ? initialSection
                : availableSections[0]?.id;
            if (preferred !== undefined) showSection(preferred);
        }
    }, [activeSection, availableSections, initialSection, onlySection, showSection]);

    // A Game-id collision is a field-level problem in Game basics, not a page-level dead end. Bring that
    // section into view as soon as the server offers a replacement id, so the author can fix it here.
    useEffect(() => {
        if (gameIdConflict !== undefined) activateSection("basics");
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [gameIdConflict?.suggestedGameId]);

    const basicsTabRef = useRef<HTMLButtonElement>(null);
    const layoutTabRef = useRef<HTMLButtonElement>(null);
    const symbolsTabRef = useRef<HTMLButtonElement>(null);
    const reelsTabRef = useRef<HTMLButtonElement>(null);
    const paytableTabRef = useRef<HTMLButtonElement>(null);
    const betsTabRef = useRef<HTMLButtonElement>(null);
    const mechanicsTabRef = useRef<HTMLButtonElement>(null);
    const reviewTabRef = useRef<HTMLButtonElement>(null);
    const previewTabRef = useRef<HTMLButtonElement>(null);
    const tabRefs = useMemo<Record<BlueprintSectionId, typeof basicsTabRef>>(() => ({
        basics: basicsTabRef,
        layout: layoutTabRef,
        symbols: symbolsTabRef,
        reels: reelsTabRef,
        paytable: paytableTabRef,
        bets: betsTabRef,
        mechanics: mechanicsTabRef,
        review: reviewTabRef,
        preview: previewTabRef,
    }), []);

    // Only the local prompts that the canonical result does not already contain. Keeping this set
    // separate means the tab counts stay truthful once the server response lands: the prompt is
    // replaced by the server's own issue instead of being counted twice.
    const localOnlyIssues = useMemo(() => {
        if (!validationRevealed) return [];
        const existing = validationView.status === "invalid"
            ? [...validationView.errors, ...validationView.warnings]
            : validationView.status === "ok"
                ? validationView.warnings
                : [];
        return mergeValidationIssues(existing, localIssues).slice(existing.length);
    }, [localIssues, validationRevealed, validationView]);

    // The required-payline prompt is a page-level rule, not a server issue. Count it in Summary too,
    // unless the server already reported a Layout error in the same result.
    const serverReportedLayoutError = validationRevealed
        && validationView.status === "invalid"
        && classifyIssuesBySection(validationView.errors).bySection.layout.some((issue) => issue.severity === "error");
    const requiredPaylineIssue: ValidationIssue | undefined =
        layoutErrorMessage !== undefined && !serverReportedLayoutError
            ? {code: "blueprint-paylines-required", severity: "error", message: layoutErrorMessage}
            : undefined;

    // The tab rail is the one place that shows every section at once, so it is the best immediate
    // signal that the whole required set is incomplete -- not only the section Save happens to focus.
    const statusById = useMemo(() => {
        const localBySection = classifyIssuesBySection(localOnlyIssues).bySection;
        const reviewLocalIssues = requiredPaylineIssue === undefined ? localOnlyIssues : [...localOnlyIssues, requiredPaylineIssue];
        return Object.fromEntries(BLUEPRINT_SECTIONS.map((section) => {
            const base: SectionStatus = !validationRevealed
                ? {tone: "neutral", errorCount: 0, warningCount: 0}
                : section.id === "layout" && layoutErrorMessage !== undefined
                    ? {tone: "error", errorCount: 1, warningCount: 0}
                    : describeSectionStatus(section.id, validationView);
            const localForSection = section.id === "review" || section.id === "preview" ? reviewLocalIssues : localBySection[section.id];
            return [section.id, withSectionIssues(base, localForSection)];
        })) as Record<BlueprintSectionId, SectionStatus>;
    }, [layoutErrorMessage, localOnlyIssues, requiredPaylineIssue, validationRevealed, validationView]);

    // A completed validation result only knows about field-owning sections. Layout's synthetic
    // required-payline prompt and Summary's whole-design mirror must not win this search, or a routine
    // revalidation after an edit would pull focus into a summary tab.
    const firstCompletedErrorSectionId = useMemo(
        () => BLUEPRINT_SECTIONS.find((section) =>
            section.id !== "layout" && section.id !== "review" && section.id !== "preview" && statusById[section.id].tone === "error")?.id,
        [statusById],
    );

    // An empty Symbols section is the root gap on a fresh game, even though the Layout tab also has
    // its own required-payline error. Prefer a real field/server error over the synthetic Layout
    // reminder, then fall back to Layout when that is the only thing left to fix.
    const firstErrorSectionId = useMemo(() => {
        if (firstCompletedErrorSectionId !== undefined) return firstCompletedErrorSectionId;
        if (statusById.layout.tone === "error") return "layout";
        // Summary mirrors the whole design, so it is only the fallback when no field-owning section
        // reported the issue (for example an unclassified structural error).
        return BLUEPRINT_SECTIONS.find((section) => statusById[section.id].tone === "error")?.id;
    }, [firstCompletedErrorSectionId, statusById]);

    const previousFocusRequestRef = useRef(focusRequest);
    const focusArmedRef = useRef(false);
    // Arm exactly one focus transfer for each explicit Create/Save click. If the click happened before
    // the server result is available, the arming survives until that result can name a real section.
    useEffect(() => {
        if (focusRequest === undefined || focusRequest === previousFocusRequestRef.current) return;
        previousFocusRequestRef.current = focusRequest;
        focusArmedRef.current = true;
    }, [focusRequest]);
    useEffect(() => {
        if (!focusArmedRef.current) return;
        if (firstErrorSectionId !== undefined) {
            focusArmedRef.current = false;
            activateSection(firstErrorSectionId);
            // Move focus without dragging the page down. On a fresh Blank design the first error is
            // expected, and scrolling straight past the title/readiness summary reads like a crash.
            tabRefs[firstErrorSectionId].current?.focus({preventScroll: true});
            return;
        }
        if (isCompletedValidation(validationView)) focusArmedRef.current = false;
    }, [activateSection, firstErrorSectionId, tabRefs, validationView]);

    const applyMissingFix = (target: FixableBlueprintSection | "all"): void => {
        let fixed: FixableBlueprintSection[] = [];
        mutate((draft) => {
            if (target === "all") {
                fixed = fixAllMissingBlueprintValues(draft);
            } else if (fixBlueprintMissingSection(draft, target)) {
                fixed = [target];
            }
        });
        if (fixed.length > 0) {
            if (fixed.includes("basics")) onGameIdChanged?.();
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

    const randomizeBasics = (): void => {
        const currentInfo = typeof blueprint.info === "object" && blueprint.info !== null && !Array.isArray(blueprint.info)
            ? blueprint.info as Record<string, unknown>
            : {};
        const currentName = typeof currentInfo.name === "string" ? currentInfo.name : undefined;
        const random = randomGameBasics(currentName);
        mutate((draft) => {
            const info = typeof draft.info === "object" && draft.info !== null && !Array.isArray(draft.info)
                ? {...(draft.info as Record<string, unknown>)}
                : {};
            info.name = random.name;
            info.id = random.id;
            draft.info = info;
        });
        onGameIdChanged?.();
    };

    const errors = mergeValidationIssues(
        validationRevealed && validationView.status === "invalid" ? validationView.errors : [],
        localOnlyIssues.filter((issue) => issue.severity === "error"),
    );
    const warnings = mergeValidationIssues(
        validationRevealed && (validationView.status === "invalid" || validationView.status === "ok") ? validationView.warnings : [],
        localOnlyIssues.filter((issue) => issue.severity === "warning"),
    );
    const classifiedErrors = classifyIssuesBySection(errors);
    const classifiedWarnings = classifyIssuesBySection(warnings);
    const unclassified = [...classifiedErrors.unclassified, ...classifiedWarnings.unclassified];
    const reviewGroups = reviewProblemGroups(classifiedErrors, classifiedWarnings, fieldIssues ?? {}, requiredPaylineIssue?.message);
    const reviewErrorCount = reviewGroups.reduce((count, group) => count + group.errors.length, 0);
    const reviewWarningCount = reviewGroups.reduce((count, group) => count + group.warnings.length, 0);
    const fixableReviewGroups = new Set(
        reviewGroups
            .filter((group) => {
                if (group.id === "other") return false;
                if (!FIXABLE_BLUEPRINT_SECTIONS.includes(group.id as FixableBlueprintSection)) return false;
                const section = group.id as FixableBlueprintSection;
                if (![...group.errors, ...group.warnings].some((problem) => isAutoFixableIssueCode(problem.code))) return false;
                return needsMissingFixForSection(blueprint, section);
            })
            .map((group) => group.id),
    );

    return (
        <div>
            {/* Safety net -- an issue whose code doesn't map to any section (e.g. "blueprint-not-object")
                must never be silently dropped just because it doesn't belong under a specific tab. */}
            <IssueList title="Errors" issues={unclassified.filter((issue) => issue.severity === "error")} />
            <IssueList title="Warnings" issues={unclassified.filter((issue) => issue.severity !== "error")} />

            <Tabs
                className={`studio-design-tabs${onlySection === undefined ? "" : " studio-design-tabs--single"}`}
                value={activeSection}
                orientation={usesVerticalSteps ? "vertical" : "horizontal"}
                onChange={(value) => activateSection(value as BlueprintSectionId)}
                keepMounted
                keepMountedMode="display-none"
            >
                {onlySection === undefined && (
                <Tabs.List className="studio-design-section-tabs" aria-label="Game design sections">
                    {availableSections.map((section) => {
                        const fieldErrorCount = section.id === "review" || section.id === "preview"
                            ? Object.keys(fieldIssues ?? {}).length
                            : fieldErrorCounts[section.id] ?? 0;
                        const status = withFieldErrors(statusById[section.id], fieldErrorCount);
                        const statusText = describeSectionStatusText(status);
                        return (
                            <Tabs.Tab
                                key={section.id}
                                value={section.id}
                                ref={tabRefs[section.id]}
                                leftSection={SECTION_ICONS[section.id]}
                                aria-label={`${section.label}${statusText.length > 0 ? ` ${statusText}` : ""}`}
                                rightSection={<StatusBadge status={status} />}
                            >
                                {section.label}
                            </Tabs.Tab>
                        );
                    })}
                </Tabs.List>
                )}

                <Tabs.Panel value="basics">
                    {visitedSections.has("basics") && <>
                        <Group mb="xs" gap="xs" wrap="wrap" data-pokie-basics-toolbar="true">
                            <PickForMeButton
                                onClick={randomizeBasics}
                                data-pokie-basics-random="true"
                                title="Fill the game name and id with a new demo pair."
                            />
                            <Text size="xs" c="dimmed">New name and id; version stays.</Text>
                        </Group>
                        <IssueList title="Errors" issues={crossFieldOnly(classifiedErrors.bySection.basics)} />
                        <IssueList title="Warnings" issues={crossFieldOnly(classifiedWarnings.bySection.basics)} />
                        <MetadataFieldset
                            blueprint={blueprint}
                            mutate={mutate}
                            legend="Game basics"
                            issues={[...classifiedErrors.bySection.basics, ...classifiedWarnings.bySection.basics]}
                            gameIdConflict={gameIdConflict}
                            onGameIdChanged={onGameIdChanged}
                        />
                    </>}
                </Tabs.Panel>

                <Tabs.Panel value="layout">
                    {visitedSections.has("layout") && <>
                        <IssueList title="Errors" issues={crossFieldOnly(classifiedErrors.bySection.layout)} />
                        <IssueList title="Warnings" issues={crossFieldOnly(classifiedWarnings.bySection.layout)} />
                        <LayoutWorkspace
                            blueprint={blueprint}
                            mutate={mutate}
                            issues={[...classifiedErrors.bySection.layout, ...classifiedWarnings.bySection.layout]}
                            validationRevealed={validationRevealed}
                        />
                    </>}
                </Tabs.Panel>

                <Tabs.Panel value="symbols">
                    {visitedSections.has("symbols") && <>
                        {validationRevealed && emptySymbols(blueprint) && (
                            <Alert id="blueprint-symbols-empty" color="red" variant="light" mb="sm" title="Add at least one symbol" data-pokie-symbols-empty="true">
                                <Group justify="space-between" align="center" wrap="wrap" gap="sm">
                                    <Text size="sm">A game needs at least one symbol on its reels before it can be saved. Add the first symbol id below.</Text>
                                    <Button size="sm" variant="default" aria-label="Fix symbols" onClick={() => applyMissingFix("symbols")} data-pokie-fix-symbols="true">Fix</Button>
                                </Group>
                            </Alert>
                        )}
                        <IssueList
                            title="Errors"
                            issues={crossFieldOnly(classifiedErrors.bySection.symbols)
                                .filter((issue) => !(emptySymbols(blueprint) && issue.code === "blueprint-symbols-invalid"))}
                        />
                        <IssueList title="Warnings" issues={crossFieldOnly(classifiedWarnings.bySection.symbols)} />
                        <SymbolsTable blueprint={blueprint} mutate={mutate} />
                    </>}
                </Tabs.Panel>

                <Tabs.Panel value="reels">
                    {visitedSections.has("reels") && <>
                        <ReelIssuesNotice
                            errors={crossFieldOnly(classifiedErrors.bySection.reels)}
                            warnings={crossFieldOnly(classifiedWarnings.bySection.reels)}
                        />
                        <ReelGenerationModeSelector blueprint={blueprint} mutate={mutate} drafts={drafts} modeDrafts={modeDrafts} revision={revision} onDirtyChange={onSequenceDirtyChange} />
                    </>}
                </Tabs.Panel>

                <Tabs.Panel value="paytable">
                    {visitedSections.has("paytable") && <>
                        {validationRevealed && hasEmptyPaytable(blueprint) && (
                            <Alert
                                color="red"
                                variant="light"
                                mb="sm"
                                title="Add at least one payout"
                                data-pokie-paytable-empty="true"
                                data-pokie-paytable-required="true"
                            >
                                <Group justify="space-between" align="center" wrap="wrap" gap="sm">
                                    <Text size="sm">A paytable with no rows pays zero for every symbol. Add a payout row before saving.</Text>
                                    <Button size="sm" variant="default" aria-label="Fix paytable" onClick={() => applyMissingFix("paytable")} data-pokie-fix-paytable="true">Fix</Button>
                                </Group>
                            </Alert>
                        )}
                        <IssueList
                            title="Errors"
                            issues={crossFieldOnly(classifiedErrors.bySection.paytable)
                                .filter((issue) => !(hasEmptyPaytable(blueprint) && issue.code === "blueprint-paytable-empty"))}
                        />
                        <IssueList
                            title="Warnings"
                            issues={crossFieldOnly(classifiedWarnings.bySection.paytable)
                                .filter((issue) => !(hasEmptyPaytable(blueprint) && issue.code === "blueprint-paytable-empty"))}
                        />
                        <PaytableEditor blueprint={blueprint} mutate={mutate} />
                    </>}
                </Tabs.Panel>

                <Tabs.Panel value="bets">
                    {visitedSections.has("bets") && <>
                        <IssueList title="Errors" issues={crossFieldOnly(classifiedErrors.bySection.bets)} />
                        <IssueList title="Warnings" issues={crossFieldOnly(classifiedWarnings.bySection.bets)} />
                        <BetsList blueprint={blueprint} mutate={mutate} />
                        <BetModesEditor blueprint={blueprint} mutate={mutate} />
                    </>}
                </Tabs.Panel>

                <Tabs.Panel value="mechanics">
                    {visitedSections.has("mechanics") && <>
                        <IssueList title="Errors" issues={crossFieldOnly(classifiedErrors.bySection.mechanics)} />
                        <IssueList title="Warnings" issues={crossFieldOnly(classifiedWarnings.bySection.mechanics)} />
                        <MechanicsWorkspace
                            blueprint={blueprint}
                            mutate={mutate}
                            issues={errors.filter((issue) => issue.code.startsWith("blueprint-mechanics-"))}
                            onRequestSymbols={() => activateSection("symbols")}
                            onFreeGamesAdded={onFreeGamesAdded}
                        />
                    </>}
                </Tabs.Panel>

                <Tabs.Panel value="review">
                    {visitedSections.has("review") && <>
                        {reviewGroups.length > 0 && (
                            <Alert
                                color={reviewErrorCount > 0 ? "red" : "yellow"}
                                variant="light"
                                mb="sm"
                                title={reviewErrorCount > 0
                                    ? `${reviewErrorCount} error${reviewErrorCount === 1 ? "" : "s"} to fix before saving`
                                    : `${reviewWarningCount} warning${reviewWarningCount === 1 ? "" : "s"} to review`}
                                data-pokie-review-issues="true"
                            >
                                <Stack gap="sm">
                                    {fixableReviewGroups.size > 0 && (
                                        <Group justify="space-between" align="center" wrap="wrap" gap="xs">
                                            <Text size="sm" c="dimmed">Auto-fill missing required values, or use Fix on one section.</Text>
                                            <Button size="sm" variant="default" onClick={() => applyMissingFix("all")} data-pokie-review-fix-all="true">
                                                Fix all missing
                                            </Button>
                                        </Group>
                                    )}
                                    {reviewGroups.map((group) => {
                                        const fixable = fixableReviewGroups.has(group.id);
                                        return (
                                            <div key={group.id}>
                                                <Group gap="xs" align="center" mb={2}>
                                                    {group.id === "other" ? (
                                                        <Text fw={600} size="sm">{group.label}</Text>
                                                    ) : (
                                                        <Anchor
                                                            component="button"
                                                            type="button"
                                                            fw={600}
                                                            size="sm"
                                                            onClick={() => activateSection(group.id as BlueprintSectionId)}
                                                        >
                                                            {group.label}
                                                        </Anchor>
                                                    )}
                                                    {fixable && (
                                                        <Button
                                                            size="xs"
                                                            variant="light"
                                                            aria-label={`Fix ${group.label}`}
                                                            onClick={() => applyMissingFix(group.id as FixableBlueprintSection)}
                                                            data-pokie-review-fix-group={group.id}
                                                        >
                                                            Fix
                                                        </Button>
                                                    )}
                                                </Group>
                                                <List size="sm" spacing={2}>
                                                    {group.errors.map((problem) => (
                                                        <List.Item key={problem.key}>{problem.message}</List.Item>
                                                    ))}
                                                    {group.warnings.map((problem) => (
                                                        <List.Item key={problem.key} c="dimmed">{problem.message}</List.Item>
                                                    ))}
                                                </List>
                                            </div>
                                        );
                                    })}
                                </Stack>
                            </Alert>
                        )}
                        {reviewContent}
                    </>}
                </Tabs.Panel>

                <Tabs.Panel value="preview">
                    {visitedSections.has("preview") && previewContent}
                </Tabs.Panel>
            </Tabs>
        </div>
    );
}
