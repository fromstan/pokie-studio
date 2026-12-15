import {ActionIcon, Button, NumberInput, Select, Table, Text} from "@mantine/core";
import {IconTrash} from "@tabler/icons-react";
import {useEffect, useState} from "react";
import {GameBlueprintValidator} from "@fromstan/pokie-core/browser";
import {asStringList} from "../../domain/asStringList";
import {removeSymbolWeight, setSymbolWeight} from "../../domain/blueprintFormOps";
import type {BlueprintMutate} from "../../hooks/useBlueprintEditor";
import {EmptyState} from "../common/EmptyState";
import {PageSection} from "../common/PageSection";
import {QuickActions} from "../common/QuickActions";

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

export function SymbolWeightsEditor({blueprint, mutate}: {blueprint: Record<string, unknown>; mutate: BlueprintMutate}) {
    const weights = asSymbolWeights(blueprint.symbolWeights);
    const entries = Object.entries(weights);
    const total = entries.reduce((sum, [, weight]) => sum + (Number.isFinite(weight) && weight > 0 ? weight : 0), 0);
    const symbols = asStringList(blueprint.symbols);
    const [newSymbol, setNewSymbol] = useState<string | null>(null);
    const [newWeight, setNewWeight] = useState<number | string>("");
    const [symbolError, setSymbolError] = useState<string>();
    const [newWeightError, setNewWeightError] = useState<string>();
    const [outcome, setOutcome] = useState<string>();

    return (
        <PageSection legend="Symbol weights">
            <Text size="sm" c="dimmed" mb="sm">
                Weights are relative: a higher number makes the symbol appear more often in the generated strips. The totals
                do not need to reach 1 or 100.
            </Text>
            {entries.length > 0 && (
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
            )}
            {entries.length === 0 ? (
                <EmptyState message="No symbol weights yet. Add the first weight below." />
            ) : (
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
                            {entries.map(([symbolId, weight]) => (
                                <Table.Tr key={symbolId}>
                                    <Table.Td><Text fw={500}>{symbolId}</Text></Table.Td>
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
                            ))}
                        </Table.Tbody>
                    </Table>
                </Table.ScrollContainer>
            )}
            <QuickActions className="studio-reel-add-row">
                <Select
                    aria-label="Symbol"
                    placeholder="Symbol"
                    data={symbols}
                    value={newSymbol}
                    error={symbolError}
                    onChange={value => {
                        setNewSymbol(value);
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
                    Add weight
                </Button>
            </QuickActions>
            {outcome !== undefined && <Text role="status" size="sm" mt="xs">{outcome}</Text>}
        </PageSection>
    );
}
