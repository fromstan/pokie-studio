import {Badge, Group, NumberInput, Progress, Select, Stack, Switch, Tabs, Text, TextInput} from "@mantine/core";
import {
    IconDice,
    IconLock,
    IconProgress,
    IconRefresh,
    IconSparkles,
    IconStack2,
    IconTrophy,
    IconWand,
} from "@tabler/icons-react";
import {useState, type ReactNode} from "react";
import type {GameBlueprintJackpot, GameBlueprintLockAndSpin} from "@fromstan/pokie-core";
import type {ValidationIssue} from "../../../api/types";
import {asStringList} from "../../../domain/asStringList";
import {readFreeGames} from "../../../domain/blueprintFormOps";
import {
    featureChainPreset,
    jackpotPreset,
    lockAndSpinPreset,
    type MechanicStartingPreset,
} from "../../../domain/mechanicPresets";
import type {BlueprintMutate} from "../../../hooks/useBlueprintEditor";
import {FreeGamesFieldset} from "../FreeGamesFieldset";
import {FieldGrid, InvalidMechanic, RemoveMechanic, StartingValues} from "./MechanicUi";
import {WeightedBonusEditor} from "./WeightedBonusEditor";
import {WildModifiersEditor} from "./WildModifiersEditor";

type MechanicId =
    | "free-games"
    | "cascade"
    | "respins"
    | "collection"
    | "lock-and-spin"
    | "jackpot"
    | "weighted-bonus"
    | "wild-modifiers";

type PresetMechanic = Exclude<MechanicId, "free-games" | "weighted-bonus" | "wild-modifiers">;
type MechanicKey = "freeGames" | "cascade" | "respins" | "collection" | "lockAndSpin" | "jackpot" | "weightedBonus" | "modifiers";

type MechanicDefinition = {
    id: MechanicId;
    title: string;
    icon: ReactNode;
    description: string;
    flow: readonly string[];
};

const MECHANICS: readonly MechanicDefinition[] = [
    {
        id: "free-games",
        title: "Free games",
        icon: <IconSparkles size={17} stroke={1.7} aria-hidden="true" />,
        description: "Scatters award free spins, with an optional retrigger cap.",
        flow: ["Scatter on reels", "3 / 4 / 5 visible", "Free games"],
    },
    {
        id: "cascade",
        title: "Cascades",
        icon: <IconStack2 size={17} stroke={1.7} aria-hidden="true" />,
        description: "Winning symbols clear and refill, then pay again.",
        flow: ["Winning symbols", "Clear and refill", "Repeat up to max"],
    },
    {
        id: "respins",
        title: "Respins",
        icon: <IconRefresh size={17} stroke={1.7} aria-hidden="true" />,
        description: "Trigger symbols grant extra spins up to a hard cap.",
        flow: ["Trigger symbols", "Extra spins", "Stop at max"],
    },
    {
        id: "collection",
        title: "Collection",
        icon: <IconProgress size={17} stroke={1.7} aria-hidden="true" />,
        description: "Symbols fill a counter; the threshold pays and resets.",
        flow: ["Collect symbols", "Fill the counter", "Threshold pays out"],
    },
    {
        id: "lock-and-spin",
        title: "Lock & Spin",
        icon: <IconLock size={17} stroke={1.7} aria-hidden="true" />,
        description: "Symbols lock in place and pay values with respins.",
        flow: ["Symbol count", "Lock + respins", "Values pay"],
    },
    {
        id: "jackpot",
        title: "Jackpot",
        icon: <IconTrophy size={17} stroke={1.7} aria-hidden="true" />,
        description: "A fixed or accumulating pool paid on a symbol count.",
        flow: ["Bet contribution", "Pool grows", "Symbol-count trigger"],
    },
    {
        id: "weighted-bonus",
        title: "Bonus outcomes",
        icon: <IconDice size={17} stroke={1.7} aria-hidden="true" />,
        description: "One trigger draw picks a payout, respins, or both.",
        flow: ["Trigger symbols", "One weighted draw", "Payout + respins"],
    },
    {
        id: "wild-modifiers",
        title: "Wild modifiers",
        icon: <IconWand size={17} stroke={1.7} aria-hidden="true" />,
        description: "Wilds substitute, multiply, and change the screen.",
        flow: ["Wild lands", "Rule applies", "Screen changes"],
    },
];

