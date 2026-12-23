import {Button, Checkbox, Group, List, Modal, NumberInput, Select, Text, Textarea} from "@mantine/core";
import {IconCopy, IconListDetails, IconPlus, IconRefresh} from "@tabler/icons-react";
import {useEffect, useState} from "react";
import {
    addReelStripSymbol,
    duplicateReelStripSymbolAt,
    moveReelStripSymbolAt,
    removeReelStripSymbolAt,
    replaceReelStripSymbols,
    setReelStripSymbolAt,
} from "../../domain/blueprintFormOps";
import {asStringList} from "../../domain/asStringList";
import {randomWholeValues, shuffleSymbols, wholeNumber} from "../../domain/reelValueTools";
import type {BlueprintMutate} from "../../hooks/useBlueprintEditor";
import {useConfirm} from "../../hooks/useConfirm";
import {AdvancedDisclosure} from "../common/AdvancedDisclosure";
import {EmptyState} from "../common/EmptyState";
import {PickForMeButton} from "../common/PickForMeButton";
import {PageSection} from "../common/PageSection";
import {QuickActions} from "../common/QuickActions";
import {RowActions} from "../common/RowActions";
import {ReelSymbolTokens} from "./ReelSymbolTokens";
import {StopWindowPreview} from "./StopWindowPreview";
import {StripExplorer} from "./StripExplorer";
import {symbolArtworkFromBlueprint} from "../common/SymbolPresentation";

function asReelStrips(value: unknown): string[][] {
    return Array.isArray(value) ? value.map((strip) => (Array.isArray(strip) ? strip.filter((item): item is string => typeof item === "string") : [])) : [];
}

function symbolOptions(symbols: string[], strip: string[]): string[] {
    return Array.from(new Set([...symbols, ...strip]));
}

function buildCountTokens(symbols: readonly string[], counts: Record<string, number | string>): string[] {
    return symbols.flatMap((symbol) =>
        Array.from({length: wholeNumber(counts[symbol])}, () => symbol),
    );
}

