import {ActionIcon, Alert, Badge, Button, Group, NumberInput, Select, Table, Text} from "@mantine/core";
import {IconChartBar, IconListDetails, IconPlus, IconRecycle, IconRefresh, IconTrash} from "@tabler/icons-react";
import {useEffect, useState} from "react";
import {GameBlueprintValidator} from "@fromstan/pokie-core/browser";
import {asStringList} from "../../domain/asStringList";
import {
    clearSymbolWeights,
    removeSymbolWeight,
    replaceSymbolWeights,
    setSymbolWeight,
} from "../../domain/blueprintFormOps";
import {
    equalWholeValue,
    fillMissingWholeValues,
    randomWholeValues,
    wholeNumber,
} from "../../domain/reelValueTools";
import type {BlueprintMutate} from "../../hooks/useBlueprintEditor";
import {useConfirm} from "../../hooks/useConfirm";
import {EmptyState} from "../common/EmptyState";
import {PageSection} from "../common/PageSection";
import {ReelMixBulkModal} from "./ReelMixBulkModal";

function asSymbolWeights(value: unknown): Record<string, number> {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
        return {};
    }
    const result: Record<string, number> = {};
    for (const [symbolId, weight] of Object.entries(value as Record<string, unknown>)) {
        if (typeof weight === "number") {
            result[symbolId] = weight;
        }
    }
    return result;
}

const validator = new GameBlueprintValidator();
function weightError(blueprint: Record<string, unknown>, symbol: string, weight: number | string): string | undefined {
    const issues = validator.validate({...blueprint, symbolWeights: {[symbol]: weight}});
    return issues.some(issue => issue.code === "blueprint-symbolweights-invalid-weight") ? "Weight must be a positive whole number." : undefined;
}

function ExistingWeight({blueprint, symbol, weight, mutate}: {
    blueprint: Record<string, unknown>; symbol: string; weight: number; mutate: BlueprintMutate;
}) {
    const [draft, setDraft] = useState<number | string>(weight);
    const [error, setError] = useState<string>();
    useEffect(() => {
        setDraft(weight);
        setError(undefined);
    }, [weight]);
    return (
        <NumberInput
            aria-label={`${symbol} weight`}
            min={1}
            step={1}
            clampBehavior="none"
            maw={180}
            value={draft}
            error={error}
            onChange={setDraft}
            onBlur={() => {
                const message = weightError(blueprint, symbol, draft);
                setError(message);
                if (message === undefined) mutate(b => setSymbolWeight(b, symbol, draft as number));
            }}
        />
    );
}

function formatShare(weight: number, total: number): string {
    if (!(total > 0) || !Number.isFinite(weight)) return "—";
    const share = (weight / total) * 100;
    return `${share.toFixed(share < 10 ? 1 : 0).replace(/\.0$/, "")}%`;
}

function formatTotal(total: number): string {
    return Number.isInteger(total) ? String(total) : total.toFixed(1);
}

