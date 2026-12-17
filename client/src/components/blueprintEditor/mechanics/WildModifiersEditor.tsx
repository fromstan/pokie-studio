import {Button, Group, MultiSelect, NumberInput, Select, Stack, Text, TextInput} from "@mantine/core";
import {useState} from "react";
import type {ScreenModifierRule, ScreenModifiers} from "@fromstan/pokie-core";
import {wildModifiersPreset, type MechanicStartingPreset} from "../../../domain/mechanicPresets";
import {FieldFull, FieldGrid, RemoveMechanic, StartingValues, SubCard} from "./MechanicUi";

const WILD_PRESETS = [
    {value: "safe" as const, summary: "Wild · no multiplier"},
    {value: "conservative" as const, summary: "Wild · ×2 multiplier"},
    {value: "generous" as const, summary: "Wild · ×3 multiplier"},
];

const RULE_TYPES = ["transform", "expand", "sticky", "reel"] as const;

/**
 * Wild modifiers are two short lists: how each wild behaves, then rules that transform the visible
 * screen. Keeping policies and rules separate stops a long stack of unrelated selects from pretending
 * to be one form.
 */
export function WildModifiersEditor({
    value,
    symbols,
    wilds,
    reels,
    setValue,
}: {
    value: ScreenModifiers | undefined;
    symbols: readonly string[];
    wilds: readonly string[];
    reels: number;
    setValue: (value: ScreenModifiers | undefined) => void;
}) {
    const [preset, setPreset] = useState<MechanicStartingPreset>("safe");
    if (value === undefined) {
        return (
            <StartingValues
                mechanic="wild-modifiers"
                label="Wild modifiers starting preset"
                options={WILD_PRESETS}
                value={preset}
                onChange={setPreset}
                addLabel="Add wild modifiers"
                onAdd={() => setValue(wildModifiersPreset(wilds, preset))}
                disabled={wilds.length === 0}
                disabledReason="Add a wild in Symbols first."
            />
        );
    }
    const setRule = (index: number, rule: ScreenModifierRule): void =>
        setValue({...value, rules: value.rules.map((previous, at) => at === index ? rule : previous)});
    const addRule = (type: ScreenModifierRule["type"]): void => {
        let index = value.rules.length + 1;
        while (value.rules.some((rule) => rule.id === `rule-${index}`)) index++;
        const base = {id: `rule-${index}`, space: "evaluated" as const, positions: [[0, 0]] as [number, number][]};
        const symbol = type === "reel" ? symbols[0] ?? "" : wilds[0] ?? "";
        const rule: ScreenModifierRule = type === "transform"
            ? {...base, type, from: symbols[0] ?? "", to: symbols[0] ?? ""}
            : type === "sticky"
                ? {...base, type, symbol, lifetime: 2}
                : type === "reel"
                    ? {...base, type, symbol, reels: [0]}
                    : {...base, type, symbol};
        setValue({...value, rules: [...value.rules, rule]});
    };
    return (
        <Stack gap="md">
            <FieldFull>
                <Text size="xs" fw={700} c="dimmed" className="studio-mechanic-label">Wild behaviour</Text>
                <Stack gap="sm">
                    {wilds.map((symbol) => {
                        const wild = value.wilds.find((candidate) => candidate.symbol === symbol);
                        const restricted = wild?.substitutes !== undefined;
                        return (
                            <SubCard key={symbol} title={symbol}>
                                <FieldGrid>
                                    <Select
                                        label={`${symbol} substitution policy`}
                                        data={[
                                            {value: "unrestricted", label: "Substitutes for every symbol"},
                                            {value: "restricted", label: "Only selected symbols"},
                                        ]}
                                        value={restricted ? "restricted" : "unrestricted"}
                                        onChange={(policy) => {
                                            const next: typeof wild = {...wild, symbol};
                                            if (policy === "restricted") next.substitutes = [];
                                            else Reflect.deleteProperty(next, "substitutes");
                                            setValue({...value, wilds: [...value.wilds.filter((candidate) => candidate.symbol !== symbol), next]});
                                        }}
                                    />
                                    <NumberInput
                                        label={`${symbol} multiplier factor`}
                                        min={0}
                                        value={wild?.factor ?? ""}
                                        placeholder="1 (no multiplier)"
                                        onChange={(factor) => {
                                            const next: typeof wild = {...wild, symbol};
                                            if (factor === "") Reflect.deleteProperty(next, "factor");
                                            else next.factor = Number(factor);
                                            setValue({...value, wilds: [...value.wilds.filter((candidate) => candidate.symbol !== symbol), next]});
                                        }}
                                    />
                                    {restricted && (
                                        <MultiSelect
                                            label={`${symbol} substitution targets (empty forbids substitution)`}
                                            data={[...symbols]}
                                            value={wild?.substitutes ?? []}
                                            onChange={(substitutes) => setValue({
                                                ...value,
                                                wilds: value.wilds.map((candidate) => candidate.symbol === symbol ? {...candidate, substitutes} : candidate),
                                            })}
                                        />
                                    )}
                                </FieldGrid>
                            </SubCard>
                        );
                    })}
                </Stack>
            </FieldFull>
            <FieldFull>
                <Group justify="space-between" align="center" mb="xs">
                    <Text size="xs" fw={700} c="dimmed" className="studio-mechanic-label">Screen rules</Text>
                    <Group gap={4}>
                        {RULE_TYPES.map((type) => (
                            <Button
                                key={type}
                                size="compact-xs"
                                variant="default"
                                disabled={(type === "sticky" || type === "expand") && wilds.length === 0}
                                onClick={() => addRule(type)}
                            >
                                Add {type} rule
                            </Button>
                        ))}
                    </Group>
                </Group>
                {value.rules.length === 0 && (
                    <Text size="sm" c="dimmed">No screen rules yet. Wilds still substitute and can carry a multiplier.</Text>
                )}
                <Stack gap="sm">
                    {value.rules.map((rule, index) => (
                        <SubCard
                            key={`${rule.id}-${index}`}
                            title={`Rule ${index + 1}`}
                            detail={rule.type}
                            action={(
                                <Group gap={4}>
                                    <Button size="compact-xs" variant="subtle" disabled={index === 0} onClick={() => {
                                        const rules = [...value.rules];
                                        [rules[index - 1], rules[index]] = [rules[index]!, rules[index - 1]!];
                                        setValue({...value, rules});
                                    }}>Up</Button>
                                    <Button size="compact-xs" variant="subtle" disabled={index === value.rules.length - 1} onClick={() => {
                                        const rules = [...value.rules];
                                        [rules[index + 1], rules[index]] = [rules[index]!, rules[index + 1]!];
                                        setValue({...value, rules});
                                    }}>Down</Button>
                                    <Button size="compact-xs" variant="subtle" color="red" onClick={() => setValue({...value, rules: value.rules.filter((_, at) => at !== index)})}>
                                        Remove rule {index + 1}
                                    </Button>
                                </Group>
                            )}
                        >
                            <FieldGrid>
                                <TextInput
                                    label={`Rule ${index + 1} id`}
                                    value={rule.id}
                                    onChange={(event) => setRule(index, {...rule, id: event.currentTarget.value})}
                                />
                                <Select
                                    label={`Rule ${index + 1} coordinate space`}
                                    data={rule.type === "reel" ? ["evaluated"] : ["evaluated", "visible", "generated"]}
                                    value={rule.space}
                                    onChange={(space) => setRule(index, {...rule, space: (space ?? "evaluated") as ScreenModifierRule["space"]})}
                                />
                                {rule.type === "transform" ? (
                                    <>
                                        <Select
                                            label={`Rule ${index + 1} source symbol`}
                                            data={[...symbols]}
                                            value={rule.from}
                                            onChange={(from) => setRule(index, {...rule, from: from ?? ""})}
                                        />
                                        <Select
                                            label={`Rule ${index + 1} target symbol`}
                                            data={[...symbols]}
                                            value={rule.to}
                                            onChange={(to) => setRule(index, {...rule, to: to ?? ""})}
                                        />
                                    </>
                                ) : (
                                    <Select
                                        label={`Rule ${index + 1} symbol`}
                                        data={rule.type === "reel" ? [...symbols] : [...wilds]}
                                        value={rule.symbol}
                                        onChange={(symbol) => setRule(index, {...rule, symbol: symbol ?? ""})}
                                    />
                                )}
                                {rule.type === "sticky" && (
                                    <NumberInput
                                        label={`Rule ${index + 1} lifetime`}
                                        min={1}
                                        value={rule.lifetime}
                                        onChange={(lifetime) => setRule(index, {...rule, lifetime: Number(lifetime)})}
                                    />
                                )}
                                {rule.type === "reel" && (
                                    <MultiSelect
                                        label={`Rule ${index + 1} reels`}
                                        data={Array.from({length: reels}, (_, reel) => String(reel))}
                                        value={rule.reels.map(String)}
                                        onChange={(selected) => setRule(index, {...rule, reels: selected.map(Number)})}
                                    />
                                )}
                            </FieldGrid>
                            {rule.type !== "reel" && (
                                <Stack gap={6} mt="sm">
                                    {rule.positions.map((position, at) => (
                                        <Group key={at} gap="xs" align="flex-end">
                                            <NumberInput
                                                label={`Rule ${index + 1} cell ${at + 1} reel`}
                                                min={0}
                                                value={position[0]}
                                                onChange={(cell) => setRule(index, {
                                                    ...rule,
                                                    positions: rule.positions.map((old, j) => j === at ? [Number(cell), old[1]] : old),
                                                })}
                                            />
                                            <NumberInput
                                                label={`Rule ${index + 1} cell ${at + 1} row`}
                                                min={0}
                                                value={position[1]}
                                                onChange={(cell) => setRule(index, {
                                                    ...rule,
                                                    positions: rule.positions.map((old, j) => j === at ? [old[0], Number(cell)] : old),
                                                })}
                                            />
                                            <Button
                                                size="compact-xs"
                                                variant="subtle"
                                                color="red"
                                                onClick={() => setRule(index, {...rule, positions: rule.positions.filter((_, j) => j !== at)})}
                                            >
                                                Remove cell {at + 1} from rule {index + 1}
                                            </Button>
                                        </Group>
                                    ))}
                                    <Group>
                                        <Button
                                            size="compact-xs"
                                            variant="default"
                                            onClick={() => setRule(index, {...rule, positions: [...rule.positions, [0, 0]]})}
                                        >
                                            Add cell to rule {index + 1}
                                        </Button>
                                    </Group>
                                </Stack>
                            )}
                        </SubCard>
                    ))}
                </Stack>
            </FieldFull>
            <RemoveMechanic label="wild modifiers" onRemove={() => setValue(undefined)} />
        </Stack>
    );
}
