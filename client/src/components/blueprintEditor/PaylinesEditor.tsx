import {Button, Group, Text} from "@mantine/core";
import {useState} from "react";
import {
    addPayline,
    duplicatePaylineAt,
    movePaylineAt,
    removePaylineAt,
    setPaylineCell,
} from "../../domain/blueprintFormOps";
import type {BlueprintMutate} from "../../hooks/useBlueprintEditor";
import {BufferedNumberInput} from "../common/BufferedNumberInput";
import {PageSection} from "../common/PageSection";
import {QuickActions} from "../common/QuickActions";
import {RowActions} from "../common/RowActions";
import {BoardPreview} from "./BoardPreview";
import {PaylinePresetsModal} from "./PaylinePresetsModal";
import {SavePaylinePresetModal} from "./SavePaylinePresetModal";

function asPaylines(value: unknown): number[][] {
    return Array.isArray(value)
        ? value.map((line) =>
            Array.isArray(line) ? line.filter((cell): cell is number => typeof cell === "number") : [],
        )
        : [];
}

export function PaylinesEditor({blueprint, mutate}: {blueprint: Record<string, unknown>; mutate: BlueprintMutate}) {
    const paylines = asPaylines(blueprint.paylines);
    const previewReels =
        typeof blueprint.reels === "number" && Number.isInteger(blueprint.reels) && blueprint.reels > 0
            ? blueprint.reels
            : 1;
    const previewRows =
        typeof blueprint.rows === "number" && Number.isInteger(blueprint.rows) && blueprint.rows > 0
            ? blueprint.rows
            : 1;
    const [presetsOpened, setPresetsOpened] = useState(false);
    const [savePresetOpened, setSavePresetOpened] = useState(false);
    const [activeLine, setActiveLine] = useState<number>();

    return (
        <PageSection legend="Paylines">
            <Text size="sm" c="dimmed" mb="sm">
                Optional — omit to use the engine&apos;s default (one horizontal line per row).
            </Text>
            {blueprint.screenGeometry !== undefined && (
                <Text size="sm" mb="sm">
                    Payline rows are evaluation-local. Edit screenGeometry in the JSON view; the form preserves it.
                    Layout changes must also update that geometry.
                </Text>
            )}
            <div className="studio-payline-overview" data-pokie-payline-overview="true">
                <div className="studio-payline-overview-board">
                    <BoardPreview
                        reels={previewReels}
                        rows={previewRows}
                        paylines={paylines}
                        activeLine={activeLine}
                    />
                </div>
                <div className="studio-payline-overview-copy">
                    <Text size="sm" fw={600}>
                        {paylines.length} authored {paylines.length === 1 ? "line" : "lines"} · row numbers start at 1
                        (top row = 1).
                    </Text>
                    <Text size="xs" c="dimmed">
                        {paylines.length > 0
                            ? "All lines are drawn together. Hover or focus a line below to isolate it."
                            : "No authored lines; the engine uses one horizontal line per row."}
                    </Text>
                </div>
            </div>
            <div className="studio-payline-grid">
                {paylines.map((line, lineIndex) => (
                    <fieldset
                        key={lineIndex}
                        className="studio-payline-card"
                        onMouseEnter={() => setActiveLine(lineIndex)}
                        onMouseLeave={() => setActiveLine(undefined)}
                        onFocus={() => setActiveLine(lineIndex)}
                        onBlur={(event) => {
                            const next = event.relatedTarget;
                            if (!(next instanceof Node) || !event.currentTarget.contains(next)) {
                                setActiveLine(undefined);
                            }
                        }}
                    >
                        <legend>Payline {lineIndex + 1}</legend>
                        <Group justify="space-between" align="center" mb="sm" wrap="wrap">
                            <div className="studio-payline-card-preview">
                                <BoardPreview
                                    compact
                                    reels={previewReels}
                                    rows={previewRows}
                                    paylines={[line]}
                                    activeLine={0}
                                />
                            </div>
                            <Text size="sm" c="dimmed">
                                Rows: {line.map((row) => row + 1).join(" → ") || "No reels"}
                            </Text>
                        </Group>
                        <details className="studio-payline-edit">
                            <summary>Paint on a grid or edit as numbers</summary>
                            <div
                                className="studio-payline-picker"
                                role="group"
                                aria-label={`Payline ${lineIndex + 1} row picker`}
                                data-pokie-payline-picker={lineIndex + 1}
                                style={{display: "grid", gap: 2, marginBottom: "var(--mantine-spacing-sm)"}}
                            >
                                {Array.from({length: previewRows}, (_, rowIndex) => (
                                    <Group key={rowIndex} gap={2} wrap="nowrap" align="center">
                                        <Text size="xs" c="dimmed" w={16} ta="right">{rowIndex + 1}</Text>
                                        {line.map((selectedRow, reelIndex) => (
                                            <Button
                                                key={reelIndex}
                                                size="compact-xs"
                                                variant={selectedRow === rowIndex ? "filled" : "default"}
                                                aria-label={`Set payline ${lineIndex + 1} reel ${reelIndex + 1} to row ${rowIndex + 1}`}
                                                aria-pressed={selectedRow === rowIndex}
                                                onClick={() => mutate((b) => setPaylineCell(b, lineIndex, reelIndex, rowIndex))}
                                            >
                                                {rowIndex + 1}
                                            </Button>
                                        ))}
                                    </Group>
                                ))}
                            </div>
                            <div className="studio-payline-cells">
                                {line.map((row, reelIndex) => (
                                    <BufferedNumberInput
                                        key={reelIndex}
                                        aria-label={`Payline ${lineIndex + 1} reel ${reelIndex + 1} row`}
                                        label={`Reel ${reelIndex + 1}`}
                                        hideControls
                                        min={1}
                                        step={1}
                                        value={row + 1}
                                        onCommit={(value) => {
                                            if (!Number.isInteger(value)) {
                                                // Row numbers are whole numbers. Leaving 1.5 in the field while
                                                // silently keeping row 1 made the displayed line disagree with the
                                                // saved design; keep the draft visible but block Save until fixed.
                                                return "Payline rows must be whole numbers.";
                                            }
                                            mutate((b) => setPaylineCell(b, lineIndex, reelIndex, value - 1));
                                            return true;
                                        }}
                                    />
                                ))}
                            </div>
                        </details>
                        <Group justify="flex-end" mt="sm">
                            <RowActions
                                itemLabel={`payline ${lineIndex + 1}`}
                                onDuplicate={() => mutate((b) => duplicatePaylineAt(b, lineIndex))}
                                onRemove={() => mutate((b) => removePaylineAt(b, lineIndex))}
                                onMoveUp={
                                    lineIndex > 0
                                        ? () => mutate((b) => movePaylineAt(b, lineIndex, lineIndex - 1))
                                        : undefined
                                }
                                onMoveDown={
                                    lineIndex < paylines.length - 1
                                        ? () => mutate((b) => movePaylineAt(b, lineIndex, lineIndex + 1))
                                        : undefined
                                }
                            />
                        </Group>
                    </fieldset>
                ))}
            </div>
            <QuickActions>
                <Button variant="default" onClick={() => mutate((b) => addPayline(b))}>
                    Add payline
                </Button>
                <Button
                    variant="default"
                    onClick={() => setSavePresetOpened(true)}
                    disabled={paylines.length === 0}
                    title={paylines.length === 0 ? "Author at least one payline before saving a preset." : "Save these lines as a reusable custom preset."}
                >
                    Save as preset
                </Button>
                <Button variant="default" onClick={() => setPresetsOpened(true)}>
                    Apply preset…
                </Button>
            </QuickActions>
            <SavePaylinePresetModal
                opened={savePresetOpened}
                onClose={() => setSavePresetOpened(false)}
                reels={previewReels}
                rows={previewRows}
                lines={paylines}
            />
            <PaylinePresetsModal
                opened={presetsOpened}
                onClose={() => setPresetsOpened(false)}
                blueprint={blueprint}
                mutate={mutate}
            />
        </PageSection>
    );
}
