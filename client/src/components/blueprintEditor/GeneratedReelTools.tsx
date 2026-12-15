import {Button, Group, Modal, NumberInput, Text} from "@mantine/core";
import {IconListDetails, IconPlus, IconRefresh, IconTrash} from "@tabler/icons-react";
import {useEffect, useState} from "react";
import {
    getReelStripGenerationSourceMode,
    removeReelStripGenerationSymbolCount,
    removeReelStripGenerationSymbolWeight,
    setReelStripGenerationSeed,
    setReelStripGenerationSymbolCount,
    setReelStripGenerationSymbolWeight,
    type ReelStripGenerationSourceMode,
} from "../../domain/blueprintFormOps";
import type {BlueprintMutate} from "../../hooks/useBlueprintEditor";
import {useConfirm} from "../../hooks/useConfirm";
import {ReelSymbolTokens} from "./ReelSymbolTokens";

function asRecord(value: unknown): Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function countValue(value: unknown): number {
    const number = typeof value === "number" ? value : Number(value);
    return Number.isInteger(number) && number > 0 ? number : 0;
}

function sourceValues(entry: Record<string, unknown>, mode: ReelStripGenerationSourceMode): Record<string, number> {
    const source = asRecord(mode === "symbolCounts" ? entry.symbolCounts : entry.symbolWeights);
    return Object.fromEntries(
        Object.entries(source).filter(([, value]) => typeof value === "number" && Number.isFinite(value)),
    ) as Record<string, number>;
}

function setSourceValue(
    blueprint: Record<string, unknown>,
    reelIndex: number,
    mode: ReelStripGenerationSourceMode,
    symbolId: string,
    value: number,
): void {
    if (mode === "symbolCounts") setReelStripGenerationSymbolCount(blueprint, reelIndex, symbolId, value);
    else setReelStripGenerationSymbolWeight(blueprint, reelIndex, symbolId, value);
}

function removeSourceValue(
    blueprint: Record<string, unknown>,
    reelIndex: number,
    mode: ReelStripGenerationSourceMode,
    symbolId: string,
): void {
    if (mode === "symbolCounts") removeReelStripGenerationSymbolCount(blueprint, reelIndex, symbolId);
    else removeReelStripGenerationSymbolWeight(blueprint, reelIndex, symbolId);
}

function sourceModeLabel(mode: ReelStripGenerationSourceMode): string {
    return mode === "symbolCounts" ? "counts" : "weights";
}

function distributeEvenly(symbols: readonly string[], target: number): Record<string, number> {
    if (symbols.length === 0) return {};
    const total = Math.max(0, Math.floor(target));
    const base = Math.floor(total / symbols.length);
    const remainder = total % symbols.length;
    return Object.fromEntries(symbols.map((symbol, index) => [symbol, base + (index < remainder ? 1 : 0)]));
}

function scaleProportionally(symbols: readonly string[], current: Record<string, number>, target: number): Record<string, number> {
    const total = Math.max(0, Math.floor(target));
    if (total === 0) return Object.fromEntries(symbols.map((symbol) => [symbol, 0]));
    const positive = symbols.filter((symbol) => countValue(current[symbol]) > 0);
    if (positive.length === 0) return distributeEvenly(symbols, total);
    const currentTotal = positive.reduce((sum, symbol) => sum + countValue(current[symbol]), 0);
    const raw = positive.map((symbol) => ({symbol, value: (countValue(current[symbol]) / currentTotal) * total}));
    const next: Record<string, number> = Object.fromEntries(symbols.map((symbol) => [symbol, 0]));
    let assigned = 0;
    for (const {symbol, value} of raw) {
        const floored = Math.floor(value);
        next[symbol] = floored;
        assigned += floored;
    }
    const remaining = total - assigned;
    const order = [...raw].sort((left, right) => (right.value - Math.floor(right.value)) - (left.value - Math.floor(left.value)) || symbols.indexOf(left.symbol) - symbols.indexOf(right.symbol));
    for (let index = 0; index < remaining; index += 1) {
        const entry = order[index % order.length];
        if (entry !== undefined) next[entry.symbol] = (next[entry.symbol] ?? 0) + 1;
    }
    return next;
}

