import {Alert, Badge, Button, Group, List, MultiSelect, NumberInput, Radio, Select, Switch, Table, Text, Textarea, UnstyledButton} from "@mantine/core";
import {notifications} from "@mantine/notifications";
import {IconAlertTriangle, IconCards, IconChartBar, IconCircleCheck, IconCopy, IconListDetails, IconPlus, IconRefresh, IconTrash} from "@tabler/icons-react";
import {useCallback, useEffect, useRef, useState} from "react";
import {previewReelStripGeneration} from "../../api/apiClient";
import type {ReelStripAnalysis, ReelStripGenerationDiagnostic, StudioReelStripGenerationReelView} from "../../api/types";
import {asStringList} from "../../domain/asStringList";
import {describeReelIssue} from "../../domain/reelIssueMessages";
import {
    addReelStripGenerationLiteralSymbol,
    applyReelStripGenerationEntry,
    computeReelStripGenerationAutoLength,
    duplicateReelStripGenerationLiteralSymbolAt,
    getReelStripGenerationSourceMode,
    moveReelStripGenerationLiteralSymbolAt,
    parseReelStripGenerationConstraintsJson,
    removeReelStripGenerationLiteralSymbolAt,
    removeReelStripGenerationLockedPosition,
    removeReelStripGenerationSymbolCount,
    removeReelStripGenerationSymbolWeight,
    replaceReelStripGenerationLiteralSymbols,
    setReelStripGenerationConstraints,
    setReelStripGenerationEntryType,
    setReelStripGenerationLength,
    setReelStripGenerationLiteralSymbolAt,
    setReelStripGenerationLockedPosition,
    setReelStripGenerationMaxAttempts,
    setReelStripGenerationSeed,
    setReelStripGenerationSourceMode,
    setReelStripGenerationSymbolCount,
    setReelStripGenerationSymbolWeight,
} from "../../domain/blueprintFormOps";
import {errorMessage} from "../../domain/errorMessage";
import {shuffleSymbols} from "../../domain/reelValueTools";
import {REEL_STRIP_CONSTRAINT_PRESETS} from "../../domain/reelStripConstraintPresets";
import {
    describeReelStripGenerationEntrySummary,
    hasReelStripGenerationDraftChanged,
    isStaleReelStripGenerationRequest,
    type ReelStripGenerationPreviewView,
} from "../../domain/interpret/BlueprintEditor";
import {useStudioApi} from "../../context/StudioApiProvider";
import type {BlueprintMutate, ReelStripGenerationDraftsRef} from "../../hooks/useBlueprintEditor";
import {useConfirm} from "../../hooks/useConfirm";
import {useDoubleSubmitGuard} from "../../hooks/useDoubleSubmitGuard";
import {AdvancedDisclosure} from "../common/AdvancedDisclosure";
import {BoundedListPager} from "../common/BoundedListPager";
import {CodeBlock} from "../common/CodeBlock";
import {EmptyState} from "../common/EmptyState";
import {ErrorState} from "../common/ErrorState";
import {IssueList} from "../common/IssueList";
import {LoadingState} from "../common/LoadingState";
import {BufferedNumberInput} from "../common/BufferedNumberInput";
import {PageSection} from "../common/PageSection";
import {QuickActions} from "../common/QuickActions";
import {RowActions} from "../common/RowActions";
import {symbolArtworkFromBlueprint} from "../common/SymbolPresentation";
import {ReelSymbolTokens} from "./ReelSymbolTokens";
import {GeneratedReelTools} from "./GeneratedReelTools";
import {StopWindowPreview} from "./StopWindowPreview";
import {StripExplorer} from "./StripExplorer";

function asRecord(value: unknown): Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function asReelStripGenerationEntries(value: unknown): Record<string, unknown>[] {
    return Array.isArray(value) ? value.map((entry) => asRecord(entry)) : [];
}

function previewSymbolsForEntry(entry: Record<string, unknown>): string[] {
    if (entry.type === "literal") return asStringList(entry.strip);
    const mode = getReelStripGenerationSourceMode(entry);
    return Object.entries(asRecord(mode === "symbolCounts" ? entry.symbolCounts : entry.symbolWeights))
        .filter(([, value]) => typeof value === "number" && value > 0)
        .map(([symbol]) => symbol);
}

function cloneRecord<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
}

type DraftIssue = {field: string; message: string};

// Keep malformed input out of the generator.  The generator's "0 attempts" result means it tried a
// structurally valid reel and could not satisfy its constraints; using it for a bad length/count/lock
// hid the actionable error behind a misleading generation failure.
function validateDraftEntry(entry: Record<string, unknown>, symbols: string[]): DraftIssue[] {
    const issues: DraftIssue[] = [];
    const knownSymbols = new Set(symbols);
    if (entry.type !== "generated") {
        const strip = asStringList(entry.strip);
        if (strip.length === 0) issues.push({field: "strip", message: "Add at least one symbol to this manual reel."});
        strip.forEach((symbol, index) => {
            if (symbols.length > 0 && !knownSymbols.has(symbol)) issues.push({field: `strip.${index}`, message: `"${symbol}" is not a known symbol.`});
        });
        return issues;
    }

    const length = entry.length;
    if (!(typeof length === "number" && Number.isInteger(length) && length > 0)) issues.push({field: "length", message: "Length must be a positive integer."});
    if (!(typeof entry.seed === "number" && Number.isInteger(entry.seed))) issues.push({field: "seed", message: "Seed must be an integer."});
    const mode = getReelStripGenerationSourceMode(entry);
    const values = asRecord(mode === "symbolCounts" ? entry.symbolCounts : entry.symbolWeights);
    Object.entries(values).forEach(([symbol, value]) => {
        if (symbols.length > 0 && !knownSymbols.has(symbol)) issues.push({field: `${mode}.${symbol}`, message: `"${symbol}" is not a known symbol.`});
        const valid = mode === "symbolCounts" ? typeof value === "number" && Number.isInteger(value) && value >= 0 : typeof value === "number" && Number.isFinite(value) && value > 0;
        if (!valid) issues.push({field: `${mode}.${symbol}`, message: mode === "symbolCounts" ? "Count must be a non-negative integer." : "Weight must be a positive, finite number."});
    });
    if (mode === "symbolCounts" && Object.values(values).reduce<number>((sum, value) => sum + (typeof value === "number" ? value : 0), 0) === 0) {
        issues.push({field: "symbolCounts", message: "Counts must contain at least one occurrence."});
    }
    Object.entries(asRecord(entry.lockedPositions)).forEach(([position, symbol]) => {
        const number = Number(position);
        if (!Number.isInteger(number) || number < 0 || (typeof length === "number" && number >= length)) issues.push({field: `lockedPositions.${position}`, message: "Locked position must be inside this reel's length."});
        if (typeof symbol !== "string" || (symbols.length > 0 && !knownSymbols.has(symbol))) issues.push({field: `lockedPositions.${position}`, message: `Locked symbol "${String(symbol)}" is not known.`});
    });
    if (entry.constraints !== undefined && !Array.isArray(entry.constraints)) issues.push({field: "constraints", message: "Constraints must be an array."});
    return issues;
}

function issueFor(issues: DraftIssue[], field: string): string | undefined {
    return issues.find((issue) => issue.field === field || issue.field.startsWith(`${field}.`))?.message;
}

// A minimal stand-in blueprint whose own reelStripGeneration array is just long enough to hold `entry`
// at `reelIndex` (every other slot a harmless placeholder) -- lets every existing mutator below
// (addReelStripGenerationLiteralSymbol, setReelStripGenerationLength, ...) run completely unchanged
// against a reel's own local draft instead of the shared blueprint, since they all address a reel by
// `blueprint.reelStripGeneration[reelIndex]` and are otherwise none the wiser about which blueprint
// object they were actually given.
function makeScratchBlueprint(reelIndex: number, entry: Record<string, unknown>): Record<string, unknown> {
    return {reelStripGeneration: Array.from({length: reelIndex + 1}, (_, i) => (i === reelIndex ? entry : {type: "literal", strip: []}))};
}

function LiteralStripTools({reelIndex, strip, symbols, mutate}: {reelIndex: number; strip: string[]; symbols: string[]; mutate: BlueprintMutate}) {
    const confirm = useConfirm();
    const missing = symbols.filter((symbol) => !strip.includes(symbol));
    const canShuffle = strip.length > 1 && new Set(strip).size > 1;
    const addMissing = (): void => {
        if (missing.length === 0) return;
        mutate((b) => replaceReelStripGenerationLiteralSymbols(b, reelIndex, [...strip, ...missing]));
    };
    const clear = (): void => {
        if (strip.length === 0) return;
        confirm(`Clear all ${strip.length} stops from Reel ${reelIndex + 1}?`, () => {
            mutate((b) => replaceReelStripGenerationLiteralSymbols(b, reelIndex, []));
        });
    };
    return (
        <div className="studio-reel-tools studio-reel-tools--single">
            <div className="studio-reel-tool-group">
                <Text size="xs" fw={700} c="dimmed" tt="uppercase" className="studio-reel-tool-label">Fill & arrange</Text>
                <Group gap="xs" wrap="wrap">
                    <Button
                        size="xs"
                        variant="default"
                        leftSection={<IconPlus size={14} stroke={1.8} aria-hidden="true" />}
                        disabled={symbols.length === 0 || missing.length === 0}
                        title={missing.length === 0 ? "Every configured symbol is already on this reel." : `Add missing symbol${missing.length === 1 ? "" : "s"}: ${missing.join(", ")}.`}
                        onClick={addMissing}
                    >
                        Add missing
                    </Button>
                    <Button
                        size="xs"
                        variant="default"
                        leftSection={<IconRefresh size={14} stroke={1.8} aria-hidden="true" />}
                        disabled={!canShuffle}
                        onClick={() => mutate((b) => replaceReelStripGenerationLiteralSymbols(b, reelIndex, shuffleSymbols(strip)))}
                    >
                        Shuffle order
                    </Button>
                    <Button
                        size="xs"
                        variant="subtle"
                        color="red"
                        leftSection={<IconTrash size={14} stroke={1.8} aria-hidden="true" />}
                        disabled={strip.length === 0}
                        onClick={clear}
                    >
                        Clear
                    </Button>
                </Group>
                <Text size="xs" c="dimmed">
                    Add every configured symbol that is missing, shuffle the stop order, or clear this literal reel.
                    Changes stay in the draft until Use changes.
                </Text>
            </div>
        </div>
    );
}