function CountsBuilderModal({
    opened,
    onClose,
    reelIndex,
    strip,
    symbols,
    wilds,
    scatters,
    mutate,
}: {
    opened: boolean;
    onClose: () => void;
    reelIndex: number;
    strip: string[];
    symbols: string[];
    wilds: string[];
    scatters: string[];
    mutate: BlueprintMutate;
}) {
    const modalSymbols = symbolOptions(symbols, strip);
    const modalSymbolKey = modalSymbols.join("\u0000");
    const [counts, setCounts] = useState<Record<string, number | string>>({});
    const [shuffleAfter, setShuffleAfter] = useState(true);

    useEffect(() => {
        if (!opened) return;
        setCounts(Object.fromEntries(modalSymbols.map((symbol) => [symbol, strip.filter((item) => item === symbol).length])));
        setShuffleAfter(true);
        // The modal opens with the current strip's counts; later edits to the draft remain local to
        // this builder until Build strip is clicked.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [opened, reelIndex, modalSymbolKey]);

    const setAll = (value: number): void => {
        setCounts(Object.fromEntries(modalSymbols.map((symbol) => [symbol, value])));
    };
    const planned = buildCountTokens(modalSymbols, counts);
    const total = planned.length;

    return (
        <Modal opened={opened} onClose={onClose} title={`Build Reel ${reelIndex + 1} from counts`} size="lg" centered>
            <Text size="sm" c="dimmed" mb="sm">
                Set stops per symbol. The strip builds in symbol order.
            </Text>
            <Group gap="xs" mb="sm" wrap="wrap">
                <Button size="compact-xs" variant="default" onClick={() => setAll(1)}>Set 1 each</Button>
                <Button size="compact-xs" variant="default" onClick={() => setAll(2)}>Set 2 each</Button>
                <Button
                    size="compact-xs"
                    variant="default"
                    onClick={() => setCounts((current) => Object.fromEntries(modalSymbols.map((symbol) => [symbol, wholeNumber(current[symbol]) * 2])))}
                >
                    Double counts
                </Button>
                <PickForMeButton
                    size="compact-xs"
                    label="Pick counts for me"
                    title="Fill each symbol with a demo stop count."
                    onClick={() => setCounts(randomWholeValues(modalSymbols, 3, Object.fromEntries(modalSymbols.map((symbol) => [symbol, wholeNumber(counts[symbol])]))))}
                />
                <Button size="compact-xs" variant="subtle" color="red" onClick={() => setAll(0)}>Clear counts</Button>
            </Group>
            <div className="studio-reel-counts-grid">
                {modalSymbols.map((symbol) => {
                    const role = wilds.includes(symbol) ? " is-wild" : scatters.includes(symbol) ? " is-scatter" : "";
                    return (
                        <div key={symbol} className="studio-reel-count-row">
                            <span className={`studio-reel-count-symbol studio-reel-token${role}`}>{symbol}</span>
                            <NumberInput
                                aria-label={`${symbol} stops`}
                                min={0}
                                step={1}
                                clampBehavior="none"
                                value={counts[symbol] ?? 0}
                                onChange={(value) => setCounts((current) => ({...current, [symbol]: value}))}
                            />
                        </div>
                    );
                })}
            </div>
            <Checkbox
                mt="sm"
                label="Shuffle symbols after building"
                checked={shuffleAfter}
                onChange={(event) => setShuffleAfter(event.currentTarget.checked)}
            />
            {shuffleAfter && (
                <Text size="xs" c="dimmed" mt={4}>Preview shows ordered counts.</Text>
            )}
            <div className="studio-reel-counts-preview">
                <Group justify="space-between" align="baseline" gap="xs" mb={6}>
                    <Text fw={600} size="sm">Preview</Text>
                    <Text size="xs" c="dimmed">{total} stop{total === 1 ? "" : "s"}</Text>
                </Group>
                <ReelSymbolTokens
                    symbols={planned}
                    wilds={wilds}
                    scatters={scatters}
                    max={48}
                    emptyLabel="Set at least one symbol count to see the strip."
                />
            </div>
            <Group justify="flex-end" gap="xs" mt="md">
                <Button variant="default" onClick={onClose}>Cancel</Button>
                <Button
                    disabled={total === 0}
                    onClick={() => {
                        if (total === 0) return;
                        const next = shuffleAfter ? shuffleSymbols(planned) : planned;
                        mutate((b) => replaceReelStripSymbols(b, reelIndex, next));
                        onClose();
                    }}
                >
                    Build strip
                </Button>
            </Group>
        </Modal>
    );
}

function ManualReelTools({
    reelIndex,
    strip,
    strips,
    symbols,
    wilds,
    scatters,
    mutate,
}: {
    reelIndex: number;
    strip: string[];
    strips: string[][];
    symbols: string[];
    wilds: string[];
    scatters: string[];
    mutate: BlueprintMutate;
}) {
    const confirm = useConfirm();
    const [copySource, setCopySource] = useState<string | null>(null);
    const [countsOpened, setCountsOpened] = useState(false);
    const copySourceIndex = copySource === null ? undefined : Number(copySource);
    const canShuffle = strip.length > 1 && new Set(strip).size > 1;

    useEffect(() => {
        setCopySource(null);
    }, [reelIndex]);

    useEffect(() => {
        if (copySourceIndex !== undefined && strips[copySourceIndex] === undefined) setCopySource(null);
    }, [copySourceIndex, strips]);

    const addAll = (): void => {
        mutate((b) => replaceReelStripSymbols(b, reelIndex, [...strip, ...symbols]));
    };
    const clear = (): void => {
        confirm(`Clear all ${strip.length} stops from Reel ${reelIndex + 1}?`, () => {
            mutate((b) => replaceReelStripSymbols(b, reelIndex, []));
        });
    };
    const copyIn = (): void => {
        if (copySourceIndex === undefined) return;
        const source = strips[copySourceIndex];
        if (source === undefined) return;
        mutate((b) => replaceReelStripSymbols(b, reelIndex, source));
        setCopySource(null);
    };
    const copyAll = (): void => {
        confirm(`Copy Reel ${reelIndex + 1}'s ${strip.length} stops to all ${strips.length} reels? This replaces every other reel's strip.`, () => {
            mutate((b) => {
                for (let index = 0; index < strips.length; index += 1) {
                    replaceReelStripSymbols(b, index, strip);
                }
            });
        });
    };
    const randomizeStrip = (): void => {
        if (symbols.length === 0) return;
        let next: string[] = [];
        for (let attempt = 0; attempt < 10; attempt += 1) {
            const planned = symbols.flatMap((symbol) => Array.from({length: 1 + Math.floor(Math.random() * 3)}, () => symbol));
            next = shuffleSymbols(planned);
            if (JSON.stringify(next) !== JSON.stringify(strip)) break;
        }
        mutate((b) => replaceReelStripSymbols(b, reelIndex, next));
    };

    return (
        <>
            <div className="studio-reel-tools">
                <div className="studio-reel-tool-group">
                    <Text size="xs" fw={700} c="dimmed" tt="uppercase" className="studio-reel-tool-label">Fill & arrange</Text>
                    <Group gap="xs" wrap="wrap">
                        <Button
                            size="xs"
                            variant="default"
                            leftSection={<IconPlus size={14} stroke={1.8} aria-hidden="true" />}
                            disabled={symbols.length === 0}
                            onClick={addAll}
                        >
                            Add all symbols
                        </Button>
                        <Button
                            size="xs"
                            variant="default"
                            leftSection={<IconRefresh size={14} stroke={1.8} aria-hidden="true" />}
                            disabled={!canShuffle}
                            onClick={() => mutate((b) => replaceReelStripSymbols(b, reelIndex, shuffleSymbols(strip)))}
                        >
                            Shuffle order
                        </Button>
                        <PickForMeButton
                            size="xs"
                            label="Pick a strip for me"
                            disabled={symbols.length === 0}
                            title="Replace this reel with a demo mix of every configured symbol."
                            onClick={randomizeStrip}
                            data-pokie-manual-randomize="true"
                        />
                        <Button
                            size="xs"
                            variant="default"
                            leftSection={<IconListDetails size={14} stroke={1.8} aria-hidden="true" />}
                            disabled={symbols.length === 0}
                            onClick={() => setCountsOpened(true)}
                        >
                            Counts builder…
                        </Button>
                        <Button size="xs" variant="subtle" color="red" disabled={strip.length === 0} onClick={clear}>
                            Clear
                        </Button>
                    </Group>
                    <Text size="xs" c="dimmed">
                        Fill, shuffle, pick for me, or build by counts.
                    </Text>
                </div>
                <div className="studio-reel-tool-group">
                    <Text size="xs" fw={700} c="dimmed" tt="uppercase" className="studio-reel-tool-label">Copy between reels</Text>
                    <Group gap="xs" wrap="wrap">
                        <Select
                            size="xs"
                            w={190}
                            aria-label="Copy strip from reel"
                            placeholder="Copy from reel…"
                            data={strips
                                .map((source, index) => (index === reelIndex ? null : {value: String(index), label: `Reel ${index + 1} · ${source.length} stops`}))
                                .filter((entry): entry is {value: string; label: string} => entry !== null)}
                            value={copySource}
                            onChange={setCopySource}
                        />
                        <Button size="xs" variant="default" disabled={copySource === null} onClick={copyIn}>
                            Copy to this reel
                        </Button>
                        <Button
                            size="xs"
                            variant="default"
                            leftSection={<IconCopy size={14} stroke={1.8} aria-hidden="true" />}
                            disabled={strip.length === 0 || strips.length < 2}
                            onClick={copyAll}
                        >
                            Copy to all reels
                        </Button>
                    </Group>
                    {copySourceIndex !== undefined && strips[copySourceIndex] !== undefined && (
                        <div className="studio-reel-copy-preview">
                            <Text size="xs" c="dimmed" mb={4}>Source preview</Text>
                            <ReelSymbolTokens
                                symbols={strips[copySourceIndex]}
                                wilds={wilds}
                                scatters={scatters}
                                max={16}
                                emptyLabel="The source reel is empty."
                            />
                        </div>
                    )}
                </div>
            </div>
            <CountsBuilderModal
                opened={countsOpened}
                onClose={() => setCountsOpened(false)}
                reelIndex={reelIndex}
                strip={strip}
                symbols={symbols}
                wilds={wilds}
                scatters={scatters}
                mutate={mutate}
            />
        </>
    );
}

function ManualReelEditor({reelIndex, strip, symbols, mutate}: {reelIndex: number; strip: string[]; symbols: string[]; mutate: BlueprintMutate}) {
    const [newSymbolId, setNewSymbolId] = useState<string | null>(null);
    const [pasteValue, setPasteValue] = useState("");
    const [pasteError, setPasteError] = useState<string>();
    const options = symbolOptions(symbols, strip);

    const applyPaste = (): void => {
        const tokens = pasteValue.split(/[\s,]+/).filter(Boolean);
        if (tokens.length === 0) {
            setPasteError("Paste at least one symbol id.");
            return;
        }
        const unknown = tokens.filter((symbolId) => !symbols.includes(symbolId));
        if (unknown.length > 0) {
            setPasteError(`Unknown symbol id${unknown.length === 1 ? "" : "s"}: ${unknown.join(", ")}. Use one of: ${symbols.join(", ")}.`);
            return;
        }
        mutate((b) => replaceReelStripSymbols(b, reelIndex, tokens));
        setPasteError(undefined);
        setPasteValue("");
    };

    return (
        <div className="studio-reel-editor">
            {strip.length === 0 ? (
                <EmptyState message="No stops on this reel yet. Add a symbol below." />
            ) : (
                <List listStyleType="none" spacing={6} className="studio-reel-stops">
                    {strip.map((symbolId, position) => (
                        <List.Item key={position}>
                            <div className="studio-reel-stop-row">
                                <Text size="xs" c="dimmed" className="studio-reel-stop-position" aria-hidden="true">
                                    {position + 1}
                                </Text>
                                <Select
                                    searchable
                                    allowDeselect={false}
                                    aria-label={`Reel ${reelIndex + 1} symbol ${position + 1}`}
                                    data={options}
                                    value={symbolId}
                                    onChange={(value) => {
                                        if (value !== null) mutate((b) => setReelStripSymbolAt(b, reelIndex, position, value));
                                    }}
                                />
                                <RowActions
                                    itemLabel={`reel ${reelIndex + 1} symbol ${position + 1}`}
                                    onDuplicate={() => mutate((b) => duplicateReelStripSymbolAt(b, reelIndex, position))}
                                    onRemove={() => mutate((b) => removeReelStripSymbolAt(b, reelIndex, position))}
                                    onMoveUp={position > 0 ? () => mutate((b) => moveReelStripSymbolAt(b, reelIndex, position, position - 1)) : undefined}
                                    onMoveDown={
                                        position < strip.length - 1 ? () => mutate((b) => moveReelStripSymbolAt(b, reelIndex, position, position + 1)) : undefined
                                    }
                                />
                            </div>
                        </List.Item>
                    ))}
                </List>
            )}
            <QuickActions className="studio-reel-add-row">
                <Select
                    searchable
                    placeholder="Choose symbol"
                    aria-label={`Symbol picker for reel ${reelIndex + 1}`}
                    data={options}
                    value={newSymbolId}
                    onChange={setNewSymbolId}
                    disabled={symbols.length === 0}
                />
                <Button
                    variant="default"
                    disabled={newSymbolId === null}
                    onClick={() => {
                        if (newSymbolId === null) return;
                        mutate((b) => addReelStripSymbol(b, reelIndex, newSymbolId));
                        setNewSymbolId(null);
                    }}
                >
                    Add symbol
                </Button>
            </QuickActions>
            <AdvancedDisclosure detail="paste a whole strip">
                <Text size="xs" c="dimmed" mb="xs">
                    Separate with spaces, commas, or new lines.
                </Text>
                <Group align="flex-end" gap="xs" wrap="wrap">
                    <Textarea
                        aria-label={`Paste reel ${reelIndex + 1} symbols`}
                        placeholder={symbols.slice(0, 6).join(", ") || "Symbol ids"}
                        autosize
                        minRows={1}
                        value={pasteValue}
                        onChange={(event) => {
                            setPasteValue(event.currentTarget.value);
                            setPasteError(undefined);
                        }}
                        style={{flex: "1 1 320px"}}
                    />
                    <Button variant="default" onClick={applyPaste}>
                        Replace strip
                    </Button>
                </Group>
                {pasteError !== undefined && (
                    <Text role="alert" size="xs" c="red" mt="xs">
                        {pasteError}
                    </Text>
                )}
            </AdvancedDisclosure>
        </div>
    );
}

export function ReelStripsEditor({blueprint, mutate}: {blueprint: Record<string, unknown>; mutate: BlueprintMutate}) {
    const strips = asReelStrips(blueprint.reelStrips);
    const symbols = Array.isArray(blueprint.symbols) ? blueprint.symbols.filter((symbol): symbol is string => typeof symbol === "string") : [];
    const wilds = asStringList(blueprint.wilds);
    const scatters = asStringList(blueprint.scatters);
    const artwork = symbolArtworkFromBlueprint(blueprint);
    const defaultRows = typeof blueprint.rows === "number" && Number.isInteger(blueprint.rows) && blueprint.rows > 0 ? blueprint.rows : 3;
    const [selectedReel, setSelectedReel] = useState(0);

    useEffect(() => {
        if (selectedReel >= strips.length) setSelectedReel(Math.max(0, strips.length - 1));
    }, [selectedReel, strips.length]);

    return (
        <PageSection legend="Manual reel strips">
            <Text size="sm" c="dimmed" mb="sm">
                {symbols.length === 0
                    ? "Add symbols in Symbols first."
                    : "Exact stop order per reel; edits apply immediately."}
            </Text>
            {strips.length === 0 ? (
                <EmptyState message="No reels yet. Set the number of reels in Layout first." />
            ) : (
                <>
                    <div className="studio-reel-selector" role="group" aria-label="Choose a reel to edit">
                        {strips.map((strip, reelIndex) => (
                            <Button
                                key={reelIndex}
                                size="xs"
                                variant={reelIndex === selectedReel ? "filled" : "default"}
                                aria-pressed={reelIndex === selectedReel}
                                onClick={() => setSelectedReel(reelIndex)}
                            >
                                Reel {reelIndex + 1}
                                <Text component="span" size="xs" c="dimmed" ml={6}>
                                    {strip.length} stop{strip.length === 1 ? "" : "s"}
                                </Text>
                            </Button>
                        ))}
                    </div>
                    <div className="studio-reel-manual-preview">
                        <Group justify="space-between" align="baseline" gap="xs" mb={6}>
                            <Text fw={600} size="sm">Reel {selectedReel + 1} preview</Text>
                            <Text size="xs" c="dimmed">
                                {(strips[selectedReel]?.length ?? 0)} stop{(strips[selectedReel]?.length ?? 0) === 1 ? "" : "s"}
                            </Text>
                        </Group>
                        <ReelSymbolTokens
                            symbols={strips[selectedReel] ?? []}
                            wilds={wilds}
                            scatters={scatters}
                            emptyLabel="This reel has no stops yet."
                        />
                    </div>
                    <ManualReelTools
                        reelIndex={selectedReel}
                        strip={strips[selectedReel] ?? []}
                        strips={strips}
                        symbols={symbols}
                        wilds={wilds}
                        scatters={scatters}
                        mutate={mutate}
                    />
                    <ManualReelEditor
                        key={selectedReel}
                        reelIndex={selectedReel}
                        strip={strips[selectedReel] ?? []}
                        symbols={symbols}
                        mutate={mutate}
                    />
                    <PageSection legend="Stop window preview" variant="plain">
                        <StopWindowPreview
                            key={selectedReel}
                            strip={strips[selectedReel] ?? []}
                            defaultRows={defaultRows}
                            wilds={wilds}
                            scatters={scatters}
                            artwork={artwork}
                        />
                    </PageSection>
                    <PageSection legend="Strip explorer" variant="plain">
                        <StripExplorer
                            strips={strips}
                            defaultRows={defaultRows}
                            wilds={wilds}
                            scatters={scatters}
                            artwork={artwork}
                            selectedReel={selectedReel}
                            onSelectReel={setSelectedReel}
                        />
                    </PageSection>
                </>
            )}
        </PageSection>
    );
}
