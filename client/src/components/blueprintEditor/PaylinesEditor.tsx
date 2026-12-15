import {Button, Group, Text} from "@mantine/core";
import {IconGripVertical} from "@tabler/icons-react";
import {useEffect, useRef, useState} from "react";
import {
    addPayline,
    duplicatePaylineAt,
    movePaylineAt,
    removePaylineAt,
    setPaylineCell,
} from "../../domain/blueprintFormOps";
import {randomPaylines} from "../../domain/gameRandomizer";
import type {BlueprintMutate} from "../../hooks/useBlueprintEditor";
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

export function PaylinesEditor({
    blueprint,
    mutate,
    embedded = false,
    showRequired = true,
}: {
    blueprint: Record<string, unknown>;
    mutate: BlueprintMutate;
    /** Render inside the split Layout workspace instead of its own PageSection. */
    embedded?: boolean;
    /** Show the red required-payline state. The guided page defers it until the first Save click. */
    showRequired?: boolean;
}) {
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
    const [dragIndex, setDragIndex] = useState<number>();
    const [dropTarget, setDropTarget] = useState<number>();
    const [focusAfterMove, setFocusAfterMove] = useState<number>();
    const handleRefs = useRef<Array<HTMLSpanElement | null>>([]);

    useEffect(() => {
        if (focusAfterMove === undefined) return;
        handleRefs.current[focusAfterMove]?.focus();
        setFocusAfterMove(undefined);
    }, [focusAfterMove, paylines]);

    const reorder = (from: number, to: number): void => {
        if (from === to) return;
        setFocusAfterMove(to);
        mutate((b) => movePaylineAt(b, from, to));
    };

    const content = (
        <>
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
                    <Text size="sm" fw={600} c={paylines.length === 0 && showRequired ? "red" : undefined}>
                        {paylines.length === 0
                            ? "No paylines yet"
                            : `${paylines.length} authored ${paylines.length === 1 ? "line" : "lines"} · row numbers start at 1 (top row = 1).`}
                    </Text>
                    <Text size="xs" c={paylines.length === 0 && showRequired ? "red" : "dimmed"}>
                        {paylines.length === 0
                            ? (showRequired
                                ? "At least one payline is required before this line-model game can be saved."
                                : "Add a payline to start authoring this line-model game.")
                            : "All lines are drawn together. Drag a card's handle to reorder; hover or focus it to isolate."}
                    </Text>
                    {paylines.length === 0 && showRequired && (
                        <Button
                            size="sm"
                            variant="default"
                            mt="xs"
                            aria-label="Fix paylines"
                            onClick={() => mutate((b) => {
                                b.paylines = randomPaylines(previewReels, previewRows, paylines);
                            })}
                            data-pokie-fix-paylines="true"
                        >
                            Fix
                        </Button>
                    )}
                </div>
            </div>
            <div className="studio-payline-grid">
                {paylines.map((line, lineIndex) => (
                    <fieldset
                        key={lineIndex}
                        className={`studio-payline-card${dragIndex === lineIndex ? " studio-payline-card--dragging" : ""}${dropTarget === lineIndex && dragIndex !== lineIndex ? " studio-payline-card--drop-target" : ""}`}
                        onMouseEnter={() => setActiveLine(lineIndex)}
                        onMouseLeave={() => setActiveLine(undefined)}
                        onFocus={() => setActiveLine(lineIndex)}
                        onBlur={(event) => {
                            const next = event.relatedTarget;
                            if (!(next instanceof Node) || !event.currentTarget.contains(next)) {
                                setActiveLine(undefined);
                            }
                        }}
                        onDragOver={(event) => {
                            if (dragIndex === undefined) return;
                            event.preventDefault();
                            event.dataTransfer.dropEffect = "move";
                            if (dropTarget !== lineIndex) setDropTarget(lineIndex);
                        }}
                        onDragLeave={(event) => {
                            const next = event.relatedTarget;
                            if (!(next instanceof Node) || !event.currentTarget.contains(next)) {
                                setDropTarget((current) => current === lineIndex ? undefined : current);
                            }
                        }}
                        onDrop={(event) => {
                            event.preventDefault();
                            const from = dragIndex;
                            setDragIndex(undefined);
                            setDropTarget(undefined);
                            if (from !== undefined) reorder(from, lineIndex);
                        }}
                    >
                        <legend>Payline {lineIndex + 1}</legend>
                        <span
                            ref={(node) => {
                                handleRefs.current[lineIndex] = node;
                            }}
                            className="studio-payline-drag-handle"
                            role="button"
                            tabIndex={0}
                            draggable
                            aria-label={`Reorder payline ${lineIndex + 1}`}
                            aria-keyshortcuts="ArrowUp ArrowDown"
                            title="Drag to reorder. Use the up and down arrow keys to move."
                            onKeyDown={(event) => {
                                if (event.key === "ArrowUp" && lineIndex > 0) {
                                    event.preventDefault();
                                    reorder(lineIndex, lineIndex - 1);
                                } else if (event.key === "ArrowDown" && lineIndex < paylines.length - 1) {
                                    event.preventDefault();
                                    reorder(lineIndex, lineIndex + 1);
                                }
                            }}
                            onDragStart={(event) => {
                                setActiveLine(undefined);
                                setDragIndex(lineIndex);
                                setDropTarget(undefined);
                                event.dataTransfer.effectAllowed = "move";
                                event.dataTransfer.setData("text/plain", String(lineIndex));
                                const card = event.currentTarget.closest(".studio-payline-card");
                                if (card instanceof HTMLElement) {
                                    event.dataTransfer.setDragImage(card, 16, 16);
                                }
                            }}
                            onDragEnd={() => {
                                setDragIndex(undefined);
                                setDropTarget(undefined);
                            }}
                        >
                            <IconGripVertical size={18} stroke={1.8} aria-hidden="true" />
                        </span>
                        <div className="studio-payline-editor">
                            <div
                                className="studio-payline-picker"
                                role="group"
                                aria-label={`Payline ${lineIndex + 1} row picker`}
                                data-pokie-payline-picker={lineIndex + 1}
                                style={{display: "grid", gap: 2}}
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
                            <div className="studio-payline-actions">
                                <RowActions
                                    itemLabel={`payline ${lineIndex + 1}`}
                                    onDuplicate={() => mutate((b) => duplicatePaylineAt(b, lineIndex))}
                                    onRemove={() => mutate((b) => removePaylineAt(b, lineIndex))}
                                />
                            </div>
                        </div>
                    </fieldset>
                ))}
            </div>
            <QuickActions>
                <Button variant="default" onClick={() => mutate((b) => {
                    b.paylines = randomPaylines(previewReels, previewRows, paylines);
                })} data-pokie-paylines-random="true">
                    Random lines
                </Button>
                <Button variant={paylines.length === 0 && showRequired ? "filled" : "default"} onClick={() => mutate((b) => addPayline(b))}>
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
        </>
    );

    return embedded ? (
        <div className="studio-paylines-body">{content}</div>
    ) : (
        <PageSection legend="Paylines">{content}</PageSection>
    );
}