function DistributionPreview({
    symbols,
    values,
    mode,
}: {
    symbols: readonly string[];
    values: Record<string, number>;
    mode: ReelStripGenerationSourceMode;
}) {
    const entries = symbols
        .map((symbol) => [symbol, countValue(values[symbol])] as const)
        .filter(([, value]) => value > 0);
    const total = entries.reduce((sum, [, value]) => sum + value, 0);
    return (
        <div className="studio-reel-weight-overview">
            <Group justify="space-between" align="baseline" gap="xs" mb={6} wrap="wrap">
                <Text fw={600} size="sm">{mode === "symbolCounts" ? "Stop distribution" : "Weight share"}</Text>
                <Text size="xs" c="dimmed">
                    {entries.length} symbol{entries.length === 1 ? "" : "s"} · {total} {mode === "symbolCounts" ? "stop" : "total weight"}{total === 1 ? "" : mode === "symbolCounts" ? "s" : ""}
                </Text>
            </Group>
            {entries.length === 0 ? (
                <Text size="xs" c="dimmed">Set at least one value to see the distribution.</Text>
            ) : (
                <>
                    <div className="studio-reel-weight-stack" aria-hidden="true">
                        {entries.map(([symbolId, value], index) => (
                            <span
                                key={symbolId}
                                className={`studio-reel-weight-segment segment-${index % 5}`}
                                style={{flexGrow: Math.max(0.01, value)}}
                                title={`${symbolId}: ${Math.round((value / total) * 100)}%`}
                            />
                        ))}
                    </div>
                    <div className="studio-reel-weight-legend">
                        {entries.map(([symbolId, value], index) => (
                            <span key={symbolId}>
                                <i className={`studio-reel-weight-swatch segment-${index % 5}`} />
                                {symbolId} <strong>{Math.round((value / total) * 100)}%</strong>
                            </span>
                        ))}
                    </div>
                </>
            )}
        </div>
    );
}

