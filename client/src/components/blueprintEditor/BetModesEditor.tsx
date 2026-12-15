import {Button, Checkbox, Group, Select, Stack, Table, Text} from "@mantine/core";
import {addBetMode, duplicateBetModeAt, moveBetModeAt, removeBetModeAt, type BlueprintBetMode, updateBetMode} from "../../domain/blueprintFormOps";
import type {BlueprintMutate} from "../../hooks/useBlueprintEditor";
import {BufferedNumberInput} from "../common/BufferedNumberInput";
import {BufferedTextInput} from "../common/BufferedTextInput";
import {PageSection} from "../common/PageSection";
import {QuickActions} from "../common/QuickActions";
import {RowActions} from "../common/RowActions";

function modesFrom(blueprint: Record<string, unknown>): BlueprintBetMode[] {
    return Array.isArray(blueprint.betModes)
        ? blueprint.betModes.filter((mode): mode is BlueprintBetMode => typeof mode === "object" && mode !== null && !Array.isArray(mode))
        : [];
}

// The normal form editor for all persisted BetMode fields. Runtime semantics remain the validator's
// responsibility: it can explain cross-mode requirements (one default, buy feature/free games, etc.)
// more precisely than a component trying to guess a partially-authored configuration.
export function BetModesEditor({blueprint, mutate}: {blueprint: Record<string, unknown>; mutate: BlueprintMutate}) {
    const modes = modesFrom(blueprint);
    const update = (index: number, values: Partial<BlueprintBetMode>): void => mutate((b) => updateBetMode(b, index, values));

    return (
        <PageSection legend="Bet modes (optional)">
            <Text size="sm" c="dimmed">
                Optional variants: <strong>Ante</strong>, <strong>Buy feature</strong>, or metadata only.
            </Text>
            <details>
                <summary>What each column means</summary>
                <Stack gap={4} mt="xs">
                    <Text size="sm"><strong>Id</strong> — short unique name used by the game code, e.g. <code>base</code> or <code>ante</code>.</Text>
                    <Text size="sm"><strong>Label</strong> — player-facing name.</Text>
                    <Text size="sm"><strong>Cost multiplier</strong> — how many times the base bet this mode costs (<code>1</code> = same).</Text>
                    <Text size="sm"><strong>Target RTP</strong> — optional review target; no gameplay effect.</Text>
                    <Text size="sm"><strong>Runtime</strong> — Metadata documents the row; Base, Ante or Buy feature activates it. Use one style across rows.</Text>
                    <Text size="sm"><strong>Default</strong> — starting mode when runtime modes are enabled.</Text>
                    <Text size="sm"><strong>Forced free games</strong> — free spins granted. Required for a Buy feature mode.</Text>
                </Stack>
            </details>
            {modes.length === 0 ? (
                <Text size="sm" c="dimmed" mt="sm">
                    No separate bet modes are configured. Base bets are used as-is.
                </Text>
            ) : (
                <Table.ScrollContainer minWidth={760}>
                    <Table>
                        <Table.Thead><Table.Tr><Table.Th>Id</Table.Th><Table.Th>Label</Table.Th><Table.Th>Cost multiplier</Table.Th><Table.Th>Target RTP</Table.Th><Table.Th>Runtime</Table.Th><Table.Th>Default</Table.Th><Table.Th>Forced free games</Table.Th><Table.Th /></Table.Tr></Table.Thead>
                        <Table.Tbody>
                            {modes.map((mode, index) => (
                                <Table.Tr key={index}>
                                    <Table.Td><BufferedTextInput aria-label={`Bet mode ${index + 1} id`} value={mode.id} onCommit={(value) => update(index, {id: value})} /></Table.Td>
                                    <Table.Td><BufferedTextInput aria-label={`Bet mode ${index + 1} label`} value={mode.label ?? ""} onCommit={(value) => update(index, {label: value || undefined})} /></Table.Td>
                                    <Table.Td><BufferedNumberInput
                                        aria-label={`Bet mode ${index + 1} cost multiplier`}
                                        value={mode.costMultiplier ?? ""}
                                        min={0}
                                        allowEmpty
                                        onEmpty={() => {
                                            if (mode.costMultiplier !== undefined) update(index, {costMultiplier: undefined});
                                        }}
                                        onCommit={(value) => update(index, {costMultiplier: value})}
                                    /></Table.Td>
                                    <Table.Td><BufferedNumberInput
                                        aria-label={`Bet mode ${index + 1} target RTP`}
                                        value={mode.targetRtp ?? ""}
                                        min={0}
                                        allowEmpty
                                        onEmpty={() => {
                                            if (mode.targetRtp !== undefined) update(index, {targetRtp: undefined});
                                        }}
                                        onCommit={(value) => update(index, {targetRtp: value})}
                                    /></Table.Td>
                                    <Table.Td><Select aria-label={`Bet mode ${index + 1} runtime type`} value={mode.runtimeType ?? ""} data={[{value: "", label: "Metadata only"}, {value: "base", label: "Base"}, {value: "ante", label: "Ante"}, {value: "buyFeature", label: "Buy feature"}]} onChange={(value) => update(index, {runtimeType: value === "base" || value === "ante" || value === "buyFeature" ? value : undefined})} /></Table.Td>
                                    <Table.Td><Checkbox aria-label={`Bet mode ${index + 1} is default`} checked={mode.isDefault === true} onChange={(event) => update(index, {isDefault: event.currentTarget.checked || undefined})} /></Table.Td>
                                    <Table.Td><BufferedNumberInput
                                        aria-label={`Bet mode ${index + 1} forced free games`}
                                        value={mode.forcedFreeGames ?? ""}
                                        min={1}
                                        allowEmpty
                                        onEmpty={() => {
                                            if (mode.forcedFreeGames !== undefined) update(index, {forcedFreeGames: undefined});
                                        }}
                                        onCommit={(value) => update(index, {forcedFreeGames: value})}
                                    /></Table.Td>
                                    <Table.Td><RowActions itemLabel={`bet mode ${index + 1}`} onDuplicate={() => mutate((b) => duplicateBetModeAt(b, index))} onRemove={() => mutate((b) => removeBetModeAt(b, index))} onMoveUp={index > 0 ? () => mutate((b) => moveBetModeAt(b, index, index - 1)) : undefined} onMoveDown={index < modes.length - 1 ? () => mutate((b) => moveBetModeAt(b, index, index + 1)) : undefined} /></Table.Td>
                                </Table.Tr>
                            ))}
                        </Table.Tbody>
                    </Table>
                </Table.ScrollContainer>
            )}
            <QuickActions><Group><Button variant="default" onClick={() => mutate(addBetMode)}>Add bet mode</Button></Group></QuickActions>
        </PageSection>
    );
}
