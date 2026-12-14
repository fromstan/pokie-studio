import {AdvancedValidationPanel} from "../common/AdvancedValidationPanel";
import {Button, Text} from "@mantine/core";
import type {BlueprintValidationView} from "../../domain/interpret/BlueprintEditor";
import {isStudioOriginError, STUDIO_ORIGIN_ERROR_HELP, STUDIO_ORIGIN_ERROR_MESSAGE} from "../../domain/studioOriginError";
import {ErrorState} from "../common/ErrorState";
import {IssueList} from "../common/IssueList";
import {CollapsiblePageSection} from "../common/CollapsiblePageSection";
import {LoadingState} from "../common/LoadingState";
import {QuickActions} from "../common/QuickActions";

function statusText(view: BlueprintValidationView, fieldIssueCount: number): string | undefined {
    if (fieldIssueCount > 0) return `Blocked by ${fieldIssueCount} highlighted field value${fieldIssueCount === 1 ? "" : "s"} — fix them before saving.`;
    if (view.status === "error" && isStudioOriginError(view.message)) return STUDIO_ORIGIN_ERROR_MESSAGE;
    if (view.status === "error") return "Validation failed.";
    if (view.status === "loading" || view.status === "stale") return "Checking structure…";
    if (view.status === "inconclusive") return "Inconclusive — the design check did not complete. Review the analysis limits and retry.";
    if (view.status === "invalid") {
        return `Structure invalid — ${view.errors.length} error(s).`;
    }
    if (view.status === "ok") {
        return view.warnings.length === 0 ? "Structure valid — no format issues." : `Structure valid, with warnings — ${view.warnings.length} warning(s).`;
    }
    return view.status === "idle" ? "Not checked yet." : undefined;
}

export function BlueprintValidationPanel({
    view,
    fieldIssueCount = 0,
    onValidate,
    automatic = false,
    onCancel,
}: {
    view: BlueprintValidationView;
    fieldIssueCount?: number;
    onValidate: () => void;
    automatic?: boolean;
    onCancel?: () => void;
}) {
    const hasWarnings = view.status === "ok" || view.status === "invalid" || view.status === "inconclusive"
        ? view.warnings.length > 0
        : false;
    const originBlocked = view.status === "error" && isStudioOriginError(view.message);
    // The readiness checklist owns the in-progress state. Keep this detail card out of the page
    // until there is something concrete to review, so "checking" is not announced three times.
    if (automatic && (view.status === "loading" || view.status === "stale" || view.status === "idle")) {
        return null;
    }
    // A clean automatic check is already summarized by the readiness checklist. Only surface this
    // separate card when warnings/errors or field issues actually need explaining.
    if (automatic && view.status === "ok" && !hasWarnings && fieldIssueCount === 0) {
        return null;
    }
    return (
        <CollapsiblePageSection
            key={view.status === "ok" && !hasWarnings ? "collapsed" : "expanded"}
            legend="Structural validation"
            summary={statusText(view, fieldIssueCount) ?? (view.status === "loading" ? "Checking structure…" : "Not checked yet.")}
            defaultOpened={!automatic}
        >
            {automatic ? (
                view.status !== "error" && <Text c="dimmed" size="sm" mb="sm">
                    Checked automatically when the game model changes. Editing stays available while the check runs;
                    saving waits for it to finish.
                </Text>
            ) : (
                <QuickActions>
                    <Button onClick={onValidate} loading={view.status === "loading"}>
                        Validate
                    </Button>
                </QuickActions>
            )}
            {view.status === "loading" && !automatic && <>
                <LoadingState label="Validating…" />
                {onCancel && <Button variant="default" onClick={onCancel}>Cancel validation</Button>}
            </>}
            {automatic && !originBlocked && (view.status === "error" || view.status === "inconclusive") && <Button onClick={onValidate}>Retry validation</Button>}
            {view.status === "stale" && (
                <Text c="dimmed" mb="sm">
                    Source changed — checking again…
                </Text>
            )}
            {view.status === "error" && (
                <ErrorState
                    message={originBlocked
                        ? STUDIO_ORIGIN_ERROR_MESSAGE
                        : "Studio couldn't check this design. Retry validation; if it keeps failing, restart Studio and try again."}
                    detail={originBlocked ? STUDIO_ORIGIN_ERROR_HELP : view.message}
                />
            )}
            {(view.status === "invalid" || view.status === "inconclusive") && <IssueList title="Errors" issues={view.errors ?? []} />}
            {(view.status === "ok" || view.status === "invalid" || view.status === "inconclusive") && <IssueList title="Warnings" issues={view.warnings} />}
            {(view.status === "ok" || view.status === "inconclusive") && <>
                <Text size="sm" c="dimmed">Design check. The optional feature check is reported separately below.</Text>
                <AdvancedValidationPanel report={view.advanced} />
            </>}
        </CollapsiblePageSection>
    );
}