export function SymbolWeightsEditor({blueprint, mutate}: {blueprint: Record<string, unknown>; mutate: BlueprintMutate}) {
    const confirm = useConfirm();
    const weights = asSymbolWeights(blueprint.symbolWeights);
    const symbols = asStringList(blueprint.symbols);
    const wilds = asStringList(blueprint.wilds);
    const scatters = asStringList(blueprint.scatters);
    const allSymbols = Array.from(new Set([...symbols, ...Object.keys(weights)]));
    const entries = allSymbols
        .filter((symbol) => weights[symbol] !== undefined)
        .map((symbol) => [symbol, weights[symbol] as number] as const);
    const total = entries.reduce((sum, [, weight]) => sum + (Number.isFinite(weight) && weight > 0 ? weight : 0), 0);
    const missingSymbols = symbols.filter((symbol) => wholeNumber(weights[symbol]) === 0);
    const reels = typeof blueprint.reels === "number" && Number.isInteger(blueprint.reels) && blueprint.reels > 0 ? blueprint.reels : 5;
    const [newSymbol, setNewSymbol] = useState<string | null>(null);
    const [newWeight, setNewWeight] = useState<number | string>("");
    const [symbolError, setSymbolError] = useState<string>();
    const [newWeightError, setNewWeightError] = useState<string>();
    const [outcome, setOutcome] = useState<string>();
    const [bulkOpened, setBulkOpened] = useState(false);

    const replaceWeights = (next: Record<string, number>, message: string): void => {
        mutate((draft) => replaceSymbolWeights(draft, next));
        setOutcome(message);
        setNewSymbol(null);
        setNewWeight("");
        setSymbolError(undefined);
        setNewWeightError(undefined);
    };

    const addMissing = (): void => {
        if (missingSymbols.length === 0) return;
        const next = fillMissingWholeValues(weights, symbols, 1);
        replaceWeights(next, `Added weight 1 for ${missingSymbols.join(", ")}.`);
    };

    const equalize = (): void => {
        if (allSymbols.length === 0) return;
        const value = equalWholeValue(allSymbols, weights);
        replaceWeights(Object.fromEntries(allSymbols.map((symbol) => [symbol, value])), `Every symbol now has weight ${value}.`);
    };

    const randomize = (): void => {
        if (allSymbols.length === 0) return;
        const next = randomWholeValues(allSymbols, 5, weights);
        replaceWeights(next, "Symbol weights were randomized in the draft.");
    };

    const clearAll = (): void => {
        if (entries.length === 0) return;
        confirm("Clear every symbol weight? The Symbol weights source stays selected with an empty table.", () => {
            mutate((draft) => clearSymbolWeights(draft));
            setOutcome("All symbol weights were cleared.");
            setNewSymbol(null);
            setNewWeight("");
            setSymbolError(undefined);
            setNewWeightError(undefined);
        });
    };

    const roleFor = (symbol: string): "Wild" | "Scatter" | undefined =>
        wilds.includes(symbol) ? "Wild" : scatters.includes(symbol) ? "Scatter" : undefined;

    return (
        <PageSection legend="Symbol weights">
            <div className="studio-reel-generated-guide">
                <div className="studio-reel-flow" aria-hidden="true">
                    <span className="studio-reel-flow-node">
                        <IconChartBar size={14} stroke={1.7} /> {entries.length} weighted symbol{entries.length === 1 ? "" : "s"}
                    </span>
                    <span className="studio-reel-flow-arrow">→</span>
                    <span className="studio-reel-flow-node">
                        {total > 0 ? `${formatTotal(total)} stop${total === 1 ? "" : "s"} / reel` : "No weights yet"}
                    </span>
                    <span className="studio-reel-flow-arrow">→</span>
                    <span className="studio-reel-flow-node">
                        <IconRecycle size={14} stroke={1.7} /> {reels} generated strip{reels === 1 ? "" : "s"}
                    </span>
                </div>
                <Text size="xs" c="dimmed">
                    Every reel shares this table. A weight is how many stops that symbol contributes to each reel, so the
                    total becomes the strip length; higher weight means the symbol lands more often. The engine shuffles the
                    stops deterministically for each reel.
                </Text>
            </div>
            {missingSymbols.length > 0 && (
                <Alert color="yellow" variant="light" mb="sm" title="Some symbols still have no weight" data-pokie-symbol-weights-missing="true">
                    <Text size="sm">
                        {missingSymbols.join(", ")} {missingSymbols.length === 1 ? "has" : "have"} no positive weight yet, so{" "}
                        {missingSymbols.length === 1 ? "it" : "they"} can never land. Use <strong>Add missing</strong> to give{" "}
                        {missingSymbols.length === 1 ? "it" : "them"} weight 1, or edit the table below.
                    </Text>
                </Alert>
            )}
            <div className="studio-reel-tools studio-reel-weight-tools" data-pokie-symbol-weights-tools="true">
                <div className="studio-reel-tool-group">
                    <Text size="xs" fw={700} c="dimmed" tt="uppercase" className="studio-reel-tool-label">Shape the mix</Text>
                    <Group gap="xs" wrap="wrap">
                        <Button
                            size="xs"
                            variant="default"
                            leftSection={<IconPlus size={14} stroke={1.8} aria-hidden="true" />}
                            disabled={missingSymbols.length === 0}
                            title={missingSymbols.length === 0 ? "Every configured symbol already has a weight." : `Add weight 1 for: ${missingSymbols.join(", ")}.`}
                            onClick={addMissing}
                            data-pokie-symbol-weights-add-missing="true"
                        >
                            Add missing
                        </Button>
                        <Button
                            size="xs"
                            variant="default"
                            disabled={allSymbols.length === 0}
                            title="Give every symbol the same whole-number weight, keeping the approximate total."
                            onClick={equalize}
                            data-pokie-symbol-weights-equalize="true"
                        >
                            Equal weights
                        </Button>
                        <Button
                            size="xs"
                            variant="default"
                            leftSection={<IconRefresh size={14} stroke={1.8} aria-hidden="true" />}
                            disabled={allSymbols.length === 0}
                            title="Replace every weight with a random whole number from 1 to 5."
                            onClick={randomize}
                            data-pokie-symbol-weights-randomize="true"
                        >
                            Randomize weights
                        </Button>
                        <Button
                            size="xs"
                            variant="default"
                            leftSection={<IconListDetails size={14} stroke={1.8} aria-hidden="true" />}
                            disabled={allSymbols.length === 0}
                            onClick={() => setBulkOpened(true)}
                            data-pokie-symbol-weights-bulk="true"
                        >
                            Bulk fill…
                        </Button>
                        <Button
                            size="xs"
                            variant="subtle"
                            color="red"
                            disabled={entries.length === 0}
                            onClick={clearAll}
                            data-pokie-symbol-weights-clear="true"
                        >
                            Clear
                        </Button>
                    </Group>
                    <Text size="xs" c="dimmed">
                        Fill missing symbols, balance shares, randomize the whole mix, or open the bulk builder for a target strip length.
                    </Text>
                </div>
            </div>
            {entries.length === 0 ? (
                <EmptyState message="No symbol weights yet. Add the first weight below, or use Add missing or Randomize weights." />
            ) : (
                <>
                    <div className="studio-reel-weight-overview">
                        <div className="studio-reel-weight-stack" aria-hidden="true">
                            {entries.map(([symbolId, weight], index) => (
                                <span
                                    key={symbolId}
                                    className={`studio-reel-weight-segment segment-${index % 5}`}
                                    style={{flexGrow: Math.max(0.01, weight)}}
                                    title={`${symbolId}: ${formatShare(weight, total)}`}
                                />
                            ))}
                        </div>
                        <div className="studio-reel-weight-legend">
                            {entries.map(([symbolId, weight], index) => (
                                <span key={symbolId}>
                                    <i className={`studio-reel-weight-swatch segment-${index % 5}`} />
                                    {symbolId} <strong>{formatShare(weight, total)}</strong>
                                </span>
                            ))}
                        </div>
                    </div>
                    <Table.ScrollContainer minWidth={420}>
                        <Table>
                            <Table.Thead>
                                <Table.Tr>
                                    <Table.Th>Symbol</Table.Th>
                                    <Table.Th>Weight</Table.Th>
                                    <Table.Th>Share</Table.Th>
                                    <Table.Th />
                                </Table.Tr>
                            </Table.Thead>
                            <Table.Tbody>
                                {entries.map(([symbolId, weight]) => {
                                    const role = roleFor(symbolId);
                                    const roleClass = role === "Wild" ? " is-wild" : role === "Scatter" ? " is-scatter" : "";
                                    return (
                                        <Table.Tr key={symbolId}>
                                            <Table.Td>
                                                <Group gap={6} wrap="nowrap">
                                                    <span className={`studio-reel-token studio-reel-count-symbol${roleClass}`}>{symbolId}</span>
                                                    {role !== undefined && (
                                                        <Badge size="xs" variant="light" color={role === "Wild" ? "grape" : "orange"} tt="none">
                                                            {role}
                                                        </Badge>
                                                    )}
                                                </Group>
                                            </Table.Td>
                                            <Table.Td>
                                                <ExistingWeight blueprint={blueprint} symbol={symbolId} weight={weight} mutate={mutate} />
                                            </Table.Td>
                                            <Table.Td>
                                                <div className="studio-reel-weight-share">
                                                    <Text size="sm" c="dimmed">{formatShare(weight, total)}</Text>
                                                    <div className="studio-reel-weight-bar" aria-hidden="true">
                                                        <span style={{width: `${total > 0 && weight > 0 ? Math.max(2, (weight / total) * 100) : 0}%`}} />
                                                    </div>
                                                </div>
                                            </Table.Td>
                                            <Table.Td>
                                                <ActionIcon variant="subtle" color="red" aria-label={`Remove ${symbolId} weight`} onClick={() => mutate((b) => removeSymbolWeight(b, symbolId))}>
                                                    <IconTrash size={16} />
                                                </ActionIcon>
                                            </Table.Td>
                                        </Table.Tr>
                                    );
                                })}
                            </Table.Tbody>
                        </Table>
                    </Table.ScrollContainer>
                </>
            )}
            <div className="studio-reel-add-row">
                <Text size="xs" fw={700} c="dimmed" tt="uppercase" mb={6} className="studio-reel-tool-label">
                    Add or update a weight
                </Text>
                <Group gap="xs" align="flex-end" wrap="wrap">
                    <Select
                        aria-label="Symbol"
                        placeholder="Symbol"
                        searchable
                        data={symbols}
                        value={newSymbol}
                        error={symbolError}
                        onChange={value => {
                            setNewSymbol(value);
                            if (value !== null) {
                                const existing = weights[value];
                                if (existing !== undefined) setNewWeight(existing);
                                else if (newWeight === "") setNewWeight(1);
                            }
                            setSymbolError(undefined);
                            setOutcome(undefined);
                        }}
                    />
                    <NumberInput
                        aria-label="Weight"
                        placeholder="Weight"
                        min={1}
                        step={1}
                        clampBehavior="none"
                        value={newWeight}
                        error={newWeightError}
                        onChange={value => {
                            setNewWeight(value);
                            setNewWeightError(undefined);
                            setOutcome(undefined);
                        }}
                    />
                    <Button
                        variant="default"
                        onClick={() => {
                            const selectionError = newSymbol === null || !symbols.includes(newSymbol) ? "Choose a symbol before adding a weight." : undefined;
                            const valueError = weightError(blueprint, newSymbol ?? "", newWeight);
                            setSymbolError(selectionError);
                            setNewWeightError(valueError);
                            setOutcome(undefined);
                            if (selectionError !== undefined || valueError !== undefined || newSymbol === null) return;
                            mutate((b) => setSymbolWeight(b, newSymbol, newWeight as number));
                            setOutcome(`${newSymbol} weight ${weights[newSymbol] === undefined ? "added to" : "updated in"} the draft.`);
                            setNewSymbol(null);
                            setNewWeight("");
                        }}
                    >
                        {newSymbol !== null && weights[newSymbol] !== undefined ? "Update weight" : "Add weight"}
                    </Button>
                </Group>
                <Text size="xs" c="dimmed" mt={6}>
                    Pick any configured symbol. An existing weight opens with its current value so you can edit it in place.
                </Text>
            </div>
            {outcome !== undefined && <Text role="status" size="sm" mt="xs">{outcome}</Text>}
            <ReelMixBulkModal
                opened={bulkOpened}
                onClose={() => setBulkOpened(false)}
                title="Bulk fill symbol weights"
                description="Fill every symbol with one weight, or redistribute the mix evenly or proportionally to a target total weight. The total becomes the length of every generated reel."
                symbols={allSymbols}
                initialValues={Object.fromEntries(allSymbols.map((symbol) => [symbol, wholeNumber(weights[symbol])]))}
                mode="weights"
                onApply={(values) => {
                    const next: Record<string, number> = {};
                    for (const [symbol, value] of Object.entries(values)) {
                        const weight = wholeNumber(value);
                        if (weight > 0) next[symbol] = weight;
                    }
                    replaceWeights(next, "Symbol weights were updated from the bulk builder.");
                }}
            />
        </PageSection>
    );
}
