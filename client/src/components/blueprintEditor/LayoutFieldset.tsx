import {ActionIcon, Button, Group, Text} from "@mantine/core";
import {IconMinus, IconPlus} from "@tabler/icons-react";
import {useConfirm} from "../../hooks/useConfirm";
import type {ValidationIssue} from "../../api/types";
import {resizePaylinesToReelCount, resizeReelStripGenerationToReelCount, resizeReelStripsToReelCount} from "../../domain/blueprintFormOps";
import {fieldErrorMessage, fieldWarningMessage} from "../../domain/interpret/BlueprintSections";
import {randomBoardSize, randomPaylines} from "../../domain/gameRandomizer";
import type {BlueprintMutate} from "../../hooks/useBlueprintEditor";
import {FieldWarningText} from "../common/FieldWarningText";
import {PageSection} from "../common/PageSection";
import {BoardPreview} from "./BoardPreview";
import {isLineWinModel, WinModelControls} from "./WinModelControls";

function CountStepper({
    label,
    value,
    decreaseLabel,
    increaseLabel,
    onChange,
    error,
}: {
    label: string;
    value: number | undefined;
    decreaseLabel: string;
    increaseLabel: string;
    onChange: (value: number) => void;
    error?: string;
}) {
    const current = value !== undefined && Number.isInteger(value) && value >= 1 ? value : undefined;
    return (
        <div className="studio-layout-counter" role="group" aria-label={`${label} count`}>
            <Text className="studio-layout-counter-label">{label}</Text>
            <div className="studio-layout-counter-controls">
                <ActionIcon
                    variant="default"
                    size="lg"
                    aria-label={decreaseLabel}
                    title={decreaseLabel}
                    disabled={current === undefined || current <= 1}
                    onClick={() => {
                        if (current !== undefined && current > 1) onChange(current - 1);
                    }}
                >
                    <IconMinus size={16} stroke={1.8} aria-hidden="true" />
                </ActionIcon>
                <output className="studio-layout-counter-value" aria-live="polite" data-pokie-layout-count={label.toLowerCase()}>
                    {current ?? "—"}
                </output>
                <ActionIcon
                    variant="default"
                    size="lg"
                    aria-label={increaseLabel}
                    title={increaseLabel}
                    disabled={current === undefined}
                    onClick={() => {
                        if (current !== undefined) onChange(current + 1);
                    }}
                >
                    <IconPlus size={16} stroke={1.8} aria-hidden="true" />
                </ActionIcon>
            </div>
            {error !== undefined && (
                <Text size="xs" c="red" mt={2} role="alert">{error}</Text>
            )}
        </div>
    );
}

// Reels/rows -- split out of MetadataFieldset so the guided Design Game editor can put "how many
// reels/rows" in its own Layout section alongside PaylinesEditor, rather than next to the manifest
// fields. A reel-count change also resizes paylines/reel strips/reel strip generation to match, exactly
// as it did when this lived in MetadataFieldset. `issues` defaults to `[]` -- the raw editor never passes
// any, so it never shows field-level errors, unchanged.
export function LayoutFieldset({
    blueprint,
    mutate,
    issues = [],
    embedded = false,
}: {
    blueprint: Record<string, unknown>;
    mutate: BlueprintMutate;
    issues?: ValidationIssue[];
    /** Render inside the split Layout workspace instead of its own PageSection. */
    embedded?: boolean;
}) {
    const confirm = useConfirm();
    const reels = typeof blueprint.reels === "number" && Number.isInteger(blueprint.reels) && blueprint.reels >= 1
        ? blueprint.reels
        : undefined;
    const rows = typeof blueprint.rows === "number" && Number.isInteger(blueprint.rows) && blueprint.rows >= 1
        ? blueprint.rows
        : undefined;
    const previewReels = reels ?? 1;
    const previewRows = rows ?? 1;

    const applyReelCount = (value: number): void => {
        mutate((b) => {
            b.reels = value;
            resizePaylinesToReelCount(b);
            resizeReelStripsToReelCount(b);
            resizeReelStripGenerationToReelCount(b);
        });
    };

    // Reducing a layout can trim the right-most positions of custom paylines or discard whole
    // custom reel definitions.  The starter/default generator has none of these fields, so this
    // asks only when an authored value could actually be lost.
    const reductionCanDiscardAuthoredData = (value: number): boolean =>
        reels !== undefined && value < reels &&
        (Array.isArray(blueprint.paylines) || Array.isArray(blueprint.reelStrips) || Array.isArray(blueprint.reelStripGeneration));

    const changeReels = (value: number): void => {
        if (reels === undefined || value < 1 || value === reels) return;
        if (reductionCanDiscardAuthoredData(value)) {
            confirm(
                `Reduce reels from ${reels} to ${value}? Custom paylines and reel definitions beyond reel ${value} will be removed.`,
                () => applyReelCount(value),
            );
            return;
        }
        applyReelCount(value);
    };

    const changeRows = (value: number): void => {
        if (rows === undefined || value < 1 || value === rows) return;
        mutate((b) => {
            b.rows = value;
        });
    };

    const randomizeSize = (): void => {
        const size = randomBoardSize();
        mutate((draft) => {
            draft.reels = size.reels;
            draft.rows = size.rows;
            resizeReelStripsToReelCount(draft);
            resizeReelStripGenerationToReelCount(draft);
            if (isLineWinModel(draft)) draft.paylines = randomPaylines(size.reels, size.rows);
            else resizePaylinesToReelCount(draft);
        });
    };

    const content = (
        <>
            <Text size="sm" c="dimmed" mb="sm" style={{maxWidth: "62ch"}}>
                Reels are the columns, rows are the board height. Reducing reels can remove custom paylines or reel
                data; Studio asks first.
            </Text>
            <Group gap="xs" mb="sm" wrap="wrap" data-pokie-layout-random-toolbar="true">
                <Button variant="default" onClick={randomizeSize} data-pokie-layout-random-size="true">
                    Random size
                </Button>
                <Text size="xs" c="dimmed">Picks a common board and refreshes the line set for it.</Text>
            </Group>
            <div className="studio-layout-workspace">
                <div className="studio-layout-controls">
                    <div className="studio-layout-counters">
                        <CountStepper
                            label="Reels"
                            value={reels}
                            decreaseLabel="Decrease reels"
                            increaseLabel="Increase reels"
                            onChange={changeReels}
                            error={fieldErrorMessage(issues, "reels")}
                        />
                        <CountStepper
                            label="Rows"
                            value={rows}
                            decreaseLabel="Decrease rows"
                            increaseLabel="Increase rows"
                            onChange={changeRows}
                            error={fieldErrorMessage(issues, "rows")}
                        />
                    </div>
                    <FieldWarningText message={fieldWarningMessage(issues, "reels")} />
                    <FieldWarningText message={fieldWarningMessage(issues, "rows")} />
                </div>
                <div className="studio-layout-preview" data-pokie-layout-preview="true">
                    <Text className="studio-layout-preview-label">Board preview</Text>
                    <BoardPreview reels={previewReels} rows={previewRows} />
                    <Text size="xs" c="dimmed">
                        {previewReels} {previewReels === 1 ? "reel" : "reels"} × {previewRows} {previewRows === 1 ? "row" : "rows"}
                    </Text>
                </div>
            </div>
            <div className="studio-layout-model-section">
                <WinModelControls blueprint={blueprint} mutate={mutate} />
            </div>
        </>
    );

    return embedded ? (
        <div className="studio-layout-body">{content}</div>
    ) : (
        <PageSection legend="Layout">{content}</PageSection>
    );
}
