import {Badge, Button, Checkbox, Group, Select, Text} from "@mantine/core";
import {addBetMode, duplicateBetModeAt, moveBetModeAt, removeBetModeAt, type BlueprintBetMode, updateBetMode} from "../../domain/blueprintFormOps";
import type {BlueprintMutate} from "../../hooks/useBlueprintEditor";
import {BufferedNumberInput} from "../common/BufferedNumberInput";
import {BufferedTextInput} from "../common/BufferedTextInput";
import {PageSection} from "../common/PageSection";
import {RowActions} from "../common/RowActions";

function modesFrom(blueprint: Record<string, unknown>): BlueprintBetMode[] {
    return Array.isArray(blueprint.betModes)
        ? blueprint.betModes.filter((mode): mode is BlueprintBetMode => typeof mode === "object" && mode !== null && !Array.isArray(mode))
        : [];
}

const RUNTIME_TYPES = [
    {value: "", label: "Metadata only"},
    {value: "base", label: "Base"},
    {value: "ante", label: "Ante"},
    {value: "buyFeature", label: "Buy feature"},
];

const FIELD_HELP: readonly {term: string; text: string}[] = [
    {term: "Id", text: "Short unique name used by the game code, e.g. base or ante."},
    {term: "Label", text: "Player-facing name."},
    {term: "Cost multiplier", text: "How many times the base bet this mode costs (1 = same)."},
    {term: "Target RTP", text: "Optional review target; no gameplay effect."},
    {term: "Runtime", text: "Metadata only documents the row; Base, Ante or Buy feature activates it. Use one style across rows."},
    {term: "Default", text: "Starting mode when runtime modes are enabled."},
    {term: "Forced free games", text: "Free spins granted. Required for a Buy feature mode."},
];

function runtimeLabel(mode: BlueprintBetMode): string {
    const match = RUNTIME_TYPES.find((entry) => entry.value === (mode.runtimeType ?? ""));
    return match?.label ?? "Metadata only";
}

function runtimeColor(mode: BlueprintBetMode): string {
    if (mode.runtimeType === "buyFeature") return "grape";
    if (mode.runtimeType === "ante") return "blue";
    if (mode.runtimeType === "base") return "teal";
    return "gray";
}