const PRESETS: Record<PresetMechanic, readonly {value: MechanicStartingPreset; summary: string}[]> = {
    cascade: [
        {value: "safe", summary: "20 cascades max"},
        {value: "conservative", summary: "10 cascades max"},
        {value: "generous", summary: "50 cascades max"},
    ],
    respins: [
        {value: "safe", summary: "3 respins · cap 30"},
        {value: "conservative", summary: "2 respins · cap 15"},
        {value: "generous", summary: "5 respins · cap 50"},
    ],
    collection: [
        {value: "safe", summary: "1 per symbol · 10 to pay · 5 payout"},
        {value: "conservative", summary: "1 per symbol · 20 to pay · 10 payout"},
        {value: "generous", summary: "2 per symbol · 15 to pay · 25 payout"},
    ],
    "lock-and-spin": [
        {value: "safe", summary: "1 symbol · 3 respins · 1× values"},
        {value: "conservative", summary: "2 symbols · 2 respins · 1× values"},
        {value: "generous", summary: "1 symbol · 5 respins · 2× values"},
    ],
    jackpot: [
        {value: "safe", summary: "10× seed · 1% feed · 1 symbol"},
        {value: "conservative", summary: "25× seed · 0.5% feed · 2 symbols"},
        {value: "generous", summary: "100× seed · 1% feed · 1 symbol"},
    ],
};

/**
 * The Mechanics page is a small library, not one long form: the rail lists every feature and the
 * editor shows exactly one. That keeps adding a second mechanic from moving the page underneath the
 * author, and it gives each feature room for its own fields and a short visual flow.
 */
