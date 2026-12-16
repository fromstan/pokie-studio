import {Button, Group, NumberInput, Select, Stack, Text, TextInput} from "@mantine/core";
import {useState} from "react";
import type {WeightedBonus} from "@fromstan/pokie-core";
import {weightedBonusPreset, type MechanicStartingPreset} from "../../../domain/mechanicPresets";
import {FieldFull, FieldGrid, RemoveMechanic, StartingValues, SubCard} from "./MechanicUi";

const BONUS_PRESETS = [
    {value: "safe" as const, summary: "2 outcomes · weights 1 / 3 · cap 10"},
    {value: "conservative" as const, summary: "2 outcomes · weights 5 / 1 · cap 10"},
    {value: "generous" as const, summary: "2 outcomes · weights 10 / 1 · cap 15"},
];

/**
 * Weighted bonus is a small probability table: one trigger draw picks a payout, a respin duration, or
 * both. Outcomes are individual rows so the list never turns into a wall of mixed inputs, and the bar
 * shows how the weights divide the draw at a glance.
 */
export function WeightedBonusEditor({
    value,
    symbols,
    setValue,
}: {
    value: WeightedBonus | undefined;
    symbols: readonly string[];
    setValue: (value: WeightedBonus | undefined) => void;
}) {
    const [preset, setPreset] = useState<MechanicStartingPreset>("safe");
    if (value === undefined) {
        return (
            <StartingValues
                mechanic="weighted-bonus"
                label="Weighted bonus starting preset"
                options={BONUS_PRESETS}
                value={preset}
                onChange={setPreset}
                addLabel="Add weighted bonus"
                onAdd={() => setValue(weightedBonusPreset(symbols, preset))}
            />
        );
    }
    const totalWeight = value.outcomes.reduce((sum, outcome) => sum + Math.max(0, outcome.weight), 0);
    const outcome = (index: number, patch: Partial<WeightedBonus["outcomes"][number]>): void =>
        setValue({...value, outcomes: value.outcomes.map((previous, at) => at === index ? {...previous, ...patch} : previous)});
    const number = (input: number | string | undefined): number => Number(input ?? 0);
    return (
        <Stack gap="md">
            <div>
                <Text size="xs" fw={700} c="dimmed" className="studio-mechanic-label">Trigger</Text>
                <FieldGrid>
                    <Select
                        label="Bonus trigger symbol"
                        data={[...symbols]}
                        value={value.trigger.symbolId}
                        onChange={(symbolId) => setValue({...value, trigger: {...value.trigger, symbolId: symbolId ?? ""}})}
                    />
                    <NumberInput
                        label="Bonus trigger count"
                        min={1}
                        value={value.trigger.minimumCount}
                        onChange={(count) => setValue({...value, trigger: {...value.trigger, minimumCount: number(count)}})}
                    />
                </FieldGrid>
            </div>
            <div>
                <Text size="xs" fw={700} c="dimmed" className="studio-mechanic-label">Feature</Text>
                <FieldGrid>
                    <TextInput
                        label="Bonus table ID"
                        value={value.id}
                        onChange={(event) => setValue({...value, id: event.currentTarget.value})}
                    />
                    <TextInput
                        label="Bonus feature ID"
                        value={value.feature.id}
                        onChange={(event) => {
                            const id = event.currentTarget.value;
                            setValue({
                                ...value,
                                feature: {...value.feature, id},
                                outcomes: value.outcomes.map((row) => row.targetId === value.feature.id ? {...row, targetId: id} : row),
                            });
                        }}
                    />
                    <NumberInput
                        label="Maximum bonus duration"
                        min={0}
                        value={value.feature.maxDuration}
                        onChange={(duration) => setValue({...value, feature: {...value.feature, maxDuration: number(duration)}})}
                    />
                </FieldGrid>
            </div>
            <FieldFull>
                <Text size="xs" fw={700} c="dimmed" className="studio-mechanic-label">Outcomes</Text>
                <div className="studio-mechanic-weight-bar" role="img" aria-label="Outcome weight distribution">
                    {value.outcomes.map((row, index) => (
                        <span
                            key={`${row.id}-${index}`}
                            data-tone={index % 4}
                            style={{flexGrow: Math.max(0, row.weight)}}
                            title={`${row.id}: ${totalWeight > 0 ? (Math.max(0, row.weight) / totalWeight * 100).toFixed(0) : 0}%`}
                        />
                    ))}
                </div>
                <Stack gap="sm" mt="sm">
                    {value.outcomes.map((row, index) => (
                        <SubCard
                            key={`${row.id}-${index}`}
                            title={`Outcome ${index + 1}`}
                            detail={`${totalWeight > 0 ? (Math.max(0, row.weight) / totalWeight * 100).toFixed(0) : 0}% of draws`}
                            action={(
                                <Button
                                    size="compact-xs"
                                    variant="subtle"
                                    color="red"
                                    onClick={() => setValue({...value, outcomes: value.outcomes.filter((_, at) => at !== index)})}
                                >
                                    Remove outcome {index + 1}
                                </Button>
                            )}
                        >
                            <FieldGrid>
                                <TextInput
                                    label={`Outcome ${index + 1} ID`}
                                    value={row.id}
                                    onChange={(event) => outcome(index, {id: event.currentTarget.value})}
                                />
                                <NumberInput
                                    label={`Outcome ${index + 1} weight`}
                                    min={0}
                                    value={row.weight}
                                    onChange={(weight) => outcome(index, {weight: number(weight)})}
                                />
                                <NumberInput
                                    label={`Outcome ${index + 1} payout`}
                                    min={0}
                                    value={row.payout}
                                    onChange={(payout) => outcome(index, {payout: number(payout)})}
                                />
                                <Select
                                    label={`Outcome ${index + 1} payout units`}
                                    data={[
                                        {value: "bet-multiple", label: "× bet"},
                                        {value: "currency", label: "Credits"},
                                    ]}
                                    value={row.payoutUnits}
                                    onChange={(payoutUnits) => outcome(index, {payoutUnits: (payoutUnits ?? "currency") as typeof row.payoutUnits})}
                                />
                                <NumberInput
                                    label={`Outcome ${index + 1} duration`}
                                    min={0}
                                    value={row.duration}
                                    onChange={(duration) => outcome(index, {duration: number(duration)})}
                                />
                                <TextInput
                                    label={`Outcome ${index + 1} target`}
                                    value={row.targetId}
                                    onChange={(event) => outcome(index, {targetId: event.currentTarget.value})}
                                />
                            </FieldGrid>
                        </SubCard>
                    ))}
                </Stack>
                <Group mt="sm">
                    <Button
                        variant="default"
                        onClick={() => setValue({
                            ...value,
                            outcomes: [
                                ...value.outcomes,
                                {
                                    id: `outcome-${value.outcomes.length + 1}`,
                                    weight: 1,
                                    targetId: value.feature.id,
                                    payout: 0,
                                    payoutUnits: "bet-multiple",
                                    duration: 0,
                                },
                            ],
                        })}
                    >
                        Add bonus outcome
                    </Button>
                </Group>
            </FieldFull>
            <RemoveMechanic label="weighted bonus" onRemove={() => setValue(undefined)} />
        </Stack>
    );
}

/** Re-exported so the workspace can render presets before the mechanic exists. */
export {BONUS_PRESETS};
