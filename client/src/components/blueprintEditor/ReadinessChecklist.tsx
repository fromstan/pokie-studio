import {Anchor, Badge, Button, Group, Loader, Table, Text} from "@mantine/core";
import {IconListDetails, IconRefresh} from "@tabler/icons-react";
import {useEffect, useId, useRef, useState} from "react";
import {
    BLUEPRINT_SECTIONS,
    classifyIssuesBySection,
    describeSectionStatus,
    fieldIssueCountsBySection,
    mergeValidationIssues,
    withFieldErrors,
    withSectionIssues,
    type BlueprintSectionId,
} from "../../domain/interpret/BlueprintSections";
import type {ValidationIssue} from "../../api/types";
import type {BlueprintValidationView} from "../../domain/interpret/BlueprintEditor";
import type {BlueprintMathPreviewStatus} from "./BlueprintMathPreviewPanel";
import {IssueList} from "../common/IssueList";
import {hasFeatureTerminationWarning} from "../../domain/validationScope";
import {isStudioOriginError, STUDIO_ORIGIN_ERROR_HELP, STUDIO_ORIGIN_ERROR_MESSAGE} from "../../domain/studioOriginError";
import {useDisclosureToggleAnchor} from "../../hooks/useDisclosureToggleAnchor";

type ChecklistTone = "done" | "pending" | "optional" | "later" | "checking" | "warning" | "error";

type ChecklistItem = {
    id: BlueprintSectionId | "exact-math" | "simulation" | "par";
    label: string;
    tone: ChecklistTone;
    detail: string;
};

const TONE_COLOR: Record<ChecklistTone, string> = {done: "green", pending: "gray", optional: "gray", later: "gray", checking: "blue", warning: "yellow", error: "red"};
const TONE_LABEL: Record<ChecklistTone, string> = {done: "Ready", pending: "To do", optional: "Optional", later: "After save", checking: "Checking", warning: "Review", error: "Blocked"};

function sectionItems(
    view: BlueprintValidationView,
    fieldIssues: Record<string, string>,
    paylinesRequired: boolean,
    localIssues: ValidationIssue[],
): ChecklistItem[] {
    const fieldErrorCounts = fieldIssueCountsBySection(fieldIssues);
    const localBySection = classifyIssuesBySection(localIssues).bySection;
    // Summary is a read-only aggregate of the same checks, not another section to complete.
    return BLUEPRINT_SECTIONS.filter((section) => section.id !== "review").map((section) => {
        if (section.id === "layout" && paylinesRequired) {
            return {id: section.id, label: section.label, tone: "error", detail: "At least one payline is required."};
        }
        const baseStatus = withFieldErrors(describeSectionStatus(section.id, view), fieldErrorCounts[section.id] ?? 0);
        const status = withSectionIssues(baseStatus, localBySection[section.id]);
        if (status.tone === "success") {
            return {id: section.id, label: section.label, tone: "done", detail: "Valid in the current design."};
        }
        if (status.tone === "warning") {
            return {
                id: section.id,
                label: section.label,
                tone: "warning",
                detail: `${status.warningCount} warning${status.warningCount === 1 ? "" : "s"} to review.`,
            };
        }
        if (status.tone === "error") {
            return {
                id: section.id,
                label: section.label,
                tone: "error",
                detail: `${status.errorCount} error${status.errorCount === 1 ? "" : "s"} to fix.`,
            };
        }
        if (view.status === "loading") {
            return {
                id: section.id,
                label: section.label,
                tone: "checking",
                detail: "Checking validation…",
            };
        }
        return {
            id: section.id,
            label: section.label,
            tone: "pending",
            detail: "Waiting for validation.",
        };
    });
}

function mathItems(status: BlueprintMathPreviewStatus, savedDesign: boolean): ChecklistItem[] {
    let exactMath: ChecklistItem;
    if (status === "ok") {
        exactMath = {id: "exact-math", label: "Exact math", tone: "done", detail: savedDesign
            ? "Calculated for this draft only — save the design, then recompute the project's own exact table."
            : "Calculated for this draft only — the saved project needs its own exact result."};
    } else if (status === "loading") {
        exactMath = {id: "exact-math", label: "Exact math", tone: "checking", detail: "Calculating the current draft…"};
    } else if (status === "unavailable") {
        exactMath = {id: "exact-math", label: "Exact math", tone: "warning", detail: "Preview unavailable; read the message in Math preview."};
    } else if (status === "error") {
        exactMath = {id: "exact-math", label: "Exact math", tone: "error", detail: "The preview failed; review Math preview and retry."};
    } else {
        exactMath = {id: "exact-math", label: "Exact math", tone: "optional", detail: "Not calculated yet. Open Summary to check this draft; a saved design can keep the preview as its project table on Overview."};
    }
    return [
        exactMath,
        {id: "simulation", label: "Simulation", tone: "later", detail: savedDesign
            ? "After saving: open Simulation and run paid rounds."
            : "After creating the game design: open Simulation and run paid rounds."},
        {id: "par", label: "PAR sheet", tone: "later", detail: savedDesign
            ? "After saving: open Build/Export and build PAR sheet (.xlsx)."
            : "After creating the game design: open Build/Export and build PAR sheet (.xlsx)."},
    ];
}