function BulkFillModal({
    opened,
    onClose,
    reelIndex,
    entry,
    symbols,
    mutate,
}: {
    opened: boolean;
    onClose: () => void;
    reelIndex: number;
    entry: Record<string, unknown>;
    symbols: string[];
    mutate: BlueprintMutate;
}) {
    const mode = getReelStripGenerationSourceMode(entry);
    const current = sourceValues(entry, mode);
    const modalSymbols = Array.from(new Set([...symbols, ...Object.keys(current)]));
    const modalSymbolKey = modalSymbols.join("\u0000");
    const [draft, setDraft] = useState<Record<string, number | string>>({});
    const [fillValue, setFillValue] = useState<number | string>(1);
    const [target, setTarget] = useState<number | string>(mode === "symbolCounts" ? 10 : 10);
    const label = mode === "symbolCounts" ? "count" : "weight";

    useEffect(() => {
        if (!opened) return;
        setDraft(Object.fromEntries(modalSymbols.map((symbol) => [symbol, countValue(current[symbol])])));
        setFillValue(1);
        const currentTotal = modalSymbols.reduce((sum, symbol) => sum + countValue(current[symbol]), 0);
        setTarget(currentTotal > 0 ? currentTotal : Math.max(10, modalSymbols.length * 2));
        // Reset from the current authored source whenever the modal opens.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [opened, reelIndex, mode, modalSymbolKey]);

    const numericDraft = Object.fromEntries(modalSymbols.map((symbol) => [symbol, countValue(draft[symbol])]));
    const fillAll = (): void => {
        const value = countValue(fillValue);
        setDraft(Object.fromEntries(modalSymbols.map((symbol) => [symbol, value])));
    };
    const spread = (): void => {
        setDraft(distributeEvenly(modalSymbols, countValue(target)));
    };
    const scale = (): void => {
        const next = scaleProportionally(modalSymbols, numericDraft, countValue(target));
        setDraft(Object.fromEntries(Object.entries(next).map(([symbol, value]) => [symbol, value])));
    };
    const apply = (): void => {
        mutate((blueprint) => {
            for (const symbol of modalSymbols) {
                const value = countValue(draft[symbol]);
                if (value > 0) setSourceValue(blueprint, reelIndex, mode, symbol, value);
                else removeSourceValue(blueprint, reelIndex, mode, symbol);
            }
        });
        onClose();
    };

    return (
        <Modal opened={opened} onClose={onClose} title={`Bulk fill ${label}s for Reel ${reelIndex + 1}`} size="lg" centered>
            <Text size="sm" c="dimmed" mb="sm">
                Fill every symbol with one value, or redistribute the mix evenly or proportionally to a target
                {mode === "symbolCounts" ? " length." : " total weight."}
            </Text>
            <div className="studio-reel-bulk-grid">
                <div className="studio-reel-bulk-block">
                    <Text fw={600} size="sm">Uniform fill</Text>
                    <Group gap="xs" align="flex-end" wrap="wrap">
                        <NumberInput
                            aria-label={`Fill every symbol with ${label}`}
                            label={mode === "symbolCounts" ? "Count" : "Weight"}
                            min={0}
                            step={1}
                            value={fillValue}
                            onChange={setFillValue}
                            w={110}
                        />
                        <Button variant="default" onClick={fillAll}>Fill all</Button>
                        <Button variant="default" onClick={() => { setFillValue(1); setDraft(Object.fromEntries(modalSymbols.map((symbol) => [symbol, 1]))); }}>Set 1 each</Button>
                        <Button variant="default" onClick={() => { setFillValue(2); setDraft(Object.fromEntries(modalSymbols.map((symbol) => [symbol, 2]))); }}>Set 2 each</Button>
                    </Group>
                </div>
                <div className="studio-reel-bulk-block">
                    <Text fw={600} size="sm">{mode === "symbolCounts" ? "Target length" : "Target total weight"}</Text>
                    <Group gap="xs" align="flex-end" wrap="wrap">
                        <NumberInput
                            aria-label={mode === "symbolCounts" ? "Target length" : "Target total weight"}
                            label={mode === "symbolCounts" ? "Length" : "Total weight"}
                            min={0}
                            step={1}
                            value={target}
                            onChange={setTarget}
                            w={130}
                        />
                        <Button variant="default" onClick={spread}>Spread evenly</Button>
                        <Button variant="default" onClick={scale}>Scale current</Button>
                    </Group>
                </div>
            </div>
            <Text fw={600} size="sm" mt="md" mb="xs">Per-symbol {label}s</Text>
            <div className="studio-reel-counts-grid">
                {modalSymbols.map((symbol) => (
                    <div key={symbol} className="studio-reel-count-row">
                        <span className="studio-reel-count-symbol studio-reel-token">{symbol}</span>
                        <NumberInput
                            aria-label={`${symbol} bulk ${label}`}
                            min={0}
                            step={1}
                            clampBehavior="none"
                            value={draft[symbol] ?? 0}
                            onChange={(value) => setDraft((currentDraft) => ({...currentDraft, [symbol]: value}))}
                        />
                    </div>
                ))}
            </div>
            <div className="studio-reel-counts-preview">
                <DistributionPreview symbols={modalSymbols} values={numericDraft} mode={mode} />
                {mode === "symbolCounts" && (
                    <div className="studio-reel-bulk-preview-tokens">
                        <Text size="xs" c="dimmed" mb={6}>Counts preview · generation order is decided by the seed</Text>
                        <ReelSymbolTokens
                            symbols={modalSymbols.flatMap((symbol) => Array.from({length: countValue(numericDraft[symbol])}, () => symbol))}
                            max={48}
                            emptyLabel="Set at least one count to see the planned stops."
                        />
                    </div>
                )}
            </div>
            <Group justify="flex-end" gap="xs" mt="md">
                <Button variant="default" onClick={onClose}>Cancel</Button>
                <Button onClick={apply}>Apply {label}s</Button>
            </Group>
        </Modal>
    );
}

export function GeneratedReelTools({
    reelIndex,
    entry,
    symbols,
    mutate,
}: {
    reelIndex: number;
    entry: Record<string, unknown>;
    symbols: string[];
    mutate: BlueprintMutate;
}) {
    const confirm = useConfirm();
    const mode = getReelStripGenerationSourceMode(entry);
    const current = sourceValues(entry, mode);
    const toolSymbols = Array.from(new Set([...symbols, ...Object.keys(current)]));
    const label = sourceModeLabel(mode);
    const [bulkOpened, setBulkOpened] = useState(false);
    const hasCurrent = toolSymbols.some((symbol) => countValue(current[symbol]) > 0);
    const hasMissing = symbols.some((symbol) => countValue(current[symbol]) === 0);
    const seed = typeof entry.seed === "number" ? entry.seed : undefined;

    const addMissing = (): void => {
        mutate((blueprint) => {
            for (const symbol of symbols) {
                if (countValue(current[symbol]) === 0) setSourceValue(blueprint, reelIndex, mode, symbol, 1);
            }
        });
    };
    const doubleCounts = (): void => {
        mutate((blueprint) => {
            for (const symbol of toolSymbols) {
                const value = countValue(current[symbol]);
                if (value > 0) setSourceValue(blueprint, reelIndex, mode, symbol, value * 2);
            }
        });
    };
    const equalizeWeights = (): void => {
        mutate((blueprint) => {
            for (const symbol of toolSymbols) setSourceValue(blueprint, reelIndex, mode, symbol, 1);
        });
    };
    const randomize = (): void => {
        if (toolSymbols.length === 0) return;
        let next: Record<string, number> = {};
        for (let attempt = 0; attempt < 10; attempt += 1) {
            const candidate = Object.fromEntries(toolSymbols.map((symbol) => [symbol, mode === "symbolCounts" ? 1 + Math.floor(Math.random() * 4) : 1 + Math.floor(Math.random() * 5)]));
            const unchanged = toolSymbols.every((symbol) => countValue(current[symbol]) === candidate[symbol]);
            next = candidate;
            if (!unchanged) break;
        }
        mutate((blueprint) => {
            for (const [symbol, value] of Object.entries(next)) setSourceValue(blueprint, reelIndex, mode, symbol, value);
        });
    };
    const clearAll = (): void => {
        if (toolSymbols.length === 0) return;
        confirm(`Clear every ${label} value from Reel ${reelIndex + 1}?`, () => {
            mutate((blueprint) => {
                for (const symbol of toolSymbols) removeSourceValue(blueprint, reelIndex, mode, symbol);
            });
        });
    };
    const newSeed = (): void => {
        let next = Math.floor(Math.random() * 900_000) + 1000;
        if (seed !== undefined) {
            for (let attempt = 0; attempt < 10 && next === seed; attempt += 1) {
                next = Math.floor(Math.random() * 900_000) + 1000;
            }
            if (next === seed) next = (seed + 1) % 1_000_000;
        }
        mutate((blueprint) => setReelStripGenerationSeed(blueprint, reelIndex, next));
    };

    return (
        <>
            <div className="studio-reel-tools studio-reel-generated-tools">
                <div className="studio-reel-tool-group">
                    <Text size="xs" fw={700} c="dimmed" tt="uppercase" className="studio-reel-tool-label">
                        Fill & arrange {label}
                    </Text>
                    <Group gap="xs" wrap="wrap">
                        <Button
                            size="xs"
                            variant="default"
                            leftSection={<IconPlus size={14} stroke={1.8} aria-hidden="true" />}
                            disabled={symbols.length === 0 || !hasMissing}
                            title={hasMissing ? "Add a value of 1 for each configured symbol that is missing." : "Every configured symbol already has a value."}
                            onClick={addMissing}
                        >
                            Add missing
                        </Button>
                        {mode === "symbolCounts" ? (
                            <Button size="xs" variant="default" disabled={!hasCurrent} onClick={doubleCounts}>
                                Double counts
                            </Button>
                        ) : (
                            <Button size="xs" variant="default" disabled={toolSymbols.length === 0} onClick={equalizeWeights}>
                                Equal weights
                            </Button>
                        )}
                        <Button
                            size="xs"
                            variant="default"
                            leftSection={<IconRefresh size={14} stroke={1.8} aria-hidden="true" />}
                            disabled={toolSymbols.length === 0}
                            onClick={randomize}
                        >
                            Randomize {label}
                        </Button>
                        <Button
                            size="xs"
                            variant="default"
                            leftSection={<IconListDetails size={14} stroke={1.8} aria-hidden="true" />}
                            disabled={toolSymbols.length === 0}
                            onClick={() => setBulkOpened(true)}
                        >
                            Bulk fill…
                        </Button>
                        <Button
                            size="xs"
                            variant="subtle"
                            color="red"
                            leftSection={<IconTrash size={14} stroke={1.8} aria-hidden="true" />}
                            disabled={!hasCurrent}
                            onClick={clearAll}
                        >
                            Clear
                        </Button>
                    </Group>
                    <Text size="xs" c="dimmed">
                        Fill missing symbols, double or equalize, randomize the whole mix, or open the bulk builder for target totals.
                    </Text>
                </div>
                <div className="studio-reel-tool-group">
                    <Text size="xs" fw={700} c="dimmed" tt="uppercase" className="studio-reel-tool-label">Seed & order</Text>
                    <Group gap="xs" align="center" wrap="wrap">
                        <span className="studio-reel-seed-chip">Seed {seed ?? "—"}</span>
                        <Button
                            size="xs"
                            variant="default"
                            leftSection={<IconRefresh size={14} stroke={1.8} aria-hidden="true" />}
                            onClick={newSeed}
                        >
                            New seed
                        </Button>
                    </Group>
                    <Text size="xs" c="dimmed">
                        The seed decides the generated order without changing these {label}. New seed reshuffles the strip
                        deterministically.
                    </Text>
                </div>
            </div>
            <BulkFillModal
                opened={bulkOpened}
                onClose={() => setBulkOpened(false)}
                reelIndex={reelIndex}
                entry={entry}
                symbols={symbols}
                mutate={mutate}
            />
        </>
    );
}
