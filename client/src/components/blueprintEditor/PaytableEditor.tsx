import {Alert, Badge, Button, Group, List, Modal, NumberInput, Select, Stack, Text, Textarea, TextInput} from "@mantine/core";
import {notifications} from "@mantine/notifications";
import {useEffect, useState} from "react";
import {useFieldIssueReporter} from "../../context/BlueprintFieldIssuesContext";
import {asStringList} from "../../domain/asStringList";
import {duplicatePaytablePayout, removePaytablePayout, replacePaytableRows, setPaytablePayout} from "../../domain/blueprintFormOps";
import {isClusterWinModel, clusterGridBounds, maxPaytableMatchCount} from "../../domain/clusterPaytable";
import {parsePayoutInput} from "../../domain/paytableInput";
import {parsePaytablePaste} from "../../domain/paytablePaste";
import {parseNumericDraft} from "../../domain/numericInput";
import {randomPaytableRows} from "../../domain/gameRandomizer";
import {suggestPaytableEntry, type PaytableSuggestion, type PaytableSuggestionRow} from "../../domain/paytableSuggestions";
import {useConfirm} from "../../hooks/useConfirm";
import type {BlueprintMutate} from "../../hooks/useBlueprintEditor";
import {PickForMeButton} from "../common/PickForMeButton";
import {EmptyState} from "../common/EmptyState";
import {PageSection} from "../common/PageSection";
import {QuickActions} from "../common/QuickActions";
import {RowActions} from "../common/RowActions";
import {symbolArtworkFromBlueprint, SymbolPresentation} from "../common/SymbolPresentation";

type PaytableRow = {symbolId: string; matchCount: number; payout: number};

