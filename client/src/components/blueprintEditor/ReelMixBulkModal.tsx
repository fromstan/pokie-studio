import {Button, Group, Modal, NumberInput, Text} from "@mantine/core";
import {useEffect, useState} from "react";
import {distributeEvenly, scaleProportionally, wholeNumber} from "../../domain/reelValueTools";
import {ReelSymbolTokens} from "./ReelSymbolTokens";

export type ReelMixMode = "counts" | "weights";

function DistributionPreview({
    symbols,
    values,
    mode,
}: {
    symbols: readonly string[];
    values: Readonly<Record<string, number>>;
    mode: ReelMixMode;
}) {
    const entries = symbols
        .map((symbol) => [symbol, wholeNumber(values[symbol])] as const)
        .filter(([, value]) => value > 0);
    const total = entries.reduce((sum, [, value]) => sum + value, 0);
    return (
        <div className="studio-reel-weight-overview">
            <Group justify="space-between" align="baseline" gap="xs" mb={6} wrap="wrap">
                <Text fw={600} size="sm">{mode === "counts" ? "Stop distribution" : "Weight share"}</Text>
                <Text size="xs" c="dimmed">
                    {entries.length} symbol{entries.length === 1 ? "" : "s"} · {total} {mode === "counts" ? "stop" : "total weight"}{total === 1 ? "" : mode === "counts" ? "s" : ""}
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

/**
 * Shared bulk editor for per-reel counts/weights and the shared symbol-weight table. The modal
 * keeps its own ordered draft and hands the complete per-symbol value map back on apply.
 */
export function ReelMixBulkModal({
    opened,
    onClose,
    title,
    description,
    symbols,
    initialValues,
    mode,
    onApply,
}: {
    opened: boolean;
    onClose: () => void;
    title: string;
    description: string;
    symbols: readonly string[];
    initialValues: Readonly<Record<string, number>>;
    mode: ReelMixMode;
    onApply: (values: Record<string, number>) => void;
}) {
    const label = mode === "counts" ? "count" : "weight";
    const symbolKey = symbols.join("\u0000");
    const initialKey = symbols.map((symbol) => `${symbol}:${wholeNumber(initialValues[symbol])}`).join("|");
    const [draft, setDraft] = useState<Record<string, number | string>>({});
    const [fillValue, setFillValue] = useState<number | string>(1);
    const [target, setTarget] = useState<number | string>(10);

    useEffect(() => {
        if (!opened) return;
        const initial = Object.fromEntries(symbols.map((symbol) => [symbol, wholeNumber(initialValues[symbol])]));
        setDraft(initial);
        setFillValue(1);
        const currentTotal = symbols.reduce((sum, symbol) => sum + wholeNumber(initial[symbol]), 0);
        setTarget(currentTotal > 0 ? currentTotal : Math.max(10, symbols.length * 2));
        // Reset from the current authored values whenever the modal opens or its symbol set changes.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [opened, mode, symbolKey, initialKey]);

    const numericDraft = Object.fromEntries(symbols.map((symbol) => [symbol, wholeNumber(draft[symbol])]));
    const fillAll = (): void => {
        const value = wholeNumber(fillValue);
        setDraft(Object.fromEntries(symbols.map((symbol) => [symbol, value])));
    };
    const spread = (): void => {
        setDraft(distributeEvenly(symbols, wholeNumber(target)));
    };
    const scale = (): void => {
        const next = scaleProportionally(symbols, numericDraft, wholeNumber(target));
        setDraft(Object.fromEntries(Object.entries(next).map(([symbol, value]) => [symbol, value])));
    };

    return (
        <Modal opened={opened} onClose={onClose} title={title} size="lg" centered>
            <Text size="sm" c="dimmed" mb="sm">{description}</Text>
            <div className="studio-reel-bulk-grid">
                <div className="studio-reel-bulk-block">
                    <Text fw={600} size="sm">Uniform fill</Text>
                    <Group gap="xs" align="flex-end" wrap="wrap">
                        <NumberInput
                            aria-label={`Fill every symbol with ${label}`}
                            label={mode === "counts" ? "Count" : "Weight"}
                            min={0}
                            step={1}
                            value={fillValue}
                            onChange={setFillValue}
                            w={110}
                        />
                        <Button variant="default" onClick={fillAll}>Fill all</Button>
                        <Button variant="default" onClick={() => { setFillValue(1); setDraft(Object.fromEntries(symbols.map((symbol) => [symbol, 1]))); }}>Set 1 each</Button>
                        <Button variant="default" onClick={() => { setFillValue(2); setDraft(Object.fromEntries(symbols.map((symbol) => [symbol, 2]))); }}>Set 2 each</Button>
                    </Group>
                </div>
                <div className="studio-reel-bulk-block">
                    <Text fw={600} size="sm">{mode === "counts" ? "Target length" : "Target total weight"}</Text>
                    <Group gap="xs" align="flex-end" wrap="wrap">
                        <NumberInput
                            aria-label={mode === "counts" ? "Target length" : "Target total weight"}
                            label={mode === "counts" ? "Length" : "Total weight"}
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
                {symbols.map((symbol) => (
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
                <DistributionPreview symbols={symbols} values={numericDraft} mode={mode} />
                {mode === "counts" && (
                    <div className="studio-reel-bulk-preview-tokens">
                        <Text size="xs" c="dimmed" mb={6}>Counts preview · generation order is decided by the seed</Text>
                        <ReelSymbolTokens
                            symbols={symbols.flatMap((symbol) => Array.from({length: wholeNumber(numericDraft[symbol])}, () => symbol))}
                            max={48}
                            emptyLabel="Set at least one count to see the planned stops."
                        />
                    </div>
                )}
            </div>
            <Group justify="flex-end" gap="xs" mt="md">
                <Button variant="default" onClick={onClose}>Cancel</Button>
                <Button onClick={() => {
                    onApply(numericDraft);
                    onClose();
                }}>
                    Apply {label}s
                </Button>
            </Group>
        </Modal>
    );
}