// The normal form editor for all persisted BetMode fields. Runtime semantics remain the validator's
// responsibility: it can explain cross-mode requirements (one default, buy feature/free games, etc.)
// more precisely than a component trying to guess a partially-authored configuration.
export function BetModesEditor({blueprint, mutate}: {blueprint: Record<string, unknown>; mutate: BlueprintMutate}) {
    const modes = modesFrom(blueprint);
    const update = (index: number, values: Partial<BlueprintBetMode>): void => mutate((b) => updateBetMode(b, index, values));

    return (
        <PageSection legend="Bet modes (optional)">
            <div className="studio-bet-modes-top">
                <Text size="sm" c="dimmed">
                    Optional variants such as Ante or Buy feature. Base bets work as-is.
                </Text>
                <Button variant="default" onClick={() => mutate(addBetMode)}>Add bet mode</Button>
            </div>

            <details className="studio-bet-modes-help">
                <summary>What each field means</summary>
                <dl className="studio-bet-modes-glossary">
                    {FIELD_HELP.map((entry) => (
                        <div key={entry.term}>
                            <dt>{entry.term}</dt>
                            <dd>{entry.text}</dd>
                        </div>
                    ))}
                </dl>
            </details>

            {modes.length === 0 ? (
                <div className="studio-bet-modes-empty">
                    <Text size="sm" c="dimmed">
                        No separate bet modes are configured. Base bets are used as-is.
                    </Text>
                </div>
            ) : (
                <div className="studio-bet-modes-list">
                    {modes.map((mode, index) => {
                        const title = mode.label?.trim() || mode.id?.trim() || `Bet mode ${index + 1}`;
                        return (
                            <section className="studio-bet-mode" key={index} aria-label={`Bet mode ${index + 1}`}>
                                <header className="studio-bet-mode-head">
                                    <Group gap="xs" align="center" wrap="wrap">
                                        <span className="studio-bet-mode-number" aria-hidden="true">{index + 1}</span>
                                        <Text fw={700} size="sm">{title}</Text>
                                        <Badge size="xs" variant="light" color={runtimeColor(mode)} tt="none">
                                            {runtimeLabel(mode)}
                                        </Badge>
                                        <Checkbox
                                            size="xs"
                                            label="Default"
                                            aria-label={`Bet mode ${index + 1} is default`}
                                            checked={mode.isDefault === true}
                                            onChange={(event) => update(index, {isDefault: event.currentTarget.checked || undefined})}
                                        />
                                    </Group>
                                    <RowActions
                                        itemLabel={`bet mode ${index + 1}`}
                                        onDuplicate={() => mutate((b) => duplicateBetModeAt(b, index))}
                                        onRemove={() => mutate((b) => removeBetModeAt(b, index))}
                                        onMoveUp={index > 0 ? () => mutate((b) => moveBetModeAt(b, index, index - 1)) : undefined}
                                        onMoveDown={index < modes.length - 1 ? () => mutate((b) => moveBetModeAt(b, index, index + 1)) : undefined}
                                    />
                                </header>
                                <div className="studio-bet-mode-fields">
                                    <BufferedTextInput
                                        label="Id"
                                        description="Unique key used by the game code."
                                        aria-label={`Bet mode ${index + 1} id`}
                                        value={mode.id}
                                        onCommit={(value) => update(index, {id: value})}
                                    />
                                    <BufferedTextInput
                                        label="Label"
                                        description="Player-facing name."
                                        aria-label={`Bet mode ${index + 1} label`}
                                        value={mode.label ?? ""}
                                        onCommit={(value) => update(index, {label: value || undefined})}
                                    />
                                    <BufferedNumberInput
                                        label="Cost multiplier"
                                        description="× base bet; 1 = same."
                                        aria-label={`Bet mode ${index + 1} cost multiplier`}
                                        value={mode.costMultiplier ?? ""}
                                        min={0}
                                        allowEmpty
                                        onEmpty={() => {
                                            if (mode.costMultiplier !== undefined) update(index, {costMultiplier: undefined});
                                        }}
                                        onCommit={(value) => update(index, {costMultiplier: value})}
                                    />
                                    <BufferedNumberInput
                                        label="Target RTP (optional)"
                                        description="Review target only."
                                        aria-label={`Bet mode ${index + 1} target RTP`}
                                        value={mode.targetRtp ?? ""}
                                        min={0}
                                        allowEmpty
                                        onEmpty={() => {
                                            if (mode.targetRtp !== undefined) update(index, {targetRtp: undefined});
                                        }}
                                        onCommit={(value) => update(index, {targetRtp: value})}
                                    />
                                    <Select
                                        label="Runtime"
                                        aria-label={`Bet mode ${index + 1} runtime type`}
                                        value={mode.runtimeType ?? ""}
                                        data={RUNTIME_TYPES}
                                        onChange={(value) => update(index, {runtimeType: value === "base" || value === "ante" || value === "buyFeature" ? value : undefined})}
                                    />
                                    <BufferedNumberInput
                                        label="Forced free games"
                                        description="Required for a Buy feature mode."
                                        aria-label={`Bet mode ${index + 1} forced free games`}
                                        value={mode.forcedFreeGames ?? ""}
                                        min={1}
                                        allowEmpty
                                        onEmpty={() => {
                                            if (mode.forcedFreeGames !== undefined) update(index, {forcedFreeGames: undefined});
                                        }}
                                        onCommit={(value) => update(index, {forcedFreeGames: value})}
                                    />
                                </div>
                            </section>
                        );
                    })}
                </div>
            )}
        </PageSection>
    );
}