// The checklist stays short on purpose: the two numbers a first-time author needs are "what must be
// done before saving" and "what happens after saving". Math safety is shown as a separate scope badge,
// never folded into the word "Valid". Long section-by-section detail stays collapsed until asked for.
export function ReadinessChecklist({
    validationView,
    mathPreviewStatus,
    savedDesign = false,
    fieldIssues = {},
    paylinesRequired = false,
    localIssues = [],
    onRetryValidation,
}: {
    validationView: BlueprintValidationView;
    mathPreviewStatus: BlueprintMathPreviewStatus;
    savedDesign?: boolean;
    fieldIssues?: Record<string, string>;
    /** A line-model design must author at least one payline before it can be saved. */
    paylinesRequired?: boolean;
    /** Immediate required-field prompts shown until the server validation result catches up. */
    localIssues?: ValidationIssue[];
    /** Visible retry for a validation request that failed outright. */
    onRetryValidation?: () => void;
}) {
    const existingIssues = validationView.status === "invalid"
        ? [...validationView.errors, ...validationView.warnings]
        : validationView.status === "ok"
            ? validationView.warnings
            : [];
    const localOnlyIssues = mergeValidationIssues(existingIssues, localIssues).slice(existingIssues.length);
    const items = [...sectionItems(validationView, fieldIssues, paylinesRequired, localOnlyIssues), ...mathItems(mathPreviewStatus, savedDesign)];
    const remaining = items.filter((item) => item.tone !== "done" && item.tone !== "later" && item.tone !== "optional");
    const remainingNames = remaining.map((item) => item.label).join(", ");
    const checking = validationView.status === "loading" || validationView.status === "stale";
    const localErrors = localOnlyIssues.some((issue) => issue.severity === "error");
    const blocked = paylinesRequired || localErrors || Object.keys(fieldIssues).length > 0 || validationView.status === "invalid" || validationView.status === "error" || validationView.status === "inconclusive";
    const [opened, setOpened] = useState(false);
    const [elapsedSeconds, setElapsedSeconds] = useState(0);
    const originBlocked = validationView.status === "error" && isStudioOriginError(validationView.message);
    const contentId = useId();
    const detailsToggleRef = useRef<HTMLButtonElement>(null);
    const rememberTogglePosition = useDisclosureToggleAnchor(detailsToggleRef);
    const toggleDetails = (): void => {
        rememberTogglePosition();
        setOpened((value) => !value);
    };

    useEffect(() => {
        if (!checking) {
            setElapsedSeconds(0);
            return undefined;
        }
        const startedAt = Date.now();
        setElapsedSeconds(0);
        const timer = window.setInterval(() => {
            setElapsedSeconds(Math.max(0, Math.floor((Date.now() - startedAt) / 1000)));
        }, 1000);
        return () => window.clearInterval(timer);
    }, [checking]);

    // A structural error is a blocker, but the detail table stays closed until the author asks for
    // it. The compact summary above already names the blocked sections and the form shows the actual
    // field errors, so auto-expanding this table on every invalid draft only adds a wall of rows.
    useEffect(() => {
        if (validationView.status === "invalid" || validationView.status === "inconclusive") {
            setOpened(false);
        }
    }, [validationView.status]);
    // An address-blocked check cannot be fixed by editing the design or retrying; show the local-URL
    // explanation immediately instead of hiding it behind Details.
    useEffect(() => {
        if (originBlocked) setOpened(true);
    }, [originBlocked]);

    const mathWarning = validationView.status === "ok" && hasFeatureTerminationWarning(validationView.advanced);
    const state: "ready" | "warning" | "blocked" | "checking" | "review" | "failed" = validationView.status === "error"
        ? "failed"
        : validationView.status === "inconclusive"
            ? "warning"
            : remaining.length === 0
                ? (mathWarning ? "warning" : "ready")
                : blocked
                    ? "blocked"
                    : checking
                        ? "checking"
                        : "review";
    const stateBadge = {
        ready: {label: "Ready", color: "green"},
        warning: {label: "Review", color: "yellow"},
        blocked: {label: "Blocked", color: "red"},
        checking: {label: "Checking", color: "blue"},
        review: {label: "Review", color: "yellow"},
        failed: {label: originBlocked ? "Address blocked" : "Check failed", color: "red"},
    }[state];
    let headline: string;
    let detail: string;
    if (validationView.status === "error") {
        headline = originBlocked ? STUDIO_ORIGIN_ERROR_MESSAGE : "Studio couldn't check this design.";
        detail = originBlocked ? STUDIO_ORIGIN_ERROR_HELP : "Retry validation, or restart Studio if it keeps failing.";
    } else if (validationView.status === "inconclusive") {
        headline = "Design check was inconclusive.";
        detail = "Review the limits and retry.";
    } else if (remaining.length === 0) {
        headline = savedDesign ? "Saved design is ready to update" : "Draft is ready to save";
        if (mathWarning) {
            headline += ", with a math warning";
            detail = "Free games can retrigger without a cap; review Math preview.";
        } else {
            const exactPreview = mathPreviewStatus === "ok"
                ? " Exact preview calculated (not certified)."
                : " Exact math optional.";
            detail = savedDesign
                ? `Structure is valid.${exactPreview} Save updates this design.`
                : `Structure is valid.${exactPreview}`;
        }
    } else if (blocked) {
        const count = remaining.length;
        headline = `${count} section${count === 1 ? "" : "s"} to fix.`;
        detail = `Blocked by ${remainingNames}. Fix the issues below.`;
    } else if (checking) {
        headline = "Checking the design…";
        detail = `You can keep editing; Studio rechecks after each change${elapsedSeconds > 0 ? ` — ${elapsedSeconds}s elapsed` : ""}.`;
    } else {
        headline = "Warnings need review.";
        detail = `Review: ${remainingNames}. Warnings do not block saving.`;
    }

    return (
        <div className="studio-readiness" data-pokie-readiness-checklist data-pokie-validation-state={validationView.status}>
            <Group
                justify="space-between"
                align="center"
                gap="sm"
                wrap="nowrap"
                data-pokie-readiness-summary="true"
                data-pokie-readiness-state={state}
                {...(checking ? {"data-pokie-readiness-checking": "true"} : {})}
            >
                <Group gap="xs" align="center" wrap="nowrap" style={{minWidth: 0, flex: 1}}>
                    {state === "checking"
                        ? <Loader size="xs" aria-hidden="true" />
                        : <Badge color={stateBadge.color} variant="light" style={{flexShrink: 0}}>{stateBadge.label}</Badge>}
                    <Text size="sm" fw={600} truncate title={headline}>{headline}</Text>
                </Group>
                <Group gap="md" align="center" wrap="nowrap" style={{flexShrink: 0}}>
                    <Anchor
                        ref={detailsToggleRef}
                        component="button"
                        type="button"
                        aria-expanded={opened}
                        aria-controls={contentId}
                        aria-label={`${opened ? "Hide" : "Show"} readiness checklist details`}
                        onClick={toggleDetails}
                        style={{display: "inline-flex", alignItems: "center", gap: 4}}
                    >
                        <IconListDetails size={14} stroke={1.7} aria-hidden="true" /> Details
                    </Anchor>
                    {state === "failed" && !originBlocked && onRetryValidation !== undefined && (
                        <Button variant="default" size="xs" leftSection={<IconRefresh size={14} stroke={1.7} aria-hidden="true" />} onClick={onRetryValidation}>
                            Retry validation
                        </Button>
                    )}
                </Group>
            </Group>
            <div id={contentId} hidden={!opened} className="studio-readiness-details">
                <Text size="xs" c="dimmed" mb="sm">{detail}</Text>
                {validationView.status === "invalid" && <IssueList title="Design errors" issues={validationView.errors} />}
                {(validationView.status === "invalid" || validationView.status === "ok" || validationView.status === "inconclusive") && validationView.warnings.length > 0 && (
                    <IssueList title="Design warnings" issues={validationView.warnings} />
                )}
                {validationView.status === "error" && (
                    <Text size="sm" c="red" mb="sm">Validation failed: {validationView.message}</Text>
                )}
                <Table.ScrollContainer minWidth={560}>
                    <Table aria-label="Readiness checklist items">
                        <Table.Thead>
                            <Table.Tr>
                                <Table.Th>Item</Table.Th>
                                <Table.Th>State</Table.Th>
                                <Table.Th>What remains</Table.Th>
                            </Table.Tr>
                        </Table.Thead>
                        <Table.Tbody>
                            {items.map((item) => (
                                <Table.Tr key={item.id} data-checklist-item={item.id}>
                                    <Table.Td><Text size="sm">{item.label}</Text></Table.Td>
                                    <Table.Td><Badge color={TONE_COLOR[item.tone]} variant="light">{TONE_LABEL[item.tone]}</Badge></Table.Td>
                                    <Table.Td><Text size="sm">{item.detail}</Text></Table.Td>
                                </Table.Tr>
                            ))}
                        </Table.Tbody>
                    </Table>
                </Table.ScrollContainer>
            </div>
            {opened && (
                <Text size="sm" mt="sm" className="studio-disclosure-end">
                    <Anchor component="button" type="button" onClick={toggleDetails}>
                        Hide details
                    </Anchor>
                </Text>
            )}
        </div>
    );
}
