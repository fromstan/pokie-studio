import {ActionIcon, Button, Group, Modal, ScrollArea, Stack, Table, Text} from "@mantine/core";
import {IconTrash} from "@tabler/icons-react";
import {useEffect, useState} from "react";
import {applyPaylineSet} from "../../domain/blueprintFormOps";
import {
    deleteCustomPaylineSet,
    listCustomPaylineSets,
    renameCustomPaylineSet,
    type CustomPaylineSet,
} from "../../domain/customPaylineSets";
import {
    describePaylineSetCompatibility,
    groupPaylinePresetsByShape,
    PAYLINE_PRESETS,
    type PaylinePresetShapeGroup,
} from "../../domain/paylinePresets";
import {useConfirm} from "../../hooks/useConfirm";
import type {BlueprintMutate} from "../../hooks/useBlueprintEditor";
import {BufferedTextInput} from "../common/BufferedTextInput";
import {BoardPreview} from "./BoardPreview";

function asPaylines(value: unknown): number[][] {
    return Array.isArray(value) ? value.map((line) => (Array.isArray(line) ? line.filter((cell): cell is number => typeof cell === "number") : [])) : [];
}

function lineCountLabel(lineCount: number): string {
    return `${lineCount} line${lineCount === 1 ? "" : "s"}`;
}

// A real reels×rows board with every set's line drawn on it. The previous heatmap was too faint and
// abstract to read inside the preset table; the actual paths make each preset recognizable at a glance.
function PaylineSetPreview({lines, reels, rows}: {lines: number[][]; reels: number; rows: number}) {
    return (
        <div className="studio-payline-preset-preview">
            <BoardPreview compact reels={reels} rows={rows} paylines={lines} />
        </div>
    );
}

// One shape's presets (e.g. every 5x3 layout) under a single heading -- every preset in the group shares
// the same declared reels/rows, so compatibility is computed once per group (from the group's own
// shape) instead of repeating the same reason text on every row.
function PresetShapeGroupSection({
    group,
    reels,
    rows,
    currentLineCount,
    onApply,
}: {
    group: PaylinePresetShapeGroup;
    reels: number;
    rows: number;
    currentLineCount: number;
    onApply: (lines: number[][], mode: "replace" | "append") => void;
}) {
    const compatibility = describePaylineSetCompatibility(group.reels, group.rows, reels, rows);

    return (
        <Stack gap={4} role="group" aria-label={`${group.reels} reels × ${group.rows} rows preset group`}>
            <Group gap="xs">
                <Text fw={500} size="sm">
                    {group.reels} reels × {group.rows} rows
                </Text>
                {!compatibility.compatible && (
                    <Text size="xs" c="red">
                        {compatibility.reason}
                    </Text>
                )}
            </Group>
            <Table verticalSpacing="xs">
                <Table.Tbody>
                    {group.presets.map((preset) => (
                        <Table.Tr key={preset.id}>
                            <Table.Td>
                                <PaylineSetPreview lines={preset.lines} reels={preset.reels} rows={preset.rows} />
                            </Table.Td>
                            <Table.Td>
                                <Text size="sm">{preset.label}</Text>
                                <Text size="xs" c="dimmed">
                                    {lineCountLabel(preset.lines.length)}
                                </Text>
                            </Table.Td>
                            <Table.Td>
                                <Group gap="xs" wrap="wrap">
                                    <Button
                                        size="xs"
                                        variant={currentLineCount > 0 ? "light" : "default"}
                                        color={currentLineCount > 0 ? "red" : undefined}
                                        disabled={!compatibility.compatible}
                                        onClick={() => onApply(preset.lines, "replace")}
                                        title={`Replace all ${lineCountLabel(currentLineCount)} with ${lineCountLabel(preset.lines.length)}`}
                                    >
                                        Replace all lines
                                    </Button>
                                    <Button
                                        size="xs"
                                        variant="default"
                                        disabled={!compatibility.compatible}
                                        onClick={() => onApply(preset.lines, "append")}
                                        title={`Append ${lineCountLabel(preset.lines.length)} to the current ${lineCountLabel(currentLineCount)}`}
                                    >
                                        Append lines
                                    </Button>
                                    <Text size="xs" c="dimmed">
                                        Current {currentLineCount} → {preset.lines.length}
                                    </Text>
                                </Group>
                            </Table.Td>
                        </Table.Tr>
                    ))}
                </Table.Tbody>
            </Table>
        </Stack>
    );
}

