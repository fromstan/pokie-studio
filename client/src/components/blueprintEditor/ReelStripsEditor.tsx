import {Button, Group, List, Select, Text, Textarea} from "@mantine/core";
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
import type {BlueprintMutate} from "../../hooks/useBlueprintEditor";
import {AdvancedDisclosure} from "../common/AdvancedDisclosure";
import {EmptyState} from "../common/EmptyState";
import {PageSection} from "../common/PageSection";
import {QuickActions} from "../common/QuickActions";
import {RowActions} from "../common/RowActions";
import {ReelSymbolTokens} from "./ReelSymbolTokens";

function asReelStrips(value: unknown): string[][] {
    return Array.isArray(value) ? value.map((strip) => (Array.isArray(strip) ? strip.filter((item): item is string => typeof item === "string") : [])) : [];
}

function symbolOptions(symbols: string[], strip: string[]): string[] {
    return Array.from(new Set([...symbols, ...strip]));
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
                    Replace the entire reel at once. Separate symbols with spaces, commas or new lines.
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
    const [selectedReel, setSelectedReel] = useState(0);

    useEffect(() => {
        if (selectedReel >= strips.length) setSelectedReel(Math.max(0, strips.length - 1));
    }, [selectedReel, strips.length]);

    return (
        <PageSection legend="Manual reel strips">
            <Text size="sm" c="dimmed" mb="sm">
                {symbols.length === 0
                    ? "Add symbols in Symbols before building the strips."
                    : "Set the exact stop order for each reel. Changes apply to the draft immediately."}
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
                                {(strips[selectedReel]?.length ?? 0)} stop{(strips[selectedReel]?.length ?? 0) === 1 ? "" : "s"} · stop 1 is the first token
                            </Text>
                        </Group>
                        <ReelSymbolTokens
                            symbols={strips[selectedReel] ?? []}
                            wilds={wilds}
                            scatters={scatters}
                            emptyLabel="This reel has no stops yet."
                        />
                    </div>
                    <ManualReelEditor
                        key={selectedReel}
                        reelIndex={selectedReel}
                        strip={strips[selectedReel] ?? []}
                        symbols={symbols}
                        mutate={mutate}
                    />
                </>
            )}
        </PageSection>
    );
}