function LiteralStripEditor({reelIndex, entry, symbols, wilds, scatters, mutate, issues}: {reelIndex: number; entry: Record<string, unknown>; symbols: string[]; wilds: string[]; scatters: string[]; mutate: BlueprintMutate; issues: DraftIssue[]}) {
    const strip = asStringList(entry.strip);
    const [newSymbolId, setNewSymbolId] = useState<string | null>(null);
    const [pasteValue, setPasteValue] = useState("");
    const [pasteError, setPasteError] = useState<string>();
    const [page, setPage] = useState(0);
    const pageSize = 100;
    const lastPage = Math.max(0, Math.ceil(strip.length / pageSize) - 1);
    // Clamp both the rendered window and its stored page before committing children. An effect would
    // commit all 100 row controls again after a final-page removal, and leave the old page in state
    // until then. A subsequent addition must start from this clamped page, not revive that old page.
    const visiblePage = Math.min(page, lastPage);
    if (page !== visiblePage) {
        setPage(visiblePage);
    }
    const firstVisiblePosition = visiblePage * pageSize;
    const visibleStrip = strip.slice(firstVisiblePosition, firstVisiblePosition + pageSize);
    const options = Array.from(new Set([...symbols, ...strip]));

    return (
        <div>
            {strip.length > pageSize && <BoundedListPager idPrefix={`reel-modeler-${reelIndex + 1}-symbols`} itemLabel="symbols" itemCount={strip.length} page={visiblePage} pageSize={pageSize} onPageChange={setPage} />}
            {strip.length > 0 && (
                <div className="studio-reel-inline-preview">
                    <Text size="xs" c="dimmed" mb={6}>Strip preview · stop 1 is the first token</Text>
                    <ReelSymbolTokens symbols={strip} wilds={wilds} scatters={scatters} max={48} ariaLabel={`Reel ${reelIndex + 1} literal strip preview`} />
                </div>
            )}
            <LiteralStripTools reelIndex={reelIndex} strip={strip} symbols={symbols} mutate={mutate} />
            {strip.length === 0 ? (
                <EmptyState message="No stops on this literal reel yet. Add a symbol below." />
            ) : (
                <List listStyleType="none" spacing={6} className="studio-reel-stops">
                    {visibleStrip.map((symbolId, visiblePosition) => {
                        const position = firstVisiblePosition + visiblePosition;
                        return (
                            <List.Item key={position}>
                                <div className="studio-reel-stop-row">
                                    <Text size="xs" c="dimmed" className="studio-reel-stop-position" aria-hidden="true">{position + 1}</Text>
                                    <Select
                                        id={`reel-modeler-${reelIndex + 1}-symbol-${position + 1}`}
                                        searchable
                                        allowDeselect={false}
                                        aria-label={`Reel ${reelIndex + 1} symbol ${position + 1}`}
                                        data={options}
                                        value={symbolId}
                                        error={issueFor(issues, `strip.${position}`)}
                                        onChange={(value) => {
                                            // Paging blurs the focused row. Merely inspecting it must not
                                            // clone the draft or invalidate an in-flight Check & Preview.
                                            if (value !== null && value !== symbolId) {
                                                mutate((b) => setReelStripGenerationLiteralSymbolAt(b, reelIndex, position, value));
                                            }
                                        }}
                                    />
                                    <RowActions
                                        idPrefix={`reel-modeler-${reelIndex + 1}-symbol-${position + 1}`}
                                        itemLabel={`reel ${reelIndex + 1} symbol ${position + 1}`}
                                        onDuplicate={() => mutate((b) => duplicateReelStripGenerationLiteralSymbolAt(b, reelIndex, position))}
                                        onRemove={() => mutate((b) => removeReelStripGenerationLiteralSymbolAt(b, reelIndex, position))}
                                        onMoveUp={position > 0 ? () => mutate((b) => moveReelStripGenerationLiteralSymbolAt(b, reelIndex, position, position - 1)) : undefined}
                                        onMoveDown={
                                            position < strip.length - 1
                                                ? () => mutate((b) => moveReelStripGenerationLiteralSymbolAt(b, reelIndex, position, position + 1))
                                                : undefined
                                        }
                                    />
                                </div>
                            </List.Item>
                        );
                    })}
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
                    aria-label={`Add symbol to reel ${reelIndex + 1}`}
                    disabled={newSymbolId === null}
                    onClick={() => {
                        if (newSymbolId === null) {
                            return;
                        }
                        mutate((b) => addReelStripGenerationLiteralSymbol(b, reelIndex, newSymbolId));
                        setNewSymbolId(null);
                    }}
                >
                    Add symbol
                </Button>
            </QuickActions>
            <AdvancedDisclosure detail="paste a whole strip">
                <Text size="xs" c="dimmed" mb="xs">
                    Replace this literal reel at once. Separate symbols with spaces, commas or new lines.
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
                        style={{flex: "1 1 280px"}}
                    />
                    <Button
                        variant="default"
                        onClick={() => {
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
                            mutate((b) => replaceReelStripGenerationLiteralSymbols(b, reelIndex, tokens));
                            setPasteError(undefined);
                            setPasteValue("");
                        }}
                    >
                        Replace strip
                    </Button>
                </Group>
                {pasteError !== undefined && (
                    <Text role="alert" size="xs" c="red" mt="xs">{pasteError}</Text>
                )}
            </AdvancedDisclosure>
            {issueFor(issues, "strip") && <ErrorState message={issueFor(issues, "strip") as string} />}
        </div>
    );
}

function SourceTable({
    reelIndex,
    entry,
    symbols,
    mutate,
    issues,
}: {
    reelIndex: number;
    entry: Record<string, unknown>;
    symbols: string[];
    mutate: BlueprintMutate;
    issues: DraftIssue[];
}) {
    const mode = getReelStripGenerationSourceMode(entry);
    const label = mode === "symbolCounts" ? "Count" : "Weight";
    const values = asRecord(mode === "symbolCounts" ? entry.symbolCounts : entry.symbolWeights);
    const [newSymbol, setNewSymbol] = useState<string | null>(null);
    const [newValue, setNewValue] = useState<number | string>("");

    const setValue = (symbolId: string, value: number): void => {
        mutate((b) => (mode === "symbolCounts" ? setReelStripGenerationSymbolCount(b, reelIndex, symbolId, value) : setReelStripGenerationSymbolWeight(b, reelIndex, symbolId, value)));
    };
    const removeValue = (symbolId: string): void => {
        mutate((b) => (mode === "symbolCounts" ? removeReelStripGenerationSymbolCount(b, reelIndex, symbolId) : removeReelStripGenerationSymbolWeight(b, reelIndex, symbolId)));
    };

    const entries = Object.entries(values).filter((entry): entry is [string, number] => typeof entry[1] === "number");
    const total = entries.reduce((sum, [, value]) => sum + (Number.isFinite(value) && value > 0 ? value : 0), 0);
    return (
        <div>
            {entries.length === 0 ? (
                <EmptyState message={`No ${label.toLowerCase()} entries yet.`} />
            ) : (
                <Table.ScrollContainer minWidth={480}>
                    <Table>
                        <Table.Thead>
                            <Table.Tr>
                                <Table.Th>Symbol</Table.Th>
                                <Table.Th>{label}</Table.Th>
                                <Table.Th>Share</Table.Th>
                                <Table.Th />
                            </Table.Tr>
                        </Table.Thead>
                        <Table.Tbody>
                            {entries.map(([symbolId, value]) => (
                                <Table.Tr key={symbolId}>
                                    <Table.Td><Text fw={500}>{symbolId}</Text></Table.Td>
                                    <Table.Td>
                                        <BufferedNumberInput
                                            aria-label={`${symbolId} ${label.toLowerCase()}`}
                                            step={mode === "symbolCounts" ? 1 : undefined}
                                            value={value}
                                            error={issueFor(issues, `${mode}.${symbolId}`)}
                                            onCommit={(next) => setValue(symbolId, next)}
                                        />
                                    </Table.Td>
                                    <Table.Td>
                                        <div className="studio-reel-weight-share">
                                            <Text size="sm" c="dimmed">{total > 0 && value > 0 ? `${Math.round((value / total) * 100)}%` : "—"}</Text>
                                            <div className="studio-reel-weight-bar" aria-hidden="true">
                                                <span style={{width: `${total > 0 && value > 0 ? Math.max(2, (value / total) * 100) : 0}%`}} />
                                            </div>
                                        </div>
                                    </Table.Td>
                                    <Table.Td>
                                        <RowActions itemLabel={`${symbolId} ${label.toLowerCase()}`} onRemove={() => removeValue(symbolId)} />
                                    </Table.Td>
                                </Table.Tr>
                            ))}
                        </Table.Tbody>
                    </Table>
                </Table.ScrollContainer>
            )}
            <QuickActions className="studio-reel-add-row">
                <Select aria-label="Symbol" placeholder="Symbol" data={symbols} value={newSymbol} onChange={setNewSymbol} searchable />
                <NumberInput aria-label={label} placeholder={label} step={mode === "symbolCounts" ? 1 : undefined} value={newValue} onChange={setNewValue} error={issueFor(issues, mode)} />
                <Button
                    variant="default"
                    onClick={() => {
                        const value = Number(newValue);
                        if (newSymbol === null || newSymbol.length === 0 || !Number.isFinite(value)) {
                            return;
                        }
                        setValue(newSymbol, value);
                        setNewSymbol(null);
                        setNewValue("");
                    }}
                >
                    {mode === "symbolCounts" ? "Add count" : "Add weight"}
                </Button>
            </QuickActions>
        </div>
    );
}

function LockedPositions({
    reelIndex,
    entry,
    symbols,
    mutate,
    issues,
}: {
    reelIndex: number;
    entry: Record<string, unknown>;
    symbols: string[];
    mutate: BlueprintMutate;
    issues: DraftIssue[];
}) {
    const locked = asRecord(entry.lockedPositions);
    const lockedEntries = Object.entries(locked).filter((entry): entry is [string, string] => typeof entry[1] === "string");
    const length = typeof entry.length === "number" && Number.isInteger(entry.length) && entry.length > 0 ? entry.length : undefined;
    const mapLength = length === undefined ? 0 : Math.min(length, 64);
    const [position, setPosition] = useState<number | string>("");
    const [symbol, setSymbol] = useState<string | null>(null);

    return (
        <PageSection legend="Locked positions">
            <Text size="xs" c="dimmed" mb="xs">
                Pin symbols to 0-based stops; the rest fills around them.
            </Text>
            {mapLength > 0 && (
                <div className="studio-reel-lock-map" role="img" aria-label={`Locked positions for reel ${reelIndex + 1}`}>
                    {Array.from({length: mapLength}, (_, index) => {
                        const symbolId = locked[String(index)];
                        const lockedSymbol = typeof symbolId === "string" ? symbolId : undefined;
                        return (
                            <span
                                key={index}
                                className="studio-reel-lock-cell"
                                data-locked={lockedSymbol === undefined ? "false" : "true"}
                                title={`Stop ${index}: ${lockedSymbol ?? "open"}`}
                            >
                                <span className="studio-reel-lock-index">{index}</span>
                                <strong>{lockedSymbol ?? "·"}</strong>
                            </span>
                        );
                    })}
                </div>
            )}
            {length !== undefined && length > mapLength && (
                <Text size="xs" c="dimmed" mb="xs">Showing positions 0–{mapLength - 1} of {length}.</Text>
            )}
            {lockedEntries.length === 0 ? (
                <Text size="sm" c="dimmed">No locked positions yet.</Text>
            ) : (
                <Table.ScrollContainer minWidth={320}>
                    <Table>
                        <Table.Thead>
                            <Table.Tr>
                                <Table.Th>Position</Table.Th>
                                <Table.Th>Symbol</Table.Th>
                                <Table.Th />
                            </Table.Tr>
                        </Table.Thead>
                        <Table.Tbody>
                            {lockedEntries.map(([pos, symbolId]) => (
                                <Table.Tr key={pos}>
                                    <Table.Td>{pos}{issueFor(issues, `lockedPositions.${pos}`) && <Text c="red" size="xs">{issueFor(issues, `lockedPositions.${pos}`)}</Text>}</Table.Td>
                                    <Table.Td>{symbolId}</Table.Td>
                                    <Table.Td>
                                        <RowActions
                                            itemLabel={`locked position ${pos} for reel ${reelIndex + 1}`}
                                            onRemove={() => mutate((b) => removeReelStripGenerationLockedPosition(b, reelIndex, Number(pos)))}
                                        />
                                    </Table.Td>
                                </Table.Tr>
                            ))}
                        </Table.Tbody>
                    </Table>
                </Table.ScrollContainer>
            )}
            <QuickActions className="studio-reel-add-row">
                <NumberInput
                    placeholder="Position (0-based)"
                    aria-label={`Position to lock for reel ${reelIndex + 1}`}
                    min={0}
                    step={1}
                    value={position}
                    onChange={setPosition}
                />
                <Select aria-label={`Symbol to lock for reel ${reelIndex + 1}`} placeholder="Symbol" data={symbols} value={symbol} onChange={setSymbol} searchable />
                <Button
                    variant="default"
                    onClick={() => {
                        const positionValue = Number(position);
                        if (!Number.isInteger(positionValue) || symbol === null || symbol.length === 0) {
                            return;
                        }
                        mutate((b) => setReelStripGenerationLockedPosition(b, reelIndex, positionValue, symbol));
                    }}
                >
                    Lock position
                </Button>
            </QuickActions>
        </PageSection>
    );
}

function ConstraintsJsonEditor({reelIndex, entry, mutate, issues}: {reelIndex: number; entry: Record<string, unknown>; mutate: BlueprintMutate; issues: DraftIssue[]}) {
    const [error, setError] = useState<string>();
    const serializedConstraints = Array.isArray(entry.constraints) ? JSON.stringify(entry.constraints, null, 2) : "";
    const [text, setText] = useState(serializedConstraints);
    const lastSerializedConstraints = useRef(serializedConstraints);

    // Visual changes are reflected in the expert view, but a malformed expert edit remains intact until
    // its author fixes it. That makes the raw editor a genuine escape hatch without ever replacing the
    // last valid visual draft with partial JSON.
    useEffect(() => {
        if (lastSerializedConstraints.current !== serializedConstraints && error === undefined) {
            setText(serializedConstraints);
        }
        lastSerializedConstraints.current = serializedConstraints;
    }, [error, serializedConstraints]);

    return (
        <div>
            <Text size="sm" c="dimmed" mb="xs">For constraint types not covered above.</Text>
            <Textarea
                rows={4}
                value={text}
                aria-label={`Constraints for reel ${reelIndex + 1}`}
                onChange={(event) => {
                    const nextText = event.currentTarget.value;
                    setText(nextText);
                    const result = parseReelStripGenerationConstraintsJson(nextText);
                    setError(result.ok ? undefined : result.error);
                }}
                onBlur={(event) => {
                    const result = parseReelStripGenerationConstraintsJson(event.currentTarget.value);
                    if (!result.ok) {
                        setError(result.error);
                        return;
                    }
                    setError(undefined);
                    mutate((b) => setReelStripGenerationConstraints(b, reelIndex, result.constraints));
                }}
            />
            {error && <ErrorState message={error} />}
            {!error && issueFor(issues, "constraints") && <ErrorState message={issueFor(issues, "constraints") as string} />}
        </div>
    );
}

type CommonConstraintType = "minimumCircularDistance" | "maximumCircularDistance" | "maximumConsecutiveOccurrences";
type CommonConstraintDraft = {
    type: CommonConstraintType;
    minimumDistance?: number;
    maximumDistance?: number;
    maximumConsecutive?: number;
    symbolIds?: string[];
    wrapAround?: boolean;
};

const COMMON_CONSTRAINT_OPTIONS: Array<{value: CommonConstraintType; label: string}> = [
    {value: "minimumCircularDistance", label: "Minimum spacing"},
    {value: "maximumCircularDistance", label: "Maximum spacing"},
    {value: "maximumConsecutiveOccurrences", label: "Maximum consecutive occurrences"},
];

function commonConstraintValue(constraint: CommonConstraintDraft): number | undefined {
    switch (constraint.type) {
        case "minimumCircularDistance": return constraint.minimumDistance;
        case "maximumCircularDistance": return constraint.maximumDistance;
        case "maximumConsecutiveOccurrences": return constraint.maximumConsecutive;
    }
    return undefined;
}

function asCommonConstraintDraft(value: unknown): CommonConstraintDraft | undefined {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
    const constraint = value as Record<string, unknown>;
    if (!COMMON_CONSTRAINT_OPTIONS.some((option) => option.value === constraint.type)) return undefined;
    const draft = constraint as CommonConstraintDraft;
    const expectedValue = commonConstraintValue(draft);
    return typeof expectedValue === "number" ? draft : undefined;
}

function describeCommonConstraint(constraint: CommonConstraintDraft): string {
    const option = COMMON_CONSTRAINT_OPTIONS.find((candidate) => candidate.value === constraint.type);
    const value = commonConstraintValue(constraint);
    return `${option?.label ?? constraint.type}: ${value}, ${constraint.symbolIds?.join(", ") ?? "all symbols"}${constraint.wrapAround === false ? ", no wrap around" : ""}`;
}

function CommonConstraintsEditor({reelIndex, entry, symbols, mutate}: {reelIndex: number; entry: Record<string, unknown>; symbols: string[]; mutate: BlueprintMutate}) {
    const constraints = Array.isArray(entry.constraints) ? entry.constraints : [];
    const commonConstraints = constraints.flatMap((constraint, index) => {
        const draft = asCommonConstraintDraft(constraint);
        return draft === undefined ? [] : [{index, constraint: draft}];
    });
    const [editingIndex, setEditingIndex] = useState<number>();
    const [type, setType] = useState<CommonConstraintType>("minimumCircularDistance");
    const [value, setValue] = useState<number | string>(3);
    const [symbolIds, setSymbolIds] = useState<string[]>([]);
    const [wrapAround, setWrapAround] = useState(true);
    const [presetId, setPresetId] = useState<string | null>(null);

    const replaceConstraints = (next: unknown[]): void => mutate((blueprint) => setReelStripGenerationConstraints(blueprint, reelIndex, next));
    const reset = (): void => {
        setEditingIndex(undefined);
        setType("minimumCircularDistance");
        setValue(3);
        setSymbolIds([]);
        setWrapAround(true);
    };
    const edit = (index: number, constraint: CommonConstraintDraft): void => {
        setEditingIndex(index);
        setType(constraint.type);
        setValue(commonConstraintValue(constraint) ?? "");
        setSymbolIds(constraint.symbolIds ?? []);
        setWrapAround(constraint.wrapAround !== false);
    };
    const save = (): void => {
        if (!(typeof value === "number" && Number.isInteger(value) && value > 0)) return;
        let constraint: CommonConstraintDraft;
        switch (type) {
            case "minimumCircularDistance":
                constraint = {type, minimumDistance: value};
                break;
            case "maximumCircularDistance":
                constraint = {type, maximumDistance: value};
                break;
            case "maximumConsecutiveOccurrences":
                constraint = {type, maximumConsecutive: value};
                break;
        }
        if (symbolIds.length > 0) constraint.symbolIds = symbolIds;
        if (!wrapAround) constraint.wrapAround = false;
        const next = [...constraints];
        if (editingIndex === undefined) next.push(constraint);
        else next[editingIndex] = constraint;
        replaceConstraints(next);
        reset();
    };

    return (
        <PageSection legend="Spacing and occurrence constraints">
            <Text size="sm" c="dimmed" mb="xs">Spacing and run limits without JSON. Empty symbols = all.</Text>
            {commonConstraints.length === 0 ? <Text size="sm" c="dimmed" mb="xs">No spacing or occurrence constraints yet.</Text> : (
                <List size="sm" mb="sm">
                    {commonConstraints.map(({index, constraint}, commonIndex) => (
                        <List.Item key={index}>
                            {describeCommonConstraint(constraint)}
                            <Group gap="xs" mt={4}>
                                <Button size="compact-xs" variant="default" aria-label={`Edit common constraint ${commonIndex + 1} for reel ${reelIndex + 1}`} onClick={() => edit(index, constraint)}>Edit</Button>
                                <Button size="compact-xs" color="red" variant="default" aria-label={`Remove common constraint ${commonIndex + 1} for reel ${reelIndex + 1}`} onClick={() => replaceConstraints(constraints.filter((_, constraintIndex) => constraintIndex !== index))}>Remove</Button>
                            </Group>
                        </List.Item>
                    ))}
                </List>
            )}
            <QuickActions>
                <Select aria-label={`Common constraint type for reel ${reelIndex + 1}`} label="Constraint" data={COMMON_CONSTRAINT_OPTIONS} value={type} onChange={(next) => next !== null && setType(next as CommonConstraintType)} />
                <NumberInput aria-label={`Common constraint value for reel ${reelIndex + 1}`} label={COMMON_CONSTRAINT_OPTIONS.find((option) => option.value === type)?.label} min={1} step={1} value={value} onChange={setValue} />
                <MultiSelect aria-label={`Common constraint symbols for reel ${reelIndex + 1}`} label="Symbols (all when empty)" data={symbols} value={symbolIds} onChange={setSymbolIds} clearable />
                <Switch aria-label={`Wrap common constraint around reel ${reelIndex + 1}`} label="Wrap around reel" checked={wrapAround} onChange={(event) => setWrapAround(event.currentTarget.checked)} />
                <Button variant="default" onClick={save}>{editingIndex === undefined ? "Add constraint" : "Save constraint"}</Button>
                {editingIndex !== undefined && <Button variant="subtle" onClick={reset}>Cancel common constraint edit</Button>}
            </QuickActions>
            <QuickActions>
                <Select aria-label={`Constraint preset for reel ${reelIndex + 1}`} label="Preset" placeholder="Choose a common preset…" data={REEL_STRIP_CONSTRAINT_PRESETS.map((preset) => ({value: preset.id, label: preset.label}))} value={presetId} onChange={setPresetId} />
                <Button variant="default" aria-label={`Add constraint preset to reel ${reelIndex + 1}`} onClick={() => {
                    const preset = REEL_STRIP_CONSTRAINT_PRESETS.find((candidate) => candidate.id === presetId);
                    if (preset !== undefined) {
                        replaceConstraints([...constraints, preset.build()]);
                        setPresetId(null);
                    }
                }}>Add preset</Button>
            </QuickActions>
        </PageSection>
    );
}

type StackDraft = {
    type: "stack";
    symbolIds?: string[];
    minimumLength: number;
    maximumLength?: number;
    minimumStacks?: number;
    maximumStacks?: number;
    minimumSpacing?: number;
    visibleWindowRows?: number;
    maximumSymbolsInWindow?: number;
};

function asStackDraft(value: unknown): StackDraft | undefined {
    if (typeof value !== "object" || value === null || Array.isArray(value) || (value as {type?: unknown}).type !== "stack") return undefined;
    const stack = value as Record<string, unknown>;
    return typeof stack.minimumLength === "number" ? (stack as StackDraft) : undefined;
}

function describeStackLength(stack: StackDraft): string {
    if (stack.maximumLength === undefined) return `length ${stack.minimumLength}+`;
    if (stack.maximumLength === stack.minimumLength) return `fixed length ${stack.minimumLength}`;
    return `length ${stack.minimumLength}–${stack.maximumLength}`;
}

// Stacks are persisted as first-class `stack` constraints, not as a UI-only shorthand for repeated
// sequences.  Keeping the visual editor and the raw constraints textarea side by side means presets
// remain inspectable/editable while common stack work never requires hand-authoring JSON.
function StackConstraintsEditor({reelIndex, entry, symbols, mutate}: {reelIndex: number; entry: Record<string, unknown>; symbols: string[]; mutate: BlueprintMutate}) {
    const constraints = Array.isArray(entry.constraints) ? entry.constraints : [];
    const stacks = constraints.flatMap((constraint, index) => {
        const stack = asStackDraft(constraint);
        return stack === undefined ? [] : [{index, stack}];
    });
    const [editingIndex, setEditingIndex] = useState<number>();
    const [eligibleSymbols, setEligibleSymbols] = useState<string[]>([]);
    const [lengthMode, setLengthMode] = useState<"fixed" | "range">("fixed");
    const [minimumLength, setMinimumLength] = useState<number | string>(2);
    const [maximumLength, setMaximumLength] = useState<number | string>(3);
    const [stackCount, setStackCount] = useState<number | string>(1);
    const [minimumSpacing, setMinimumSpacing] = useState<number | string>("");
    const [visibleWindowRows, setVisibleWindowRows] = useState<number | string>("");
    const [maximumSymbolsInWindow, setMaximumSymbolsInWindow] = useState<number | string>("");

    const replaceConstraints = (next: unknown[]): void => mutate((blueprint) => setReelStripGenerationConstraints(blueprint, reelIndex, next));
    const reset = (): void => {
        setEditingIndex(undefined);
        setEligibleSymbols([]);
        setLengthMode("fixed");
        setMinimumLength(2);
        setMaximumLength(3);
        setStackCount(1);
        setMinimumSpacing("");
        setVisibleWindowRows("");
        setMaximumSymbolsInWindow("");
    };
    const number = (value: number | string): number | undefined => typeof value === "number" && Number.isFinite(value) ? value : undefined;
    const save = (forbid = false): void => {
        const min = number(minimumLength);
        const max = lengthMode === "range" ? number(maximumLength) : min;
        const count = number(stackCount);
        const spacing = number(minimumSpacing);
        const rows = number(visibleWindowRows);
        const windowMaximum = number(maximumSymbolsInWindow);
        if (min === undefined || min < 2 || max === undefined || max < min || (!forbid && (count === undefined || count < 1)) || (rows === undefined) !== (windowMaximum === undefined)) return;
        const stack: StackDraft = {
            type: "stack",
            minimumLength: min,
            ...(max === min ? {} : {maximumLength: max}),
            ...(eligibleSymbols.length === 0 ? {} : {symbolIds: eligibleSymbols}),
            ...(forbid ? {maximumStacks: 0} : {minimumStacks: count, maximumStacks: count}),
            ...(spacing === undefined ? {} : {minimumSpacing: spacing}),
            ...(rows === undefined ? {} : {visibleWindowRows: rows, maximumSymbolsInWindow: windowMaximum}),
        };
        const next = [...constraints];
        if (editingIndex === undefined) next.push(stack);
        else next[editingIndex] = stack;
        replaceConstraints(next);
        reset();
    };
    const edit = (index: number, stack: StackDraft): void => {
        setEditingIndex(index);
        setEligibleSymbols(stack.symbolIds ?? []);
        setLengthMode(stack.maximumLength === undefined || stack.maximumLength === stack.minimumLength ? "fixed" : "range");
        setMinimumLength(stack.minimumLength);
        setMaximumLength(stack.maximumLength ?? stack.minimumLength);
        setStackCount(stack.minimumStacks ?? 1);
        setMinimumSpacing(stack.minimumSpacing ?? "");
        setVisibleWindowRows(stack.visibleWindowRows ?? "");
        setMaximumSymbolsInWindow(stack.maximumSymbolsInWindow ?? "");
    };
    const move = (from: number, to: number): void => {
        if (to < 0 || to >= constraints.length) return;
        const next = [...constraints];
        [next[from], next[to]] = [next[to], next[from]];
        replaceConstraints(next);
    };

    return (
        <PageSection legend="Stack constraints">
            <Text size="sm" c="dimmed" mb="xs">
                Same-symbol runs with optional length, count, spacing, and window limits.
            </Text>
            {stacks.length === 0 ? <Text size="sm" c="dimmed" mb="xs">No stack constraints yet.</Text> : (
                <List size="sm" mb="sm">
                    {stacks.map(({index, stack}, stackIndex) => (
                        <List.Item key={index}>
                            Stack {stackIndex + 1}: {stack.symbolIds?.join(", ") ?? "any symbol"}, {describeStackLength(stack)}, {stack.maximumStacks === 0 ? "no stacks allowed" : `${stack.minimumStacks ?? 0} required`}
                            <Group gap="xs" mt={4}>
                                <Button size="compact-xs" variant="default" onClick={() => edit(index, stack)}>Edit</Button>
                                <Button size="compact-xs" variant="default" disabled={index === 0} onClick={() => move(index, index - 1)}>Move up</Button>
                                <Button size="compact-xs" variant="default" disabled={index === constraints.length - 1} onClick={() => move(index, index + 1)}>Move down</Button>
                                <Button size="compact-xs" variant="default" onClick={() => {
                                    const next = [...constraints];
                                    next.splice(index + 1, 0, {...stack, minimumStacks: 1, maximumStacks: 1});
                                    replaceConstraints(next);
                                }}>Split</Button>
                                <Button size="compact-xs" color="red" variant="default" onClick={() => replaceConstraints(constraints.filter((_, constraintIndex) => constraintIndex !== index))}>Remove</Button>
                            </Group>
                        </List.Item>
                    ))}
                </List>
            )}
            <QuickActions>
                <MultiSelect aria-label={`Eligible stack symbols for reel ${reelIndex + 1}`} placeholder="Eligible symbols (all when empty)" data={symbols} value={eligibleSymbols} onChange={setEligibleSymbols} clearable />
                <Radio.Group aria-label={`Stack length mode for reel ${reelIndex + 1}`} value={lengthMode} onChange={(value) => setLengthMode(value as "fixed" | "range")}>
                    <Group gap="xs"><Radio value="fixed" label="Fixed length" /><Radio value="range" label="Length range" /></Group>
                </Radio.Group>
                <NumberInput aria-label={`Stack minimum length for reel ${reelIndex + 1}`} label="Stack length" min={2} step={1} value={minimumLength} onChange={setMinimumLength} />
                {lengthMode === "range" && <NumberInput aria-label={`Stack maximum length for reel ${reelIndex + 1}`} label="Maximum length" min={2} step={1} value={maximumLength} onChange={setMaximumLength} />}
                <NumberInput aria-label={`Stack count for reel ${reelIndex + 1}`} label="Add N stacks" min={1} step={1} value={stackCount} onChange={setStackCount} />
                <NumberInput aria-label={`Stack spacing for reel ${reelIndex + 1}`} label="Minimum spacing (optional)" min={1} step={1} value={minimumSpacing} onChange={setMinimumSpacing} />
                <NumberInput aria-label={`Stack visible window rows for reel ${reelIndex + 1}`} label="Visible window rows (optional)" min={1} step={1} value={visibleWindowRows} onChange={setVisibleWindowRows} />
                <NumberInput aria-label={`Maximum stack symbols visible for reel ${reelIndex + 1}`} label="Max stack symbols visible" min={0} step={1} value={maximumSymbolsInWindow} onChange={setMaximumSymbolsInWindow} />
                <Button variant="default" onClick={() => save()}>{editingIndex === undefined ? "Add stack rule" : "Save stack rule"}</Button>
                <Button variant="default" onClick={() => save(true)}>No stacks</Button>
                {editingIndex !== undefined && <Button variant="subtle" onClick={reset}>Cancel stack edit</Button>}
            </QuickActions>
        </PageSection>
    );
}

function GeneratedEditor({
    reelIndex,
    entry,
    symbols,
    mutate,
    drafts,
    issues,
}: {
    reelIndex: number;
    entry: Record<string, unknown>;
    symbols: string[];
    mutate: BlueprintMutate;
    drafts: ReelStripGenerationDraftsRef;
    issues: DraftIssue[];
}) {
    const sourceMode = getReelStripGenerationSourceMode(entry);
    // Bumped only by the "Auto" button below -- remounts the Length NumberInput so its own uncontrolled
    // `defaultValue` picks up the programmatically computed length.
    const [lengthKey, setLengthKey] = useState(0);
    const autoLength = computeReelStripGenerationAutoLength(entry);
    const countLength = Object.values(asRecord(entry.symbolCounts)).reduce<number>((sum, value) => sum + (typeof value === "number" ? value : 0), 0);
    const consumedOccurrences = (Array.isArray(entry.constraints) ? entry.constraints : []).reduce<number>((total, constraint) => {
        const stack = asStackDraft(constraint);
        return total + (stack === undefined ? 0 : stack.minimumLength * (stack.minimumStacks ?? 0));
    }, 0);
    const lockedCount = Object.keys(asRecord(entry.lockedPositions)).length;
    const constraintCount = Array.isArray(entry.constraints) ? entry.constraints.length : 0;
    const activeSource = asRecord(sourceMode === "symbolCounts" ? entry.symbolCounts : entry.symbolWeights);
    const distributionEntries = Object.entries(activeSource).filter((entry): entry is [string, number] => typeof entry[1] === "number");
    const distributionTotal = distributionEntries.reduce((sum, [, value]) => sum + (Number.isFinite(value) && value > 0 ? value : 0), 0);
    const currentLength = sourceMode === "symbolCounts"
        ? countLength
        : (typeof entry.length === "number" ? entry.length : undefined);
    const seedLabel = typeof entry.seed === "number" ? String(entry.seed) : "—";
    const advancedSummary = `seed ${seedLabel}, ${lockedCount} lock${lockedCount === 1 ? "" : "s"}, ${constraintCount} rule${constraintCount === 1 ? "" : "s"}, ${typeof entry.maxAttempts === "number" ? `max ${entry.maxAttempts} attempts` : "default attempts"}`;

    return (
        <div>
            <div className="studio-reel-generated-guide">
                <div className="studio-reel-flow" aria-hidden="true">
                    <span className="studio-reel-flow-node">
                        {sourceMode === "symbolCounts" ? <IconListDetails size={14} stroke={1.7} /> : <IconChartBar size={14} stroke={1.7} />}
                        {sourceMode === "symbolCounts" ? "Counts" : "Weights"}
                    </span>
                    <span className="studio-reel-flow-arrow">→</span>
                    <span className="studio-reel-flow-node">{currentLength === undefined ? "Length ?" : `${currentLength} stops`}</span>
                    <span className="studio-reel-flow-arrow">→</span>
                    <span className="studio-reel-flow-node">Seed {seedLabel}</span>
                    <span className="studio-reel-flow-arrow">→</span>
                    <span className="studio-reel-flow-node"><IconCards size={14} stroke={1.7} /> Generated strip</span>
                </div>
                <Text size="xs" c="dimmed">
                    Counts fix stops per symbol; weights set relative frequency. Seed and rules make order reproducible.
                </Text>
            </div>
            <div className="studio-reel-config-block">
                <Text fw={600} size="sm" mb="xs">Symbol source</Text>
                <Radio.Group
                    value={sourceMode}
                    onChange={(value) => mutate((b) => setReelStripGenerationSourceMode(b, drafts.current, reelIndex, value as "symbolCounts" | "symbolWeights"))}
                >
                    <div className="studio-reel-generated-source-grid">
                        <div className="studio-reel-generated-source-option" data-selected={sourceMode === "symbolCounts" ? "true" : "false"}>
                            <Radio value="symbolCounts" label="Counts" />
                            <Text size="xs" c="dimmed">Exact stops; length = total.</Text>
                        </div>
                        <div className="studio-reel-generated-source-option" data-selected={sourceMode === "symbolWeights" ? "true" : "false"}>
                            <Radio value="symbolWeights" label="Weights" />
                            <Text size="xs" c="dimmed">Relative share; rounds to chosen length.</Text>
                        </div>
                    </div>
                </Radio.Group>

                {sourceMode === "symbolCounts" ? (
                    <div className="studio-reel-length-row">
                        <div>
                            <Text size="xs" c="dimmed">Length (derived from counts)</Text>
                            <Text fw={700} size="lg">{countLength} stop{countLength === 1 ? "" : "s"}</Text>
                            <Text size="xs" c="dimmed">Sum of counts below.</Text>
                        </div>
                        {issueFor(issues, "symbolCounts") && <Text role="alert" size="xs" c="red">{issueFor(issues, "symbolCounts")}</Text>}
                    </div>
                ) : (
                    <QuickActions>
                        <NumberInput
                            key={lengthKey}
                            label="Length"
                            description="Number of stops on this reel."
                            min={1}
                            step={1}
                            defaultValue={typeof entry.length === "number" ? entry.length : undefined}
                            error={issueFor(issues, "length")}
                            onBlur={(event) => {
                                const value = Number(event.currentTarget.value);
                                if (Number.isFinite(value)) mutate((b) => setReelStripGenerationLength(b, reelIndex, value));
                            }}
                        />
                        <Button
                            variant="default"
                            size="sm"
                            aria-label={`Set reel ${reelIndex + 1} length automatically from its own counts/weights`}
                            disabled={autoLength === undefined}
                            onClick={() => {
                                if (autoLength !== undefined) {
                                    mutate((b) => setReelStripGenerationLength(b, reelIndex, autoLength));
                                    setLengthKey((key) => key + 1);
                                }
                            }}
                        >
                            Auto length
                        </Button>
                    </QuickActions>
                )}

                {distributionEntries.length > 0 && distributionTotal > 0 && (
                    <div className="studio-reel-weight-overview">
                        <Group justify="space-between" align="baseline" gap="xs" mb={6} wrap="wrap">
                            <Text fw={600} size="sm">{sourceMode === "symbolCounts" ? "Stop distribution" : "Weight share"}</Text>
                            <Text size="xs" c="dimmed">
                                {sourceMode === "symbolCounts"
                                    ? `${distributionTotal} total stop${distributionTotal === 1 ? "" : "s"}`
                                    : `${distributionTotal} total weight`}
                            </Text>
                        </Group>
                        <div className="studio-reel-weight-stack" aria-hidden="true">
                            {distributionEntries.map(([symbolId, value], index) => (
                                <span
                                    key={symbolId}
                                    className={`studio-reel-weight-segment segment-${index % 5}`}
                                    style={{flexGrow: Math.max(0.01, value)}}
                                    title={`${symbolId}: ${Math.round((value / distributionTotal) * 100)}%`}
                                />
                            ))}
                        </div>
                        <div className="studio-reel-weight-legend">
                            {distributionEntries.map(([symbolId, value], index) => (
                                <span key={symbolId}>
                                    <i className={`studio-reel-weight-swatch segment-${index % 5}`} />
                                    {symbolId} <strong>{Math.round((value / distributionTotal) * 100)}%</strong>
                                </span>
                            ))}
                        </div>
                    </div>
                )}

                <SourceTable reelIndex={reelIndex} entry={entry} symbols={symbols} mutate={mutate} issues={issues} />
                {sourceMode === "symbolCounts" && consumedOccurrences > 0 && (
                    <Text size="sm" c="dimmed" mt="xs">Stack rules consume at least {consumedOccurrences} counted occurrence(s).</Text>
                )}
            </div>

            <GeneratedReelTools reelIndex={reelIndex} entry={entry} symbols={symbols} mutate={mutate} />

            <AdvancedDisclosure detail={advancedSummary} label="advanced settings">
                <Text size="xs" c="dimmed" mb="xs">
                    Seed fixes order; max attempts bounds retries; locks pin stops; rules constrain spacing.
                </Text>
                <QuickActions>
                    <NumberInput
                        label="Seed"
                        description="Same seed and source produce the same strip."
                        step={1}
                        defaultValue={typeof entry.seed === "number" ? entry.seed : undefined}
                        error={issueFor(issues, "seed")}
                        onBlur={(event) => {
                            const value = Number(event.currentTarget.value);
                            if (Number.isFinite(value)) {
                                mutate((b) => setReelStripGenerationSeed(b, reelIndex, value));
                            }
                        }}
                    />
                    <NumberInput
                        label="Max attempts"
                        description="Optional safety limit for generation."
                        placeholder="default"
                        min={1}
                        step={1}
                        defaultValue={typeof entry.maxAttempts === "number" ? entry.maxAttempts : undefined}
                        onBlur={(event) => {
                            const raw = event.currentTarget.value.trim();
                            mutate((b) => setReelStripGenerationMaxAttempts(b, reelIndex, raw.length === 0 ? undefined : Number(raw)));
                        }}
                    />
                </QuickActions>
                <LockedPositions reelIndex={reelIndex} entry={entry} symbols={symbols} mutate={mutate} issues={issues} />
                <CommonConstraintsEditor reelIndex={reelIndex} entry={entry} symbols={symbols} mutate={mutate} />
                <StackConstraintsEditor reelIndex={reelIndex} entry={entry} symbols={symbols} mutate={mutate} />
                <AdvancedDisclosure label="constraints JSON">
                    <ConstraintsJsonEditor reelIndex={reelIndex} entry={entry} mutate={mutate} issues={issues} />
                </AdvancedDisclosure>
            </AdvancedDisclosure>
        </div>
    );
}

export function DiagnosticsList({diagnostics}: {diagnostics: ReelStripGenerationDiagnostic[]}) {
    if (diagnostics.length === 0) {
        return null;
    }
    return (
        <PageSection legend={`Generation attempts (${diagnostics.length})`}>
            {diagnostics.map((diagnostic) => (
                <div key={diagnostic.attempt}>
                    <Text size="sm">
                        Attempt {diagnostic.attempt}
                        {diagnostic.accepted ? " — accepted" : ""}
                        {diagnostic.score !== undefined ? ` (score ${diagnostic.score})` : ""}
                    </Text>
                    {diagnostic.violations.length > 0 && (
                        <List size="sm" spacing={2} mb="xs">
                            {diagnostic.violations.map((violation, index) => (
                                <List.Item key={index}>
                                    {violation.constraintId}: {violation.message}
                                </List.Item>
                            ))}
                        </List>
                    )}
                </div>
            ))}
        </PageSection>
    );
}

export function AnalysisTable({analysis}: {analysis: ReelStripAnalysis}) {
    const symbolIds = Object.keys(analysis.symbolCounts);
    if (symbolIds.length === 0) {
        return <EmptyState message="No symbols on this strip yet." />;
    }
    return (
        <Table.ScrollContainer minWidth={480}>
            <Table>
                <Table.Thead>
                    <Table.Tr>
                        <Table.Th>Symbol</Table.Th>
                        <Table.Th>Count</Table.Th>
                        <Table.Th>Frequency</Table.Th>
                        <Table.Th>Min circular distance</Table.Th>
                        <Table.Th>Max circular distance</Table.Th>
                        <Table.Th>Max consecutive</Table.Th>
                    </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                    {symbolIds.map((symbolId) => (
                        <Table.Tr key={symbolId}>
                            <Table.Td>{symbolId}</Table.Td>
                            <Table.Td>{analysis.symbolCounts[symbolId]}</Table.Td>
                            <Table.Td>{(analysis.symbolFrequencies[symbolId] ?? 0).toFixed(3)}</Table.Td>
                            <Table.Td>{analysis.minimumCircularDistances[symbolId] ?? "—"}</Table.Td>
                            <Table.Td>{analysis.maximumCircularDistances[symbolId] ?? "—"}</Table.Td>
                            <Table.Td>{analysis.maximumConsecutiveOccurrences[symbolId] ?? "—"}</Table.Td>
                        </Table.Tr>
                    ))}
                </Table.Tbody>
            </Table>
        </Table.ScrollContainer>
    );
}

function AdvancedReelDetails({draftEntry, reelPreview}: {draftEntry: Record<string, unknown>; reelPreview: StudioReelStripGenerationReelView | undefined}) {
    return (
        <AdvancedDisclosure detail="raw draft config, raw preview response">
            <Text size="sm" fw={600} mb={4}>
                Draft reelStripGeneration entry
            </Text>
            <CodeBlock>{JSON.stringify(draftEntry, null, 2)}</CodeBlock>
            {reelPreview && (
                <div>
                    <Text size="sm" fw={600} mt="sm" mb={4}>
                        Raw preview response for this reel
                    </Text>
                    <CodeBlock>{JSON.stringify(reelPreview, null, 2)}</CodeBlock>
                </div>
            )}
        </AdvancedDisclosure>
    );
}

// The Reel Strip Modeler -- the app's most complex sub-feature. Select reel -> Edit or generate ->
// Inspect diagnostics -> Preview stop windows -> Apply: every reel is edited as a local draft (a plain
// clone of its own reelStripGeneration entry) that never touches the shared blueprint until the explicit
// Apply action commits it via applyReelStripGenerationEntry -- Check & Preview, diagnostics, the
// frequency/statistics summary, and the stop-window visualization all run against this draft (spliced
// into a throwaway copy of the real blueprint for the actual API call), never the applied blueprint
// itself, so freely experimenting with a reel's config can never leave a half-edited blueprint behind.
// `revision` is BlueprintEditorState's own monotonic counter (see blueprintEditorState.ts); any change to
// it invalidates a previously-shown preview (an edit elsewhere in the form may affect this reel's own
// blueprint-level errors/warnings) without discarding the current reel's own in-progress draft. A
// wholesale blueprint replace (New/Load) instead remounts this whole component via the parent's own
// `key={formGeneration}` (see useBlueprintEditor's own doc comment), which is what resets reel
// selection/draft/preview back to nothing on a genuinely different blueprint.
export function ReelStripGenerationEditor({
    blueprint,
    mutate,
    drafts,
    revision,
}: {
    blueprint: Record<string, unknown>;
    mutate: BlueprintMutate;
    drafts: ReelStripGenerationDraftsRef;
    revision: number;
}) {
    const fetchImpl = useStudioApi();
    const confirm = useConfirm();
    const entries = asReelStripGenerationEntries(blueprint.reelStripGeneration);
    const symbols = asStringList(blueprint.symbols);
    const wilds = asStringList(blueprint.wilds);
    const scatters = asStringList(blueprint.scatters);
    const artwork = symbolArtworkFromBlueprint(blueprint);
    const defaultRows = typeof blueprint.rows === "number" && blueprint.rows > 0 ? blueprint.rows : 3;

    const [selectedReelIndex, setSelectedReelIndex] = useState<number>();
    const [draftEntry, setDraftEntry] = useState<Record<string, unknown>>();
    // Bumped only when a *fresh* draft is loaded wholesale -- a reel switch or a Discard -- never by an
    // ordinary field edit within the current session. Used as (part of) a `key` on the field editors so
    // every uncontrolled input in that subtree remounts and picks up the fresh draft's own values.
    const [draftGeneration, setDraftGeneration] = useState(0);
    const [preview, setPreview] = useState<ReelStripGenerationPreviewView>({status: "idle"});
    const [draftIssues, setDraftIssues] = useState<DraftIssue[]>([]);
    const [copySourceReelIndex, setCopySourceReelIndex] = useState<string | null>(null);
    const {begin: beginResolve, end: endResolve} = useDoubleSubmitGuard();

    // A local staleness signal alongside `revision` -- reel switches and draft edits don't touch the
    // shared blueprint (so they never bump `revision`), but must still invalidate a Check & Preview
    // request already in flight for a *different* reel or an *earlier* draft.
    const requestIdRef = useRef(0);
    const revisionRef = useRef(revision);
    useEffect(() => {
        revisionRef.current = revision;
    }, [revision]);

    const appliedEntry = selectedReelIndex !== undefined ? entries[selectedReelIndex] : undefined;
    const isDirty = draftEntry !== undefined && appliedEntry !== undefined && hasReelStripGenerationDraftChanged(draftEntry, appliedEntry);

    const invalidatePendingPreview = useCallback((): void => {
        requestIdRef.current++;
        setPreview({status: "idle"});
        endResolve();
    }, [endResolve]);

    // Any blueprint change invalidates a previously shown preview. Never touches the current reel
    // selection or its own draft: an edit elsewhere in the form only means this work needs re-checking.
    useEffect(() => {
        invalidatePendingPreview();
    }, [invalidatePendingPreview, revision]);

    // A reel disappearing from the registry (fewer reels configured elsewhere, e.g. "Reels" reduced in
    // Layout) leaves nothing left to model -- return to the reel picker.
    useEffect(() => {
        if (selectedReelIndex !== undefined && entries[selectedReelIndex] === undefined) {
            setSelectedReelIndex(undefined);
            setDraftEntry(undefined);
            setDraftIssues([]);
        }
    }, [entries, selectedReelIndex]);

    function selectReel(reelIndex: number): void {
        if (reelIndex === selectedReelIndex) return;
        const proceed = (discardedReelIndex?: number): void => {
            if (discardedReelIndex !== undefined) {
                drafts.current.delete(discardedReelIndex);
            }
            invalidatePendingPreview();
            setSelectedReelIndex(reelIndex);
            setDraftEntry(cloneRecord(entries[reelIndex]));
            setDraftIssues([]);
            setCopySourceReelIndex(null);
            setDraftGeneration((generation) => generation + 1);
        };
        if (isDirty && selectedReelIndex !== undefined) {
            const leavingReelIndex = selectedReelIndex;
            confirm(`Reel ${leavingReelIndex + 1} has unapplied changes. Discard them and switch to Reel ${reelIndex + 1}?`, () => proceed(leavingReelIndex));
        } else {
            proceed();
        }
    }

    // Every field editor above still calls `mutate((b) => someSetter(b, reelIndex, ...))` completely
    // unchanged -- this just points that same call at a scratch stand-in built from the *current* draft
    // instead of the shared blueprint, and reads the result back out. Any edit also clears a preview
    // that described the previous draft.
    const localMutate: BlueprintMutate = (fn) => {
        if (selectedReelIndex === undefined) {
            return;
        }
        invalidatePendingPreview();
        setDraftIssues([]);
        setDraftEntry((prevEntry) => {
            if (prevEntry === undefined) {
                return prevEntry;
            }
            const scratch = makeScratchBlueprint(selectedReelIndex, cloneRecord(prevEntry));
            fn(scratch);
            const next = (scratch.reelStripGeneration as Record<string, unknown>[])[selectedReelIndex];
            // Counts define occurrences, therefore their sum is the only truthful generated length.
            // Persist the derived value with the draft so preview, Build and a reopened reel all consume
            // the same representation rather than a stale hand-entered length.
            if (next.type === "generated" && getReelStripGenerationSourceMode(next) === "symbolCounts") {
                next.length = Object.values(asRecord(next.symbolCounts)).reduce<number>((sum, value) => sum + (typeof value === "number" ? value : 0), 0);
            }
            return next;
        });
    };

    function checkAndPreview(): void {
        if (selectedReelIndex === undefined || draftEntry === undefined || !beginResolve()) {
            return;
        }
        const issues = validateDraftEntry(draftEntry, symbols);
        if (issues.length > 0) {
            endResolve();
            setDraftIssues(issues);
            return;
        }
        const requestId = ++requestIdRef.current;
        const requestedRevision = revision;
        const isStale = (): boolean => requestId !== requestIdRef.current || isStaleReelStripGenerationRequest(requestedRevision, revisionRef.current);
        const previewEntry = cloneRecord(draftEntry);
        if (previewEntry.type === "generated" && getReelStripGenerationSourceMode(previewEntry) === "symbolCounts") {
            previewEntry.length = Object.values(asRecord(previewEntry.symbolCounts)).reduce<number>((sum, value) => sum + (typeof value === "number" ? value : 0), 0);
        }
        const scratchEntries = [...entries];
        scratchEntries[selectedReelIndex] = previewEntry;
        const previewBlueprint = {...blueprint, reelStripGeneration: scratchEntries};

        setPreview({status: "loading"});
        previewReelStripGeneration(fetchImpl, previewBlueprint)
            .then((result) => {
                if (isStale()) {
                    return;
                }
                endResolve();
                setPreview(result);
            })
            .catch((error: unknown) => {
                if (isStale()) {
                    return;
                }
                endResolve();
                setPreview({status: "error", message: errorMessage(error)});
            });
    }

    function applyDraft(): void {
        if (selectedReelIndex === undefined || draftEntry === undefined) {
            return;
        }
        const issues = validateDraftEntry(draftEntry, symbols);
        if (issues.length > 0) {
            setDraftIssues(issues);
            return;
        }
        const entryToApply = cloneRecord(draftEntry);
        if (entryToApply.type === "generated" && getReelStripGenerationSourceMode(entryToApply) === "symbolCounts") {
            entryToApply.length = Object.values(asRecord(entryToApply.symbolCounts)).reduce<number>((sum, value) => sum + (typeof value === "number" ? value : 0), 0);
        }
        mutate((b) => applyReelStripGenerationEntry(b, selectedReelIndex, entryToApply));
        notifications.show({
            color: "teal",
            title: "Reel updated",
            message: `Reel ${selectedReelIndex + 1} was updated in the design draft. Save game to keep it.`,
        });
    }

    function discardDraft(): void {
        if (selectedReelIndex === undefined || appliedEntry === undefined) {
            return;
        }
        drafts.current.delete(selectedReelIndex);
        invalidatePendingPreview();
        setDraftEntry(cloneRecord(appliedEntry));
        setDraftIssues([]);
        setDraftGeneration((generation) => generation + 1);
    }

    // Replaces the current reel's own draft wholesale with another reel's applied entry -- a starting
    // point to tweak from, never auto-applied itself.
    function copyFromReel(sourceReelIndex: number): void {
        if (selectedReelIndex === undefined || entries[sourceReelIndex] === undefined) {
            return;
        }
        const proceed = (): void => {
            drafts.current.delete(selectedReelIndex);
            invalidatePendingPreview();
            setDraftEntry(cloneRecord(entries[sourceReelIndex]));
            setDraftIssues([]);
            setDraftGeneration((generation) => generation + 1);
        };
        if (isDirty) {
            confirm(`Reel ${selectedReelIndex + 1} has unapplied changes. Discard them and copy Reel ${sourceReelIndex + 1}'s configuration in?`, proceed);
        } else {
            proceed();
        }
    }

    function copyDraftToAllReels(): void {
        if (selectedReelIndex === undefined || draftEntry === undefined || entries.length < 2) {
            return;
        }
        const count = entries.length;
        const entryToCopy = cloneRecord(draftEntry);
        const apply = (): void => {
            drafts.current.clear();
            invalidatePendingPreview();
            setDraftIssues([]);
            setDraftGeneration((generation) => generation + 1);
            mutate((blueprint) => {
                for (let index = 0; index < count; index += 1) {
                    applyReelStripGenerationEntry(blueprint, index, cloneRecord(entryToCopy));
                }
            });
            setCopySourceReelIndex(null);
            notifications.show({
                color: "teal",
                title: "Configuration copied",
                message: `Reel ${selectedReelIndex + 1}'s configuration was copied to all ${count} reels.`,
            });
        };
        const message = isDirty
            ? `Copy Reel ${selectedReelIndex + 1}'s draft configuration to all ${count} reels, including your unapplied changes? This replaces every other reel's configuration.`
            : `Copy Reel ${selectedReelIndex + 1}'s configuration to all ${count} reels? This replaces every other reel's configuration.`;
        confirm(message, apply);
    }

    const copySourceIndex = copySourceReelIndex === null ? undefined : Number(copySourceReelIndex);
    const copySourceEntry = copySourceIndex === undefined ? undefined : entries[copySourceIndex];

    const reelPreview: StudioReelStripGenerationReelView | undefined =
        preview.status === "ok" && selectedReelIndex !== undefined ? preview.reels.find((r) => r.reelIndex === selectedReelIndex) : undefined;
    const resolvedReelPreview = reelPreview !== undefined && (reelPreview.type === "literal" || reelPreview.success) ? reelPreview : undefined;
    const strip = resolvedReelPreview?.strip;
    const analysis = resolvedReelPreview?.analysis;

    return (
        <PageSection legend="Per-reel modeler">
            <Text size="sm" c="dimmed" mb="sm">
                Edit one reel at a time. Changes stay unapplied until Use changes.
            </Text>
            {entries.length === 0 ? (
                <EmptyState message="No reels configured yet. Set the number of reels in Layout first." />
            ) : (
                <>
                    <div className="studio-reel-picker" role="group" aria-label="Choose a reel">
                        {entries.map((entry, reelIndex) => {
                            const selected = reelIndex === selectedReelIndex;
                            return (
                                <UnstyledButton
                                    key={reelIndex}
                                    id={`reel-modeler-select-${reelIndex + 1}`}
                                    type="button"
                                    className="studio-reel-picker-item"
                                    data-selected={selected ? "true" : "false"}
                                    aria-label={`Select reel ${reelIndex + 1}`}
                                    aria-pressed={selected}
                                    onClick={() => selectReel(reelIndex)}
                                >
                                    <Group gap={6} justify="space-between" wrap="nowrap" w="100%">
                                        <Text fw={600} size="sm" style={{whiteSpace: "nowrap"}}>Reel {reelIndex + 1}</Text>
                                        {selected && isDirty && <Badge size="xs" color="yellow" px={5} tt="none">Edited</Badge>}
                                    </Group>
                                    <Text size="xs" c="dimmed">{describeReelStripGenerationEntrySummary(entry)}</Text>
                                    <ReelSymbolTokens
                                        symbols={previewSymbolsForEntry(entry)}
                                        wilds={wilds}
                                        scatters={scatters}
                                        max={8}
                                        emptyLabel={entry.type === "literal" ? "Empty literal strip" : "No source symbols yet"}
                                        ariaLabel={`Reel ${reelIndex + 1} preview`}
                                    />
                                </UnstyledButton>
                            );
                        })}
                    </div>

                    {selectedReelIndex !== undefined && draftEntry !== undefined && (
                        <div className="studio-reel-editor" data-pokie-reel-editor="true">
                            <Group gap="xs" mb="sm" wrap="wrap" align="center">
                                <Text fw={600} size="lg">Reel {selectedReelIndex + 1}</Text>
                                {isDirty && <Badge size="sm" color="yellow">Unapplied changes</Badge>}
                            </Group>
                            {entries.length > 1 && (
                                <div className="studio-reel-tools studio-reel-tools--single">
                                    <div className="studio-reel-tool-group">
                                        <Text size="xs" fw={700} c="dimmed" tt="uppercase" className="studio-reel-tool-label">Copy between reels</Text>
                                        <Group gap="xs" wrap="wrap">
                                            <Select
                                                size="xs"
                                                w={260}
                                                aria-label="Copy configuration from reel"
                                                placeholder="Copy from reel…"
                                                data={entries
                                                    .map((entry, index) => (index === selectedReelIndex ? null : {
                                                        value: String(index),
                                                        label: `Reel ${index + 1} · ${describeReelStripGenerationEntrySummary(entry)}`,
                                                    }))
                                                    .filter((entry): entry is {value: string; label: string} => entry !== null)}
                                                value={copySourceReelIndex}
                                                onChange={setCopySourceReelIndex}
                                            />
                                            <Button
                                                size="xs"
                                                variant="default"
                                                disabled={copySourceReelIndex === null}
                                                onClick={() => {
                                                    if (copySourceReelIndex === null) {
                                                        return;
                                                    }
                                                    copyFromReel(Number(copySourceReelIndex));
                                                    setCopySourceReelIndex(null);
                                                }}
                                            >
                                                Copy to this reel
                                            </Button>
                                            <Button
                                                size="xs"
                                                variant="default"
                                                leftSection={<IconCopy size={14} stroke={1.8} aria-hidden="true" />}
                                                onClick={copyDraftToAllReels}
                                            >
                                                Copy to all reels
                                            </Button>
                                        </Group>
                                        {copySourceEntry !== undefined && (
                                            <div className="studio-reel-copy-preview">
                                                <Text size="xs" c="dimmed" mb={4}>
                                                    {copySourceEntry.type === "literal" ? "Source preview" : "Source symbols"} · {describeReelStripGenerationEntrySummary(copySourceEntry)}
                                                </Text>
                                                <ReelSymbolTokens
                                                    symbols={previewSymbolsForEntry(copySourceEntry)}
                                                    wilds={wilds}
                                                    scatters={scatters}
                                                    max={16}
                                                    emptyLabel="The source reel has no symbols."
                                                />
                                            </div>
                                        )}
                                    </div>
                                </div>
                            )}
                            <Radio.Group
                                value={draftEntry.type === "generated" ? "generated" : "literal"}
                                onChange={(value) => localMutate((b) => setReelStripGenerationEntryType(b, drafts.current, selectedReelIndex, value as "literal" | "generated"))}
                            >
                                <Group gap="lg" mb="sm">
                                    <Radio value="literal" label="Literal" />
                                    <Radio value="generated" label="Generated" />
                                </Group>
                            </Radio.Group>
                            {draftEntry.type === "generated" ? (
                                <GeneratedEditor
                                    key={`${selectedReelIndex}-${draftGeneration}`}
                                    reelIndex={selectedReelIndex}
                                    entry={draftEntry}
                                    symbols={symbols}
                                    mutate={localMutate}
                                    drafts={drafts}
                                    issues={draftIssues}
                                />
                            ) : (
                                <LiteralStripEditor key={`${selectedReelIndex}-${draftGeneration}`} reelIndex={selectedReelIndex} entry={draftEntry} symbols={symbols} wilds={wilds} scatters={scatters} mutate={localMutate} issues={draftIssues} />
                            )}

                            {draftIssues.length > 0 && (
                                <Alert color="red" variant="light" title="Fix these fields before continuing" mt="sm" data-pokie-reel-draft-issues="true">
                                    <List size="sm" spacing={2}>
                                        {draftIssues.map((issue, index) => <List.Item key={index}>{issue.message}</List.Item>)}
                                    </List>
                                </Alert>
                            )}

                            <Group gap="xs" mt="md" className="studio-reel-actions">
                                <Button aria-label="Check & preview" onClick={checkAndPreview} loading={preview.status === "loading"}>
                                    Check &amp; preview
                                </Button>
                                <Button id="reel-modeler-apply" aria-label="Apply" variant="default" onClick={applyDraft} disabled={!isDirty}>
                                    Use changes
                                </Button>
                                <Button variant="default" color="red" onClick={discardDraft} disabled={!isDirty}>
                                    Discard
                                </Button>
                            </Group>
                            {preview.status === "loading" && <LoadingState label="Checking reel…" />}
                            {preview.status === "error" && <ErrorState message={preview.message} />}
                            {preview.status === "ok" && (
                                <div className="studio-reel-preview">
                                    <PageSection legend="Preview result" variant="plain">
                                        {preview.warnings.length > 0 && (
                                            <Alert color="yellow" variant="light" mb="sm" title={`${preview.warnings.length} design warning${preview.warnings.length === 1 ? "" : "s"}`}>
                                                <Text size="sm">{describeReelIssue(preview.warnings[0]!.message)}</Text>
                                                {preview.warnings.length > 1 && (
                                                    <details className="studio-reel-warning-details">
                                                        <summary>Show all {preview.warnings.length} warnings</summary>
                                                        <List size="sm" spacing={2} mt="xs">
                                                            {preview.warnings.map((warning, index) => <List.Item key={index}>{describeReelIssue(warning.message)}</List.Item>)}
                                                        </List>
                                                    </details>
                                                )}
                                            </Alert>
                                        )}
                                        {preview.errors.length > 0 && (
                                            <AdvancedDisclosure detail={`${preview.errors.length} issue${preview.errors.length === 1 ? "" : "s"} elsewhere`} label="design issues">
                                                <IssueList title="Issues in other sections" issues={preview.errors} showCode={false} />
                                            </AdvancedDisclosure>
                                        )}

                                        {reelPreview === undefined && (
                                            <Alert color="orange" variant="light" icon={<IconAlertTriangle size={16} />} title="Could not resolve this reel" mb="sm">
                                                Check its fields above, then run Check &amp; preview again.
                                            </Alert>
                                        )}
                                        {reelPreview !== undefined && reelPreview.type === "literal" && (
                                            <Alert className="studio-success-alert" color="green" variant="light" icon={<IconCircleCheck size={16} />} title={`Literal strip · ${reelPreview.strip.length} stop${reelPreview.strip.length === 1 ? "" : "s"}`} mb="sm">
                                                The authored stop order is shown below.
                                            </Alert>
                                        )}
                                        {reelPreview !== undefined && reelPreview.type === "generated" && reelPreview.success && (
                                            <Alert className="studio-success-alert" color="green" variant="light" icon={<IconCircleCheck size={16} />} title="Generated successfully" mb="sm">
                                                Satisfied every constraint after {reelPreview.attemptsUsed} attempt(s).
                                            </Alert>
                                        )}
                                        {reelPreview !== undefined && reelPreview.type === "generated" && !reelPreview.success &&
                                            (reelPreview.attemptsUsed === 0 ? (
                                                <Alert color="orange" variant="light" icon={<IconAlertTriangle size={16} />} title="Configuration incomplete" mb="sm">
                                                    Fix the highlighted fields above, then run Check &amp; preview again.
                                                </Alert>
                                            ) : (
                                                <Alert color="red" variant="light" icon={<IconAlertTriangle size={16} />} title="Could not satisfy every constraint" mb="sm">
                                                    Tried {reelPreview.attemptsUsed} time(s). Relax a rule or adjust the source, then check again.
                                                </Alert>
                                            ))}
                                        {reelPreview !== undefined && reelPreview.type === "generated" && reelPreview.diagnostics.length > 0 && (
                                            <AdvancedDisclosure detail={`${reelPreview.diagnostics.length} attempt${reelPreview.diagnostics.length === 1 ? "" : "s"}`} label="generation diagnostics">
                                                <DiagnosticsList diagnostics={reelPreview.diagnostics} />
                                            </AdvancedDisclosure>
                                        )}

                                        {strip !== undefined && (
                                            <div className="studio-reel-resolved-preview">
                                                <Group justify="space-between" align="baseline" gap="xs" mb={6}>
                                                    <Text fw={600} size="sm">Resolved strip</Text>
                                                    <Text size="xs" c="dimmed">{strip.length} stop{strip.length === 1 ? "" : "s"} · stop 1 is the first token</Text>
                                                </Group>
                                                <ReelSymbolTokens symbols={strip} wilds={wilds} scatters={scatters} max={48} ariaLabel={`Resolved strip for reel ${selectedReelIndex + 1}`} />
                                            </div>
                                        )}

                                        {strip !== undefined && analysis !== undefined && (
                                            <>
                                                <PageSection legend="Frequency & statistics" variant="plain">
                                                    <AnalysisTable analysis={analysis} />
                                                </PageSection>
                                                <PageSection legend="Stop window preview" variant="plain">
                                                    <StopWindowPreview
                                                        key={selectedReelIndex}
                                                        strip={strip}
                                                        defaultRows={defaultRows}
                                                        wilds={wilds}
                                                        scatters={scatters}
                                                        artwork={artwork}
                                                    />
                                                </PageSection>
                                                <PageSection legend="Strip explorer" variant="plain">
                                                    <StripExplorer
                                                        strips={[strip]}
                                                        defaultRows={defaultRows}
                                                        wilds={wilds}
                                                        scatters={scatters}
                                                        artwork={artwork}
                                                    />
                                                </PageSection>
                                            </>
                                        )}

                                        <AdvancedReelDetails draftEntry={draftEntry} reelPreview={reelPreview} />
                                    </PageSection>
                                </div>
                            )}
                        </div>
                    )}
                </>
            )}
        </PageSection>
    );
}