// A payout field must stay editable while the user types, but a blank/text/negative value may never be
// silently rewritten or committed as 0. A plain text field keeps the exact draft (including a leading
// minus or an empty value), so parsePayoutInput can reject it visibly instead of Mantine's NumberInput
// sanitizing the evidence away before validation runs. The rejected draft stays on screen and keeps
// the page's Save action blocked until the author corrects it; it is never replaced by a success.
function PayoutInput({label, value, onCommit, fieldIssueKey}: {label: string; value: number; onCommit: (value: number) => void; fieldIssueKey: string}) {
    const [draft, setDraft] = useState<string>(String(value));
    const [error, setError] = useState<string>();
    const [warning, setWarning] = useState<string>();
    const reportFieldIssue = useFieldIssueReporter(fieldIssueKey);

    const showResult = (nextError: string | undefined, nextWarning: string | undefined): void => {
        setError(nextError);
        setWarning(nextWarning);
        reportFieldIssue(nextError);
    };

    useEffect(() => {
        setDraft(String(value));
        // A parent value change (for example a paytable scale) replaces the draft, so any error that
        // belonged to the old text must go with it.
        showResult(undefined, value === 0 ? "Zero disables this win." : undefined);
        // showResult is recreated each render; only the committed value should trigger this sync.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [value]);

    return (
        <div>
            <TextInput
                aria-label={label}
                inputMode="decimal"
                value={draft}
                onChange={(event) => {
                    const next = event.currentTarget.value;
                    setDraft(next);
                    const parsed = parsePayoutInput(next, value);
                    if (parsed.error !== undefined) {
                        showResult(parsed.error, undefined);
                        return;
                    }
                    showResult(undefined, parsed.warning);
                    if (parsed.value !== value) {
                        onCommit(parsed.value);
                    }
                }}
                onBlur={() => {
                    const parsed = parsePayoutInput(draft, value);
                    if (parsed.error !== undefined) {
                        // Keep the rejected text visible instead of replacing it with the previous
                        // number while Save stays enabled: the author must see what was not accepted.
                        showResult(parsed.error, undefined);
                        return;
                    }
                    setDraft(String(parsed.value));
                    showResult(undefined, parsed.warning);
                    if (parsed.value !== value) {
                        onCommit(parsed.value);
                    }
                }}
                onKeyDown={(event) => {
                    if (event.key === "Enter") event.currentTarget.blur();
                }}
                rightSection={<Text size="xs" c="dimmed" style={{whiteSpace: "nowrap"}}>× bet</Text>}
                error={error}
                description={warning}
            />
        </div>
    );
}

function flattenPaytable(value: unknown): PaytableRow[] {
    if (typeof value !== "object" || value === null || Array.isArray(value)) {
        return [];
    }
    const rows: PaytableRow[] = [];
    for (const [symbolId, payouts] of Object.entries(value as Record<string, unknown>)) {
        if (typeof payouts !== "object" || payouts === null || Array.isArray(payouts)) {
            continue;
        }
        for (const [times, multiplier] of Object.entries(payouts as Record<string, unknown>)) {
            if (typeof multiplier === "number") {
                rows.push({symbolId, matchCount: Number(times), payout: multiplier});
            }
        }
    }
    return rows;
}

export function PaytableEditor({blueprint, mutate}: {blueprint: Record<string, unknown>; mutate: BlueprintMutate}) {
    const confirm = useConfirm();
    const symbols = asStringList(blueprint.symbols);
    const wilds = asStringList(blueprint.wilds);
    const symbolOrder = new Map(symbols.map((symbol, index) => [symbol, index]));
    const rows = flattenPaytable(blueprint.paytable).sort((left, right) => {
        const leftOrder = symbolOrder.get(left.symbolId);
        const rightOrder = symbolOrder.get(right.symbolId);
        if (leftOrder !== undefined || rightOrder !== undefined) {
            return (leftOrder ?? Number.MAX_SAFE_INTEGER) - (rightOrder ?? Number.MAX_SAFE_INTEGER)
                || left.matchCount - right.matchCount;
        }
        return left.symbolId.localeCompare(right.symbolId) || left.matchCount - right.matchCount;
    });
    const maxMatchCount = maxPaytableMatchCount(blueprint);
    const clusters = isClusterWinModel(blueprint);
    const artwork = symbolArtworkFromBlueprint(blueprint);
    const scatters = asStringList(blueprint.scatters);
    const extraSymbols = [...new Set(rows.map((row) => row.symbolId).filter((symbol) => !symbols.includes(symbol)))].sort();
    const orderedSymbols = [...symbols, ...extraSymbols];
    const rowsBySymbol = new Map<string, PaytableRow[]>();
    for (const row of rows) {
        rowsBySymbol.set(row.symbolId, [...(rowsBySymbol.get(row.symbolId) ?? []), row]);
    }

    const [newSymbol, setNewSymbol] = useState<string | null>(null);
    const [newMatchCount, setNewMatchCount] = useState<number | string>("");
    const [newPayout, setNewPayout] = useState<number | string>("");
    const [suggested, setSuggested] = useState<PaytableSuggestion>();
    const [paytableCompleteNotice, setPaytableCompleteNotice] = useState<string>();
    const [addPayoutError, setAddPayoutError] = useState<string>();
    const [pasteOpened, setPasteOpened] = useState(false);
    const [pasteText, setPasteText] = useState("");
    const paste = parsePaytablePaste(pasteText, symbols, maxMatchCount, clusters ? "grid cells" : "reels");

    const clearAddPayoutError = (): void => setAddPayoutError(undefined);
    const resetAddRow = (): void => {
        setNewSymbol(null);
        setNewMatchCount("");
        setNewPayout("");
        setSuggested(undefined);
        setPaytableCompleteNotice(undefined);
        setAddPayoutError(undefined);
    };
    const randomizePaytable = (): void => {
        const eligible = symbols.filter((symbol) => !wilds.includes(symbol));
        if (eligible.length === 0) {
            notifications.show({
                color: "yellow",
                title: "Add a symbol first",
                message: "The paytable has no non-wild symbols to fill.",
            });
            return;
        }
        const nextRows = randomPaytableRows(symbols, wilds, asStringList(blueprint.scatters), maxMatchCount, rows, clusterGridBounds(blueprint)?.minimum);
        mutate((draft) => replacePaytableRows(draft, nextRows));
        resetAddRow();
        notifications.show({
            color: "teal",
            title: "Paytable picked for you",
            message: `Created ${nextRows.length} whole-number payout row${nextRows.length === 1 ? "" : "s"}.`,
        });
    };
    const deleteAllPayouts = (): void => {
        confirm("Delete every payout row from this paytable? Symbols and the rest of the design stay unchanged.", () => {
            mutate((draft) => replacePaytableRows(draft, []));
            resetAddRow();
            notifications.show({
                color: "gray",
                title: "Paytable cleared",
                message: "Every payout row was removed.",
            });
        });
    };
    const nextSymbolSuggestion = (fromSymbol: string, sourceRows: PaytableSuggestionRow[]): {symbol: string; suggestion: PaytableSuggestion} | undefined => {
        const start = symbols.indexOf(fromSymbol);
        for (let offset = 1; offset <= symbols.length; offset += 1) {
            const symbol = symbols[(start + offset) % symbols.length];
            if (symbol === undefined || symbol === fromSymbol) continue;
            const suggestion = suggestPaytableEntry(sourceRows, symbol, maxMatchCount);
            if (suggestion !== undefined) return {symbol, suggestion};
        }
        return undefined;
    };
    const applyAfterAdd = (symbol: string, sourceRows: PaytableSuggestionRow[]): void => {
        const sameSymbol = suggestPaytableEntry(sourceRows, symbol, maxMatchCount);
        if (sameSymbol !== undefined) {
            setNewMatchCount(sameSymbol.matchCount);
            setNewPayout(sameSymbol.payout);
            setSuggested(sameSymbol);
            setPaytableCompleteNotice(undefined);
            return;
        }
        const next = nextSymbolSuggestion(symbol, sourceRows);
        if (next !== undefined) {
            setNewSymbol(next.symbol);
            setNewMatchCount(next.suggestion.matchCount);
            setNewPayout(next.suggestion.payout);
            setSuggested(next.suggestion);
            setPaytableCompleteNotice(undefined);
            return;
        }
        setNewMatchCount("");
        setNewPayout("");
        setSuggested(undefined);
        setPaytableCompleteNotice(`Every symbol already has all ${maxMatchCount} match counts.`);
    };
    const applySuggestion = (symbol: string | null, sourceRows = rows, quietIfExhausted = false): void => {
        if (symbol === null) {
            setNewMatchCount("");
            setNewPayout("");
            setSuggested(undefined);
            return;
        }
        const suggestion = suggestPaytableEntry(sourceRows, symbol, maxMatchCount);
        if (suggestion === undefined) {
            setNewMatchCount("");
            setNewPayout("");
            setSuggested(undefined);
            if (!quietIfExhausted) setAddPayoutError(`All match counts already have payouts for ${symbol}. Edit an existing row instead.`);
            return;
        }
        setNewMatchCount(suggestion.matchCount);
        setNewPayout(suggestion.payout);
        setSuggested(suggestion);
        setPaytableCompleteNotice(undefined);
    };
    const addPayout = (): void => {
        const matchCount = parseNumericDraft(String(newMatchCount));
        const payout = parseNumericDraft(String(newPayout));
        if (newSymbol === null || newSymbol.length === 0) {
            setAddPayoutError("Choose a symbol for the new payout.");
            return;
        }
        if (matchCount === undefined || !Number.isInteger(matchCount) || matchCount < 2 || matchCount > maxMatchCount) {
            setAddPayoutError(`Enter a whole match count between 2 and ${maxMatchCount}.`);
            return;
        }
        if (payout === undefined || payout < 0) {
            setAddPayoutError("Enter a payout of 0 or more.");
            return;
        }
        if (rows.some((row) => row.symbolId === newSymbol && row.matchCount === matchCount)) {
            setAddPayoutError(`${newSymbol}, ${matchCount} already has a payout. Edit that row instead.`);
            return;
        }
        setAddPayoutError(undefined);
        mutate((b) => setPaytablePayout(b, newSymbol, matchCount, payout));
        applyAfterAdd(newSymbol, [...rows, {symbolId: newSymbol, matchCount, payout}]);
    };

    return (
        <PageSection legend="Paytable">
            <div className="studio-paytable-frame">
            <div className="studio-paytable-layout">
                <div className="studio-paytable-main">
                    <div className="studio-paytable-toolbar" data-pokie-paytable-toolbar="true">
                        <Group gap="xs" wrap="wrap" align="center">
                            <PickForMeButton
                                onClick={randomizePaytable}
                                data-pokie-paytable-random="true"
                                title="Fill every symbol with demo whole-number payouts."
                            />
                            <Text size="xs" c="dimmed">Demo whole-number rows.</Text>
                            <Badge variant="light" color="gray" tt="none">
                                {rows.length} payout{rows.length === 1 ? "" : "s"}
                            </Badge>
                        </Group>
                        <Group gap="xs" wrap="wrap" align="center">
                            <Button variant="default" onClick={() => setPasteOpened(true)}>
                                Paste from spreadsheet
                            </Button>
                            <Button variant="light" color="red" onClick={deleteAllPayouts} data-pokie-paytable-delete-all="true">
                                Delete all
                            </Button>
                        </Group>
                    </div>

                    {orderedSymbols.length === 0 ? (
                        <EmptyState message="Add symbols in Symbols, then set their payouts here." />
                    ) : (
                        <div className="studio-paytable-grid">
                            {orderedSymbols.map((symbolId) => {
                                const symbolRows = rowsBySymbol.get(symbolId) ?? [];
                                const role = wilds.includes(symbolId) ? "Wild" : scatters.includes(symbolId) ? "Scatter" : undefined;
                                return (
                                    <section className="studio-paytable-symbol" key={symbolId} aria-label={`${symbolId} payouts`}>
                                        <header className="studio-paytable-symbol-head">
                                            <span className="studio-paytable-symbol-token">
                                                <SymbolPresentation symbolId={symbolId} artwork={artwork} size={24} label="none" />
                                            </span>
                                            {role !== undefined && (
                                                <Badge size="xs" variant="light" color={role === "Wild" ? "grape" : "orange"}>
                                                    {role}
                                                </Badge>
                                            )}
                                        </header>
                                        {symbolRows.length === 0 ? (
                                            <Text size="xs" c="dimmed">No payouts yet.</Text>
                                        ) : (
                                            <div className="studio-paytable-tiers">
                                                {symbolRows.map((row) => (
                                                    <div className="studio-paytable-tier" key={`${row.symbolId}-${row.matchCount}`}>
                                                        <span className="studio-paytable-tier-count" title={`${row.matchCount} matching symbols`}>
                                                            {row.matchCount} symbols
                                                        </span>
                                                        <div className="studio-paytable-tier-input">
                                                            <PayoutInput
                                                                label={`${row.symbolId}, ${row.matchCount} symbols payout`}
                                                                value={row.payout}
                                                                fieldIssueKey={`paytable-${row.symbolId}-${row.matchCount}`}
                                                                onCommit={(value) => mutate((b) => setPaytablePayout(b, row.symbolId, row.matchCount, value))}
                                                            />
                                                        </div>
                                                        <RowActions
                                                            itemLabel={`${row.symbolId}, ${row.matchCount} symbols payout`}
                                                            onDuplicate={() => mutate((b) => duplicatePaytablePayout(b, row.symbolId, row.matchCount, maxMatchCount))}
                                                            onRemove={() => mutate((b) => removePaytablePayout(b, row.symbolId, row.matchCount))}
                                                        />
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </section>
                                );
                            })}
                        </div>
                    )}
                </div>

                <aside className="studio-paytable-side">
                    <section className="studio-paytable-add" aria-label="Add payout">
                        <Text fw={600} size="sm">Add a payout</Text>
                        <Stack gap="xs" mt="xs">
                            <Select
                                label="Symbol"
                                placeholder="Symbol"
                                data={symbols}
                                value={newSymbol}
                                onChange={(value) => {
                                    setNewSymbol(value);
                                    setPaytableCompleteNotice(undefined);
                                    clearAddPayoutError();
                                    applySuggestion(value);
                                }}
                            />
                            <NumberInput
                                label="Match count"
                                min={2}
                                max={maxMatchCount}
                                clampBehavior="none"
                                step={1}
                                value={newMatchCount}
                                onChange={(value) => {
                                    setNewMatchCount(value);
                                    setSuggested(undefined);
                                    setPaytableCompleteNotice(undefined);
                                    clearAddPayoutError();
                                }}
                            />
                            <NumberInput
                                label="Payout"
                                min={0}
                                rightSection={<Text size="xs" c="dimmed" style={{whiteSpace: "nowrap"}}>× bet</Text>}
                                value={newPayout}
                                onChange={(value) => {
                                    setNewPayout(value);
                                    setSuggested(undefined);
                                    setPaytableCompleteNotice(undefined);
                                    clearAddPayoutError();
                                }}
                            />
                            <Button variant="default" onClick={addPayout} fullWidth>
                                Add payout
                            </Button>
                        </Stack>
                        {suggested !== undefined && newSymbol !== null && (
                            <Text size="xs" c="dimmed" mt={6} data-pokie-paytable-suggestion="true">
                                Suggested: {newSymbol} {suggested.matchCount} → {suggested.payout}× bet.
                            </Text>
                        )}
                        {paytableCompleteNotice !== undefined && (
                            <Text size="xs" c="dimmed" mt={6} data-pokie-paytable-complete="true">
                                {paytableCompleteNotice}
                            </Text>
                        )}
                        {addPayoutError !== undefined && (
                            <Alert color="red" variant="light" mt="xs" p="xs" role="alert" data-pokie-paytable-add-error="true">
                                <Text size="xs">{addPayoutError}</Text>
                            </Alert>
                        )}
                    </section>
                    <Text size="xs" c="dimmed" mt="xs">
                        {clusters
                            ? "Each tier pays a multiplier of the bet for a connected group of exactly that many matching symbols."
                            : "Each tier pays a multiplier of the bet when at least that many matching symbols land."}
                    </Text>
                </aside>
            </div>
            </div>

            <Modal opened={pasteOpened} onClose={() => setPasteOpened(false)} title="Paste paytable" size="lg">
                <Text size="sm" c="dimmed" mb="sm">
                    Copy three columns from a spreadsheet: symbol, match count, payout. Comma- or tab-separated
                    text works; a header row is optional. Applying replaces the current paytable.
                </Text>
                <Textarea
                    aria-label="Paytable spreadsheet paste"
                    data-pokie-paytable-paste
                    minRows={8}
                    autosize
                    value={pasteText}
                    onChange={(event) => setPasteText(event.currentTarget.value)}
                    placeholder={"Symbol\tMatches\tPayout\nA\t3\t5\nA\t4\t10\nA\t5\t20"}
                />
                {pasteText.trim().length > 0 && (
                    <Alert
                        color={paste.status === "ok" ? "teal" : "red"}
                        variant="light"
                        mt="sm"
                        title={paste.status === "ok" ? `${paste.rows.length} row${paste.rows.length === 1 ? "" : "s"} ready` : "Fix the paste before applying"}
                    >
                        {paste.status === "ok" ? (
                            <Text size="sm">
                                {paste.skippedHeader ? "Header skipped. " : ""}
                                Applying replaces all {rows.length} current row{rows.length === 1 ? "" : "s"} with this table.
                            </Text>
                        ) : (
                            <List size="sm">
                                {paste.errors.slice(0, 6).map((error, index) => (
                                    <List.Item key={index}>{error}</List.Item>
                                ))}
                                {paste.errors.length > 6 && <List.Item>…and {paste.errors.length - 6} more.</List.Item>}
                            </List>
                        )}
                    </Alert>
                )}
                <Group justify="flex-end" mt="md">
                    <Button variant="default" onClick={() => setPasteOpened(false)}>Cancel</Button>
                    <Button
                        data-pokie-paytable-paste-apply
                        disabled={paste.status !== "ok"}
                        onClick={() => {
                            if (paste.status !== "ok") return;
                            mutate((draft) => replacePaytableRows(draft, paste.rows));
                            setPasteOpened(false);
                            setPasteText("");
                        }}
                    >
                        Replace paytable
                    </Button>
                </Group>
            </Modal>
        </PageSection>
    );
}