export function MechanicsWorkspace({
    blueprint,
    mutate,
    issues = [],
    onRequestSymbols,
    onFreeGamesAdded,
}: {
    blueprint: Record<string, unknown>;
    mutate: BlueprintMutate;
    issues?: ValidationIssue[];
    onRequestSymbols?: () => void;
    onFreeGamesAdded?: () => void;
}) {
    const [active, setActive] = useState<MechanicId>("free-games");
    const [presets, setPresets] = useState<Record<PresetMechanic, MechanicStartingPreset>>({
        cascade: "safe",
        respins: "safe",
        collection: "safe",
        "lock-and-spin": "safe",
        jackpot: "safe",
    });
    const mechanics = isRecord(blueprint.mechanics) ? blueprint.mechanics : {};
    const symbols = asStringList(blueprint.symbols);
    const wilds = asStringList(blueprint.wilds);
    const reels = typeof blueprint.reels === "number" && Number.isInteger(blueprint.reels) && blueprint.reels > 0
        ? blueprint.reels
        : 5;
    const setMechanic = (key: MechanicKey, value: unknown): void => mutate((draft) => {
        const next = isRecord(draft.mechanics) ? {...draft.mechanics} : {};
        if (value === undefined) Reflect.deleteProperty(next, key);
        else next[key] = value;
        draft.mechanics = next;
    });
    const setPreset = (mechanic: PresetMechanic, preset: MechanicStartingPreset): void =>
        setPresets((current) => ({...current, [mechanic]: preset}));
    const present = (id: MechanicId): boolean => {
        if (id === "free-games") return readFreeGames(blueprint) !== undefined;
        const key = id === "lock-and-spin" ? "lockAndSpin" : id === "weighted-bonus" ? "weightedBonus" : id;
        return mechanics[key] !== undefined;
    };
    const freeGames = <FreeGamesFieldset blueprint={blueprint} mutate={mutate} issues={issues} onRequestSymbols={onRequestSymbols} onFreeGamesAdded={onFreeGamesAdded} />;
    const cascade = mechanics.cascade;
    const respins = mechanics.respins;
    const collection = mechanics.collection;
    const lock = mechanics.lockAndSpin;
    const jackpot = mechanics.jackpot;

    const cascadePanel = present("cascade") ? (
        isCascade(cascade)
            ? <Stack gap="md">
                <FieldGrid>
                    <NumberInput
                        label="Maximum winning cascades"
                        min={1}
                        value={cascade.maxCascades}
                        onChange={(value) => setMechanic("cascade", {...cascade, maxCascades: Number(value)})}
                    />
                </FieldGrid>
                <RemoveMechanic label="cascades" onRemove={() => setMechanic("cascade", undefined)} />
            </Stack>
            : <InvalidMechanic onRemove={() => setMechanic("cascade", undefined)} />
    ) : <StartingValues
        mechanic="cascade"
        label="Cascade starting preset"
        options={PRESETS.cascade}
        value={presets.cascade}
        onChange={(preset) => setPreset("cascade", preset)}
        addLabel="Add cascade"
        onAdd={() => setMechanic("cascade", featureChainPreset("cascade", symbols, presets.cascade))}
    />;

    const respinsPanel = present("respins") ? (
        isRespins(respins)
            ? <Stack gap="md">
                <FieldGrid>
                    <Select
                        label="Respin trigger symbol"
                        data={symbols}
                        value={respins.trigger.symbolId}
                        onChange={(value) => setMechanic("respins", {...respins, trigger: {...respins.trigger, symbolId: value ?? ""}})}
                    />
                    <NumberInput
                        label="Respin trigger count"
                        min={1}
                        value={respins.trigger.minimumCount}
                        onChange={(value) => setMechanic("respins", {...respins, trigger: {...respins.trigger, minimumCount: Number(value)}})}
                    />
                    <NumberInput
                        label="Respin grant"
                        min={1}
                        value={respins.grant}
                        onChange={(value) => setMechanic("respins", {...respins, grant: Number(value)})}
                    />
                    <NumberInput
                        label="Maximum executed respins"
                        min={1}
                        value={respins.maxRespins}
                        onChange={(value) => setMechanic("respins", {...respins, maxRespins: Number(value)})}
                    />
                    <Select
                        label="Respin retrigger"
                        data={[
                            {value: "none", label: "Do not retrigger"},
                            {value: "reset", label: "Reset on a new trigger"},
                        ]}
                        value={respins.retrigger}
                        onChange={(value) => setMechanic("respins", {...respins, retrigger: value === "reset" ? "reset" : "none"})}
                    />
                </FieldGrid>
                <RemoveMechanic label="respins" onRemove={() => setMechanic("respins", undefined)} />
            </Stack>
            : <InvalidMechanic onRemove={() => setMechanic("respins", undefined)} />
    ) : <StartingValues
        mechanic="respins"
        label="Respin starting preset"
        options={PRESETS.respins}
        value={presets.respins}
        onChange={(preset) => setPreset("respins", preset)}
        addLabel="Add respins"
        onAdd={() => setMechanic("respins", featureChainPreset("respins", symbols, presets.respins))}
    />;

    const collectionPanel = present("collection") ? (
        isCollection(collection)
            ? <Stack gap="md">
                <FieldGrid>
                    <Select
                        label="Collection symbol"
                        data={symbols}
                        value={collection.symbolId}
                        onChange={(value) => setMechanic("collection", {...collection, symbolId: value ?? ""})}
                    />
                    <Select
                        label="Collection reset"
                        data={[
                            {value: "zero", label: "Reset to zero"},
                            {value: "subtract-threshold", label: "Subtract the threshold"},
                        ]}
                        value={collection.reset}
                        onChange={(value) => setMechanic("collection", {...collection, reset: value === "subtract-threshold" ? "subtract-threshold" : "zero"})}
                    />
                    <NumberInput
                        label="Collection contribution"
                        min={1}
                        value={collection.contribution}
                        onChange={(value) => setMechanic("collection", {...collection, contribution: Number(value)})}
                    />
                    <NumberInput
                        label="Collection threshold"
                        min={1}
                        value={collection.threshold}
                        onChange={(value) => setMechanic("collection", {...collection, threshold: Number(value)})}
                    />
                    <NumberInput
                        label="Collection cap"
                        min={1}
                        value={collection.cap}
                        onChange={(value) => setMechanic("collection", {...collection, cap: Number(value)})}
                    />
                    <NumberInput
                        label="Collection payout"
                        min={0}
                        value={collection.payout}
                        onChange={(value) => setMechanic("collection", {...collection, payout: Number(value)})}
                    />
                </FieldGrid>
                <div className="studio-mechanic-counter">
                    <Group justify="space-between">
                        <Text size="xs" fw={600}>Counter</Text>
                        <Text size="xs" c="dimmed">{collection.contribution} of {collection.threshold} per symbol</Text>
                    </Group>
                    <Progress
                        value={Math.min(100, collection.threshold > 0 ? (collection.contribution / collection.threshold) * 100 : 0)}
                        size="sm"
                        aria-label="Collection counter example"
                    />
                </div>
                <RemoveMechanic label="collection" onRemove={() => setMechanic("collection", undefined)} />
            </Stack>
            : <InvalidMechanic onRemove={() => setMechanic("collection", undefined)} />
    ) : <StartingValues
        mechanic="collection"
        label="Collection starting preset"
        options={PRESETS.collection}
        value={presets.collection}
        onChange={(preset) => setPreset("collection", preset)}
        addLabel="Add collection"
        onAdd={() => setMechanic("collection", featureChainPreset("collection", symbols, presets.collection))}
    />;

    const lockPanel = present("lock-and-spin") ? (
        isLockAndSpin(lock)
            ? <Stack gap="md">
                <FieldGrid>
                    <NumberInput
                        label="Lock & Spin minimum count"
                        min={1}
                        value={lock.minimumCount}
                        onChange={(value) => setMechanic("lockAndSpin", {...lock, minimumCount: Number(value)})}
                    />
                    <NumberInput
                        label="Initial and reset respins"
                        min={1}
                        value={lock.initialRespins}
                        onChange={(value) => setMechanic("lockAndSpin", {...lock, initialRespins: Number(value)})}
                    />
                    <Switch
                        label="Values are entry bet multiples"
                        checked={lock.payout.amountsAreBetMultiples}
                        onChange={(event) => setMechanic("lockAndSpin", {...lock, payout: {...lock.payout, amountsAreBetMultiples: event.currentTarget.checked}})}
                    />
                </FieldGrid>
                <div>
                    <Text size="xs" fw={700} c="dimmed" className="studio-mechanic-label">Symbol values</Text>
                    <div className="studio-mechanic-effect-list">
                        {symbols.map((symbol) => {
                            const effect = lock.symbolEffects[symbol];
                            return (
                                <div className="studio-mechanic-effect-row" key={symbol}>
                                    <Badge variant="light" color="gray">{symbol}</Badge>
                                    <Select
                                        aria-label={`${symbol} Lock & Spin effect`}
                                        data={[
                                            {value: "none", label: "Not collectible"},
                                            {value: "value", label: "Value"},
                                            {value: "multiplier", label: "Multiplier"},
                                        ]}
                                        value={effect?.kind ?? "none"}
                                        onChange={(kind) => {
                                            const effects = {...lock.symbolEffects};
                                            if (kind === "none") Reflect.deleteProperty(effects, symbol);
                                            else effects[symbol] = kind === "multiplier" ? {kind, factor: 1} : {kind: "value", amount: 1};
                                            setMechanic("lockAndSpin", {...lock, symbolEffects: effects});
                                        }}
                                    />
                                    {effect !== undefined && (
                                        <NumberInput
                                            aria-label={`${symbol} effect amount`}
                                            min={0}
                                            value={effect.kind === "value" ? effect.amount : effect.factor}
                                            onChange={(value) => setMechanic("lockAndSpin", {
                                                ...lock,
                                                symbolEffects: {
                                                    ...lock.symbolEffects,
                                                    [symbol]: effect.kind === "value" ? {kind: "value", amount: Number(value)} : {kind: "multiplier", factor: Number(value)},
                                                },
                                            })}
                                        />
                                    )}
                                </div>
                            );
                        })}
                    </div>
                </div>
                <RemoveMechanic label="Lock & Spin" onRemove={() => setMechanic("lockAndSpin", undefined)} />
            </Stack>
            : <InvalidMechanic onRemove={() => setMechanic("lockAndSpin", undefined)} />
    ) : <StartingValues
        mechanic="lock-and-spin"
        label="Lock & Spin starting preset"
        options={PRESETS["lock-and-spin"]}
        value={presets["lock-and-spin"]}
        onChange={(preset) => setPreset("lock-and-spin", preset)}
        addLabel="Add Lock & Spin"
        onAdd={() => setMechanic("lockAndSpin", lockAndSpinPreset(symbols, presets["lock-and-spin"]))}
    />;

    const jackpotPanel = present("jackpot") ? (
        isJackpot(jackpot)
            ? <Stack gap="md">
                <FieldGrid>
                    <TextInput
                        label="Jackpot pool id"
                        value={jackpot.pool.id}
                        onChange={(event) => setMechanic("jackpot", {...jackpot, pool: {...jackpot.pool, id: event.currentTarget.value}})}
                    />
                    <Select
                        label="Jackpot pool type"
                        data={[
                            {value: "fixed", label: "Fixed amount"},
                            {value: "accumulating", label: "Accumulating seed"},
                        ]}
                        value={jackpot.pool.type}
                        onChange={(value) => setMechanic("jackpot", {
                            ...jackpot,
                            pool: value === "accumulating"
                                ? {id: jackpot.pool.id, type: "accumulating", seedValue: 10}
                                : {id: jackpot.pool.id, type: "fixed", amount: 10},
                        })}
                    />
                    <NumberInput
                        label="Jackpot amount or seed"
                        min={0}
                        value={jackpot.pool.type === "fixed" ? jackpot.pool.amount : jackpot.pool.seedValue}
                        onChange={(value) => setMechanic("jackpot", {
                            ...jackpot,
                            pool: jackpot.pool.type === "fixed"
                                ? {...jackpot.pool, amount: Number(value)}
                                : {...jackpot.pool, seedValue: Number(value)},
                        })}
                    />
                    <NumberInput
                        label="Jackpot contribution fraction"
                        min={0}
                        max={1}
                        step={0.001}
                        value={jackpot.contribution.percentage}
                        onChange={(value) => setMechanic("jackpot", {...jackpot, contribution: {type: "percentage", percentage: Number(value)}})}
                    />
                    <Select
                        label="Jackpot trigger symbol"
                        data={symbols}
                        value={jackpot.trigger.symbolId}
                        onChange={(value) => setMechanic("jackpot", {...jackpot, trigger: {...jackpot.trigger, symbolId: value ?? ""}})}
                    />
                    <NumberInput
                        label="Jackpot minimum count"
                        min={1}
                        value={jackpot.trigger.minimumCount}
                        onChange={(value) => setMechanic("jackpot", {...jackpot, trigger: {...jackpot.trigger, minimumCount: Number(value)}})}
                    />
                </FieldGrid>
                <RemoveMechanic label="jackpot" onRemove={() => setMechanic("jackpot", undefined)} />
            </Stack>
            : <InvalidMechanic onRemove={() => setMechanic("jackpot", undefined)} />
    ) : <StartingValues
        mechanic="jackpot"
        label="Jackpot starting preset"
        options={PRESETS.jackpot}
        value={presets.jackpot}
        onChange={(preset) => setPreset("jackpot", preset)}
        addLabel="Add jackpot"
        onAdd={() => setMechanic("jackpot", jackpotPreset(symbols, presets.jackpot))}
    />;

    const panels: Record<MechanicId, ReactNode> = {
        "free-games": freeGames,
        cascade: cascadePanel,
        respins: respinsPanel,
        collection: collectionPanel,
        "lock-and-spin": lockPanel,
        jackpot: jackpotPanel,
        "weighted-bonus": mechanics.weightedBonus !== undefined && !isWeightedBonus(mechanics.weightedBonus)
            ? <InvalidMechanic onRemove={() => setMechanic("weightedBonus", undefined)} />
            : <WeightedBonusEditor
                value={isWeightedBonus(mechanics.weightedBonus) ? mechanics.weightedBonus : undefined}
                symbols={symbols}
                setValue={(value) => setMechanic("weightedBonus", value)}
            />,
        "wild-modifiers": mechanics.modifiers !== undefined && !isScreenModifiers(mechanics.modifiers)
            ? <InvalidMechanic onRemove={() => setMechanic("modifiers", undefined)} />
            : <WildModifiersEditor
                value={isScreenModifiers(mechanics.modifiers) ? mechanics.modifiers : undefined}
                symbols={symbols}
                wilds={wilds}
                reels={reels}
                setValue={(value) => setMechanic("modifiers", value)}
            />,
    };

    return (
        <Tabs
            orientation="vertical"
            value={active}
            onChange={(value) => setActive((value as MechanicId | null) ?? "free-games")}
            className="studio-mechanics-tabs"
        >
            <Tabs.List className="studio-mechanics-rail" aria-label="Mechanics">
                {MECHANICS.map((mechanic) => (
                    <Tabs.Tab
                        key={mechanic.id}
                        value={mechanic.id}
                        className="studio-mechanic-nav"
                        leftSection={<span className="studio-mechanic-nav-icon">{mechanic.icon}</span>}
                    >
                        <span className="studio-mechanic-nav-text">
                            <span className="studio-mechanic-nav-title">{mechanic.title}</span>
                            <span className="studio-mechanic-nav-status" data-added={present(mechanic.id)}>
                                {present(mechanic.id) ? "Added" : "Not added"}
                            </span>
                        </span>
                    </Tabs.Tab>
                ))}
            </Tabs.List>
            {MECHANICS.map((mechanic) => (
                <Tabs.Panel key={mechanic.id} value={mechanic.id} className="studio-mechanics-panel">
                    <section className="studio-mechanic-editor" aria-label={mechanic.title}>
                        <Group justify="space-between" align="flex-start" gap="md" wrap="wrap">
                            <Group gap="sm" align="flex-start" wrap="nowrap">
                                <span className="studio-mechanic-editor-icon">{mechanic.icon}</span>
                                <div>
                                    <Text fw={700} size="lg">{mechanic.title}</Text>
                                    <Text size="sm" c="dimmed">{mechanic.description}</Text>
                                </div>
                            </Group>
                            <Badge variant="light" color={present(mechanic.id) ? "teal" : "gray"}>
                                {present(mechanic.id) ? "Added" : "Not added"}
                            </Badge>
                        </Group>
                        <div className="studio-mechanic-flow" aria-label="How this mechanic works">
                            {mechanic.flow.map((step, index) => (
                                <span key={step} className="studio-mechanic-flow-part">
                                    <span className="studio-mechanic-flow-node">{step}</span>
                                    {index < mechanic.flow.length - 1 && <span className="studio-mechanic-flow-arrow" aria-hidden="true">→</span>}
                                </span>
                            ))}
                        </div>
                        <div className="studio-mechanic-body">{panels[mechanic.id]}</div>
                    </section>
                </Tabs.Panel>
            ))}
        </Tabs>
    );
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isCascade(value: unknown): value is {maxCascades: number} {
    return isRecord(value) && typeof value.maxCascades === "number";
}

function isRespins(value: unknown): value is {
    trigger: {symbolId: string; minimumCount: number};
    grant: number;
    maxRespins: number;
    retrigger: "none" | "reset";
} {
    return isRecord(value)
        && isRecord(value.trigger)
        && typeof value.trigger.symbolId === "string"
        && typeof value.trigger.minimumCount === "number"
        && typeof value.grant === "number"
        && typeof value.maxRespins === "number"
        && (value.retrigger === "none" || value.retrigger === "reset");
}

function isCollection(value: unknown): value is {
    symbolId: string;
    contribution: number;
    threshold: number;
    cap: number;
    payout: number;
    reset: "zero" | "subtract-threshold";
} {
    return isRecord(value)
        && typeof value.symbolId === "string"
        && typeof value.contribution === "number"
        && typeof value.threshold === "number"
        && typeof value.cap === "number"
        && typeof value.payout === "number"
        && (value.reset === "zero" || value.reset === "subtract-threshold");
}

function isLockAndSpin(value: unknown): value is GameBlueprintLockAndSpin {
    return isRecord(value)
        && typeof value.minimumCount === "number"
        && typeof value.initialRespins === "number"
        && isRecord(value.payout)
        && typeof value.payout.amountsAreBetMultiples === "boolean"
        && isRecord(value.symbolEffects)
        && Object.values(value.symbolEffects).every((effect) =>
            isRecord(effect) && (effect.kind === "value"
                ? typeof effect.amount === "number"
                : effect.kind === "multiplier" && typeof effect.factor === "number"));
}

function isJackpot(value: unknown): value is GameBlueprintJackpot {
    return isRecord(value)
        && isRecord(value.pool)
        && typeof value.pool.id === "string"
        && (value.pool.type === "fixed" ? typeof value.pool.amount === "number" : value.pool.type === "accumulating" && typeof value.pool.seedValue === "number")
        && isRecord(value.trigger)
        && typeof value.trigger.symbolId === "string"
        && typeof value.trigger.minimumCount === "number"
        && isRecord(value.contribution)
        && typeof value.contribution.percentage === "number";
}

function isWeightedBonus(value: unknown): value is import("@fromstan/pokie-core").WeightedBonus {
    if (!isRecord(value) || !isRecord(value.trigger) || !isRecord(value.feature) || !Array.isArray(value.outcomes)) return false;
    return typeof value.id === "string"
        && typeof value.trigger.symbolId === "string"
        && typeof value.trigger.minimumCount === "number"
        && typeof value.feature.id === "string"
        && typeof value.feature.maxDuration === "number"
        && value.outcomes.every((outcome) => isRecord(outcome)
            && typeof outcome.id === "string"
            && typeof outcome.weight === "number"
            && typeof outcome.payout === "number"
            && typeof outcome.duration === "number"
            && typeof outcome.targetId === "string"
            && (outcome.payoutUnits === "currency" || outcome.payoutUnits === "bet-multiple"));
}

function isScreenModifiers(value: unknown): value is import("@fromstan/pokie-core").ScreenModifiers {
    if (!isRecord(value) || !Array.isArray(value.wilds) || !Array.isArray(value.rules)) return false;
    return value.wilds.every((wild) => isRecord(wild)
        && typeof wild.symbol === "string"
        && (wild.factor === undefined || typeof wild.factor === "number")
        && (wild.substitutes === undefined || (Array.isArray(wild.substitutes) && wild.substitutes.every((symbol) => typeof symbol === "string"))))
        && value.rules.every((rule) => isRecord(rule)
            && typeof rule.id === "string"
            && typeof rule.space === "string"
            && Array.isArray(rule.positions)
            && rule.positions.every((position) => Array.isArray(position) && position.length === 2 && position.every((value) => typeof value === "number"))
            && (rule.type === "transform"
                ? typeof rule.from === "string" && typeof rule.to === "string"
                : typeof rule.symbol === "string"
                    && (rule.type === "expand" || (rule.type === "sticky" && typeof rule.lifetime === "number") || (rule.type === "reel" && Array.isArray(rule.reels)))));
}

