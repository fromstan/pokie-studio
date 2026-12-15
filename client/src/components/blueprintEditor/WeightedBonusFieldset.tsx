import {Button, NumberInput, Select, Stack, Text, TextInput} from "@mantine/core";
import {useState} from "react";
import type {WeightedBonus} from "@fromstan/pokie-core";
import {asStringList} from "../../domain/asStringList";
import {weightedBonusPreset, type MechanicStartingPreset} from "../../domain/mechanicPresets";
import type {BlueprintMutate} from "../../hooks/useBlueprintEditor";
import {PageSection} from "../common/PageSection";
import {MechanicPresetSelect} from "./MechanicPresetSelect";

/** Recoverable shared draft; explicit save/build ownership belongs to the enclosing editor. */
export function WeightedBonusFieldset({
    blueprint,
    mutate,
}: {
    blueprint: Record<string, unknown>;
    mutate: BlueprintMutate;
}) {
    const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
    const raw = object(blueprint.mechanics) ? blueprint.mechanics.weightedBonus : undefined;
    const symbols = asStringList(blueprint.symbols);
    const set = (value: unknown): void =>
        mutate((b) => {
            const mechanics = object(b.mechanics) ? {...b.mechanics} : {};
            if (value === undefined) Reflect.deleteProperty(mechanics, "weightedBonus");
            else mechanics.weightedBonus = value;
            b.mechanics = mechanics;
        });
    const [preset, setPreset] = useState<MechanicStartingPreset>("safe");
    const numericValue = (v: unknown): boolean => typeof v === "number" || typeof v === "string";
    const validShape =
        object(raw) &&
        typeof raw.id === "string" &&
        raw.context === "triggered-paid-entry" &&
        object(raw.trigger) &&
        typeof raw.trigger.symbolId === "string" &&
        numericValue(raw.trigger.minimumCount) &&
        object(raw.feature) &&
        typeof raw.feature.id === "string" &&
        raw.feature.type === "bonus-respins" &&
        numericValue(raw.feature.maxDuration) &&
        Array.isArray(raw.outcomes) &&
        raw.outcomes.every(
            (o) =>
                object(o) &&
                typeof o.id === "string" &&
                numericValue(o.weight) &&
                numericValue(o.payout) &&
                numericValue(o.duration) &&
                typeof o.targetId === "string" &&
                (o.payoutUnits === "currency" || o.payoutUnits === "bet-multiple"),
        );
    const table = raw as WeightedBonus;
    const numeric = (label: string, value: number, change: (value: unknown) => void) => (
        <NumberInput label={label} value={value} onChange={change} />
    );
    const outcome = (index: number, patch: Record<string, unknown>): void =>
        set({...table, outcomes: table.outcomes.map((o, i) => (i === index ? {...o, ...patch} : o))});
    return (
        <PageSection legend="Bonus outcomes (weighted)">
            <Text size="sm" c="dimmed">
                Trigger draws one weighted outcome: instant pay, bonus length, or both.
            </Text>
            {raw === undefined ? (
                <Stack gap="xs">
                    <MechanicPresetSelect mechanic="weighted-bonus" value={preset} onChange={setPreset} />
                    <Button size="xs" variant="default" style={{alignSelf: "flex-start"}} onClick={() => set(weightedBonusPreset(symbols, preset))}>Add weighted bonus</Button>
                </Stack>
            ) : (
                <Stack>
                    {!validShape ? (
                        <Text size="sm" c="dimmed">Fix mechanics.weightedBonus in JSON or remove it.</Text>
                    ) : (
                        <>
                            <TextInput
                                label="Bonus table ID"
                                value={table.id}
                                onChange={(e) => set({...table, id: e.currentTarget.value})}
                            />
                            <Select
                                label="Bonus trigger symbol"
                                data={symbols}
                                value={table.trigger.symbolId}
                                onChange={(symbolId) =>
                                    set({...table, trigger: {...table.trigger, symbolId: symbolId ?? ""}})
                                }
                            />
                            {numeric("Bonus trigger count", table.trigger.minimumCount, (minimumCount) =>
                                set({...table, trigger: {...table.trigger, minimumCount}}),
                            )}
                            <TextInput
                                label="Bonus feature ID"
                                value={table.feature.id}
                                onChange={(e) => {
                                    const id = e.currentTarget.value;
                                    set({
                                        ...table,
                                        feature: {...table.feature, id},
                                        outcomes: table.outcomes.map((o) =>
                                            o.targetId === table.feature.id ? {...o, targetId: id} : o,
                                        ),
                                    });
                                }}
                            />
                            {numeric("Maximum bonus duration", table.feature.maxDuration, (maxDuration) =>
                                set({...table, feature: {...table.feature, maxDuration}}),
                            )}
                            {table.outcomes.map((o, index) => (
                                <PageSection key={index} legend={`Bonus outcome ${index + 1}`}>
                                    <TextInput
                                        label={`Outcome ${index + 1} ID`}
                                        value={o.id}
                                        onChange={(e) => outcome(index, {id: e.currentTarget.value})}
                                    />
                                    {numeric(`Outcome ${index + 1} weight`, o.weight, (weight) =>
                                        outcome(index, {weight}),
                                    )}
                                    <TextInput
                                        label={`Outcome ${index + 1} target`}
                                        value={o.targetId}
                                        onChange={(e) => outcome(index, {targetId: e.currentTarget.value})}
                                    />
                                    {numeric(`Outcome ${index + 1} payout`, o.payout, (payout) =>
                                        outcome(index, {payout}),
                                    )}
                                    <Select
                                        label={`Outcome ${index + 1} payout units`}
                                        data={["currency", "bet-multiple"]}
                                        value={o.payoutUnits}
                                        onChange={(payoutUnits) => outcome(index, {payoutUnits})}
                                    />
                                    {numeric(`Outcome ${index + 1} duration`, o.duration, (duration) =>
                                        outcome(index, {duration}),
                                    )}
                                    <Button
                                        onClick={() =>
                                            set({...table, outcomes: table.outcomes.filter((_, i) => i !== index)})
                                        }
                                    >
                                        Remove outcome {index + 1}
                                    </Button>
                                </PageSection>
                            ))}
                            <Button
                                onClick={() =>
                                    set({
                                        ...table,
                                        outcomes: [
                                            ...table.outcomes,
                                            {
                                                id: `outcome-${table.outcomes.length + 1}`,
                                                weight: 0,
                                                targetId: table.feature.id,
                                                payout: 0,
                                                payoutUnits: "currency",
                                                duration: 0,
                                            },
                                        ],
                                    })
                                }
                            >
                                Add bonus outcome
                            </Button>
                            <Text size="xs" c="dimmed">
                                One draw per triggered entry; bonus respins cost 0 and never retrigger.
                            </Text>
                        </>
                    )}
                    <Button onClick={() => set(undefined)}>Remove weighted bonus</Button>
                </Stack>
            )}
        </PageSection>
    );
}