// Every "apply" action here (built-in preset or saved custom set) goes through applyPaylineSet's own
// Replace/Append split -- Replace swaps the list, Append only ever adds -- so this modal never has a
// third, silently-destructive path of its own. Any shape that isn't an exact reels/rows match (wrong
// reel count, or wrong row count either way) stays visible with the reason rather than being hidden,
// and their Replace/Append buttons are simply disabled -- see describePaylineSetCompatibility's own doc
// comment on why an incompatible set is never reshaped to fit. Shape groups matching the blueprint's
// current reels/rows sort first so the relevant choices don't require scrolling past the others.
export function PaylinePresetsModal({
    opened,
    onClose,
    blueprint,
    mutate,
}: {
    opened: boolean;
    onClose: () => void;
    blueprint: Record<string, unknown>;
    mutate: BlueprintMutate;
}) {
    const confirm = useConfirm();
    const reels = typeof blueprint.reels === "number" ? blueprint.reels : 1;
    const rows = typeof blueprint.rows === "number" ? blueprint.rows : 1;
    const currentLines = asPaylines(blueprint.paylines);

    const [customPresets, setCustomPresets] = useState<CustomPaylineSet[]>([]);

    useEffect(() => {
        if (opened) {
            setCustomPresets(listCustomPaylineSets());
        }
    }, [opened]);

    const shapeGroups = [...groupPaylinePresetsByShape(PAYLINE_PRESETS)].sort((a, b) => {
        const aCurrent = a.reels === reels && a.rows === rows;
        const bCurrent = b.reels === reels && b.rows === rows;
        if (aCurrent === bCurrent) {
            return 0;
        }
        return aCurrent ? -1 : 1;
    });

    function applyLines(lines: number[][], mode: "replace" | "append"): void {
        const apply = (): void => {
            mutate((b) => applyPaylineSet(b, lines, mode));
            onClose();
        };
        if (mode === "replace" && currentLines.length > 0) {
            confirm(
                `Replace all ${currentLines.length} authored payline${currentLines.length === 1 ? "" : "s"} with ${lines.length} preset line${lines.length === 1 ? "" : "s"}?`,
                apply,
                undefined,
                {confirmColor: "red", operation: "payline-preset-replace", title: "Replace all paylines"},
            );
            return;
        }
        apply();
    }

    function handleRename(set: CustomPaylineSet, value: string): void {
        const trimmed = value.trim();
        if (trimmed.length === 0 || trimmed === set.name) {
            return;
        }
        renameCustomPaylineSet(set.id, trimmed);
        setCustomPresets(listCustomPaylineSets());
    }

    function handleDelete(set: CustomPaylineSet): void {
        deleteCustomPaylineSet(set.id);
        setCustomPresets(listCustomPaylineSets());
    }

    return (
        <Modal opened={opened} onClose={onClose} title="Apply payline preset" size="lg">
            <Stack gap="md">
                <ScrollArea.Autosize mah={320}>
                    <Stack gap="md">
                        {shapeGroups.map((group) => (
                            <PresetShapeGroupSection key={`${group.reels}x${group.rows}`} group={group} reels={reels} rows={rows} currentLineCount={currentLines.length} onApply={applyLines} />
                        ))}
                    </Stack>
                </ScrollArea.Autosize>

                <Stack gap="xs">
                    <Text component="h3" fw={500} size="sm" m={0}>
                        Custom presets
                    </Text>
                    {customPresets.length === 0 && (
                        <Text size="xs" c="dimmed">
                            No saved custom presets yet. Use Save as preset in the Paylines section to create one.
                        </Text>
                    )}
                    {customPresets.length > 0 && (
                        <Table.ScrollContainer minWidth={480}>
                            <Table verticalSpacing="xs">
                                <Table.Tbody>
                                    {customPresets.map((set) => {
                                        const compatibility = describePaylineSetCompatibility(set.reels, set.rows, reels, rows);
                                        return (
                                            <Table.Tr key={set.id} data-pokie-custom-preset-name={set.name}>
                                                <Table.Td>
                                                    <PaylineSetPreview lines={set.lines} reels={set.reels} rows={set.rows} />
                                                </Table.Td>
                                                <Table.Td style={{minWidth: 180}}>
                                                    <BufferedTextInput
                                                        aria-label={`Custom preset "${set.name}" name`}
                                                        value={set.name}
                                                        onCommit={(value) => handleRename(set, value)}
                                                    />
                                                    <Text size="xs" c="dimmed">
                                                        {set.reels} × {set.rows}, {lineCountLabel(set.lines.length)}
                                                    </Text>
                                                    {!compatibility.compatible && (
                                                        <Text size="xs" c="red">
                                                            {compatibility.reason}
                                                        </Text>
                                                    )}
                                                </Table.Td>
                                                <Table.Td>
                                                    <Group gap="xs" wrap="wrap" justify="flex-end">
                                                        <Button
                                                            size="xs"
                                                            variant={currentLines.length > 0 ? "light" : "default"}
                                                            color={currentLines.length > 0 ? "red" : undefined}
                                                            disabled={!compatibility.compatible}
                                                            onClick={() => applyLines(set.lines, "replace")}
                                                            title={`Replace all ${lineCountLabel(currentLines.length)} with ${lineCountLabel(set.lines.length)}`}
                                                        >
                                                            Replace all lines
                                                        </Button>
                                                        <Button
                                                            size="xs"
                                                            variant="default"
                                                            disabled={!compatibility.compatible}
                                                            onClick={() => applyLines(set.lines, "append")}
                                                            title={`Append ${lineCountLabel(set.lines.length)} to the current ${lineCountLabel(currentLines.length)}`}
                                                        >
                                                            Append lines
                                                        </Button>
                                                        <Text size="xs" c="dimmed">
                                                            Current {currentLines.length} → {set.lines.length}
                                                        </Text>
                                                        <ActionIcon variant="subtle" color="red" aria-label={`Delete custom preset "${set.name}"`} onClick={() => handleDelete(set)}>
                                                            <IconTrash size={16} />
                                                        </ActionIcon>
                                                    </Group>
                                                </Table.Td>
                                            </Table.Tr>
                                        );
                                    })}
                                </Table.Tbody>
                            </Table>
                        </Table.ScrollContainer>
                    )}
                </Stack>

                <Group justify="flex-end">
                    <Button variant="default" onClick={onClose}>
                        Close
                    </Button>
                </Group>
            </Stack>
        </Modal>
    );
}
