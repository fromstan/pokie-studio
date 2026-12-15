import {Button, Group, Text} from "@mantine/core";
import {IconListDetails, IconPlus, IconRefresh, IconTrash} from "@tabler/icons-react";
import {useState} from "react";
import {
    getReelStripGenerationSourceMode,
    removeReelStripGenerationSymbolCount,
    removeReelStripGenerationSymbolWeight,
    setReelStripGenerationSeed,
    setReelStripGenerationSymbolCount,
    setReelStripGenerationSymbolWeight,
    type ReelStripGenerationSourceMode,
} from "../../domain/blueprintFormOps";
import {randomWholeValues, wholeNumber} from "../../domain/reelValueTools";
import type {BlueprintMutate} from "../../hooks/useBlueprintEditor";
import {useConfirm} from "../../hooks/useConfirm";
import {ReelMixBulkModal} from "./ReelMixBulkModal";

function asRecord(value: unknown): Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {};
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
    const hasCurrent = toolSymbols.some((symbol) => wholeNumber(current[symbol]) > 0);
    const hasMissing = symbols.some((symbol) => wholeNumber(current[symbol]) === 0);
    const seed = typeof entry.seed === "number" ? entry.seed : undefined;

    const addMissing = (): void => {
        mutate((blueprint) => {
            for (const symbol of symbols) {
                if (wholeNumber(current[symbol]) === 0) setSourceValue(blueprint, reelIndex, mode, symbol, 1);
            }
        });
    };
    const doubleCounts = (): void => {
        mutate((blueprint) => {
            for (const symbol of toolSymbols) {
                const value = wholeNumber(current[symbol]);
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
        const next = randomWholeValues(toolSymbols, mode === "symbolCounts" ? 4 : 5, current);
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
            <ReelMixBulkModal
                opened={bulkOpened}
                onClose={() => setBulkOpened(false)}
                title={`Bulk fill ${mode === "symbolCounts" ? "counts" : "weights"} for Reel ${reelIndex + 1}`}
                description={`Fill every symbol with one value, or redistribute the mix evenly or proportionally to a target ${mode === "symbolCounts" ? "length." : "total weight."}`}
                symbols={toolSymbols}
                initialValues={current}
                mode={mode === "symbolCounts" ? "counts" : "weights"}
                onApply={(values) => {
                    mutate((blueprint) => {
                        for (const symbol of toolSymbols) {
                            const value = wholeNumber(values[symbol]);
                            if (value > 0) setSourceValue(blueprint, reelIndex, mode, symbol, value);
                            else removeSourceValue(blueprint, reelIndex, mode, symbol);
                        }
                    });
                }}
            />
        </>
    );
}
