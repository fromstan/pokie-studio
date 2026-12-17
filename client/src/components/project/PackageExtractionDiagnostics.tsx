import {Text} from "@mantine/core";
import type {PackageBlueprintExtractionResult} from "../../api/types";
import {AdvancedDisclosure} from "../common/AdvancedDisclosure";

// Package extraction is provenance for the build, not part of the game the author came to read.
// Keep one truthful status line and the short findings visible; the per-field evidence (often
// hundreds of rows) belongs behind a closed disclosure on every surface that shows it.
export function PackageExtractionDiagnostics({extraction}: {extraction?: PackageBlueprintExtractionResult}) {
    if (!extraction) return null;
    const complete = extraction.status === "complete";
    const hasEvidence = extraction.fields.length > 0 || extraction.comparisonLimits.length > 0
        || extraction.source.location !== undefined || extraction.blueprintHash !== undefined;
    return (
        <div aria-label="Package extraction evidence" data-pokie-package-extraction={extraction.status}>
            <Text size="sm" c={complete ? "dimmed" : "orange"} fw={500}>
                Package model: {extraction.status} · {extraction.source.kind}
            </Text>
            {extraction.diagnostics.map((issue, index) => (
                <Text key={`${issue.path}:${index}`} size="sm" c="orange">
                    {issue.path}: {issue.code}: {issue.message}
                </Text>
            ))}
            {!complete && extraction.comparisonLimits.map((limit, index) => (
                <Text key={`${limit}:${index}`} size="sm" c="dimmed">
                    {limit}
                </Text>
            ))}
            {hasEvidence && (
                <AdvancedDisclosure label="package extraction evidence">
                    <Text size="sm">
                        Source: {extraction.source.location ?? "caller-owned game"} ({extraction.source.gameId ?? "unknown id"},
                        v{extraction.source.gameVersion ?? "unknown"})
                    </Text>
                    {extraction.blueprintHash && <Text size="sm">Extracted game design hash: {extraction.blueprintHash}</Text>}
                    {complete && extraction.comparisonLimits.map((limit, index) => (
                        <Text key={`${limit}:${index}`} size="sm">
                            {limit}
                        </Text>
                    ))}
                    {extraction.fields.map((field, index) => (
                        <Text key={`${field.path}:${index}`} size="sm" c="dimmed">
                            {field.path}: {field.status} — {field.authority}
                        </Text>
                    ))}
                </AdvancedDisclosure>
            )}
        </div>
    );
}
