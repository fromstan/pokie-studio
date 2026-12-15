import {retainWholeSequenceDraft} from "../../domain/blueprintFormOps";
import {Alert, Badge, Button, Group, List, Select, Table, Text, Textarea, TextInput} from "@mantine/core";
import {IconCopy, IconPlus, IconRefresh, IconTrash} from "@tabler/icons-react";
import {useEffect, useRef, useState} from "react";
import {WeightedSymbolsSequence} from "@fromstan/pokie-core/browser";
import type {WeightedSequenceVariant} from "@fromstan/pokie-core";
import {validateBlueprintReelSequences} from "@fromstan/pokie-core/browser";
import {previewGameModel, validateBlueprint} from "../../api/apiClient";
import {useStudioApi} from "../../context/StudioApiProvider";
import {describeReelIssue} from "../../domain/reelIssueMessages";
import {randomWholeValues, shuffleSymbols} from "../../domain/reelValueTools";
import type {BlueprintMutate, ReelGenerationModeDraftsRef} from "../../hooks/useBlueprintEditor";
import {useConfirm} from "../../hooks/useConfirm";
import {EmptyState} from "../common/EmptyState";
import {PageSection} from "../common/PageSection";
import {ReelSymbolTokens} from "./ReelSymbolTokens";

function clone<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
}
function record(value: unknown): Record<string, unknown> {
    return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}
function definitions(value: unknown): Record<string, unknown>[] {
    return Array.isArray(value) ? value.map(record) : [];
}
function relativeWeight(value: unknown): unknown {
    if (typeof value !== "string") return value;
    return value.trim() ? Number(value) : NaN;
}
function numericWeight(value: unknown): number | undefined {
    const raw = relativeWeight(value);
    return typeof raw === "number" && Number.isFinite(raw) && raw >= 0 ? raw : undefined;
}
function payload(draft: Record<string, unknown>[]): Record<string, unknown>[] {
    return draft.map((reel) =>
        reel.type === "weighted"
            ? {
                ...reel,
                variants: definitions(reel.variants).map((variant) => ({
                    ...variant,
                    weight: relativeWeight(variant.weight),
                })),
            }
            : reel,
    );
}
function formatPercent(percent: number): string {
    if (!Number.isFinite(percent) || percent <= 0) return "0%";
    return `${percent.toFixed(1)}%`.replace(".0%", "%");
}
function nextVariantId(variants: readonly Record<string, unknown>[], preferred?: string): string {
    const used = new Set(variants.map((variant) => typeof variant.id === "string" ? variant.id : "").filter(Boolean));
    const base = preferred !== undefined && preferred.trim().length > 0 ? preferred.trim() : `variant-${variants.length + 1}`;
    if (!used.has(base)) return base;
    let suffix = 2;
    while (used.has(`${base}-${suffix}`)) suffix += 1;
    return `${base}-${suffix}`;
}

/** Inspection never selects a runtime strip. Apply changes the Blueprint draft; Save owns disk. */
export function WholeSequencesEditor({
    blueprint,
    mutate,
    revision,
    modeDrafts,
    onDirtyChange,
}: {
    blueprint: Record<string, unknown>;
    mutate: BlueprintMutate;
    revision: number;
    modeDrafts: ReelGenerationModeDraftsRef;
    onDirtyChange?: (dirty: boolean) => void;
}) {
    const fetchImpl = useStudioApi();
    const confirm = useConfirm();
    const [draft, setDraft] = useState(() => clone(definitions(blueprint.reelSequences)));
    const [ready, setReady] = useState(false);
    const [selected, setSelected] = useState(0);
    const [busy, setBusy] = useState(false);
    const [previewIdentity, setPreviewIdentity] = useState<string>();
    const [message, setMessage] = useState<string>();
    const [validationErrors, setValidationErrors] = useState<string[]>([]);
    const request = useRef(0);
    const controller = useRef<AbortController | undefined>(undefined);
    const sourceIdentity = JSON.stringify(blueprint);
    const authored = JSON.stringify(blueprint.reelSequences);
    const candidate = {...blueprint, reelSequences: payload(draft)};
    const identity = JSON.stringify({revision, selected, sourceIdentity, candidate});
    const dirty = JSON.stringify(payload(draft)) !== authored;
    const errors = validateBlueprintReelSequences(candidate);
    const latest = useRef(identity);
    const previousSource = useRef(authored);
    const initialReelSequences = useRef(blueprint.reelSequences);
    const initialModeDrafts = useRef(modeDrafts);
    const knownSymbols = Array.isArray(blueprint.symbols)
        ? blueprint.symbols.filter((symbol): symbol is string => typeof symbol === "string")
        : [];
    const uniqueKnownSymbols = Array.from(new Set(knownSymbols));
    const wilds = Array.isArray(blueprint.wilds)
        ? blueprint.wilds.filter((symbol): symbol is string => typeof symbol === "string")
        : [];
    const scatters = Array.isArray(blueprint.scatters)
        ? blueprint.scatters.filter((symbol): symbol is string => typeof symbol === "string")
        : [];
    const symbolsOf = (value: unknown): string[] => Array.isArray(value)
        ? value.filter((symbol): symbol is string => typeof symbol === "string")
        : [];
    useEffect(() => {
        if (previousSource.current !== authored && modeDrafts.current.wholeSequenceDraft?.dirty === false) {
            // An applied source update (for example a symbol rename) is authoritative when there
            // is no local edit. A dirty local definition remains available for correction/discard.
            setDraft(clone(definitions(blueprint.reelSequences)));
        }
        previousSource.current = authored;
    }, [authored, blueprint.reelSequences, modeDrafts]);
    useEffect(() => {
        latest.current = identity;
        request.current++;
        controller.current?.abort();
        setBusy(false);
        setPreviewIdentity(undefined);
    }, [identity]);
    useEffect(() => {
        const retained = initialModeDrafts.current.current.wholeSequenceDraft;
        if (retained?.base === JSON.stringify(initialReelSequences.current)) setDraft(clone(retained.definitions));
        setReady(true);
        // The owning editor remounts on wholesale replacement; ordinary revisions keep local edits.
    }, []);
    useEffect(() => {
        if (!ready) return;
        onDirtyChange?.(dirty);
        retainWholeSequenceDraft(modeDrafts.current, clone(draft), authored, dirty);
    }, [draft, authored, dirty, modeDrafts, onDirtyChange, ready]);
    useEffect(
        () => () => {
            request.current++;
            controller.current?.abort();
        },
        [],
    );
    const invalidate = (): void => {
        request.current++;
        controller.current?.abort();
        setBusy(false);
        setPreviewIdentity(undefined);
        setMessage(undefined);
        setValidationErrors([]);
    };
    const edit = (change: (next: Record<string, unknown>[]) => void): void => {
        invalidate();
        const next = clone(draft);
        change(next);
        // Publish event-time dirtiness before async Save/Open completion can observe it.
        const nextDirty = JSON.stringify(payload(next)) !== authored;
        retainWholeSequenceDraft(modeDrafts.current, clone(next), authored, nextDirty);
        onDirtyChange?.(nextDirty);
        setDraft(next);
    };
    // Native input must reach the draft even when React's change-event value
    // tracker already matches the DOM. Both events use the existing edit path.
    const editExactSymbols = (event: {currentTarget: {value: string}}): void => {
        const text = event.currentTarget.value;
        edit((next) => {
            next[selected].symbols = text ? text.split("\n") : [];
        });
    };
    const editVariantText = (index: number, field: "id" | "weight" | "symbols", text: string): void => {
        edit((next) => {
            let value: string | string[] = text;
            if (field === "symbols") value = text ? text.split("\n") : [];
            definitions(next[selected].variants)[index][field] = value;
        });
    };
    const inspect = async (): Promise<void> => {
        invalidate();
        if (errors.length > 0) {
            setValidationErrors(errors.map(describeReelIssue));
            return;
        }
        const id = ++request.current;
        const expected = identity;
        controller.current = new AbortController();
        const signal = controller.current.signal;
        setBusy(true);
        try {
            const validation = await validateBlueprint(fetchImpl, candidate, signal);
            if (id !== request.current || latest.current !== expected) return;
            if (validation.status === "invalid") {
                setValidationErrors(validation.errors.map((issue) => describeReelIssue(issue.message)));
                return;
            }
            await previewGameModel(fetchImpl, candidate, undefined, signal);
            if (id !== request.current || latest.current !== expected) return;
            setPreviewIdentity(expected);
            setValidationErrors([]);
            setMessage("Definitions are valid. Review the probabilities below, then apply or keep editing.");
        } catch (error) {
            if (id === request.current && latest.current === expected) {
                setValidationErrors([error instanceof Error ? error.message : String(error)]);
            }
        } finally {
            if (id === request.current) setBusy(false);
        }
    };
    const reel = draft[selected];
    const exactSymbols = reel?.type === "exact" ? symbolsOf(reel.symbols) : [];
    const variants = reel?.type === "weighted" ? definitions(reel.variants) : [];
    const missingExactSymbols = uniqueKnownSymbols.filter((symbol) => !exactSymbols.includes(symbol));
    const canShuffleExact = exactSymbols.length > 1 && new Set(exactSymbols).size > 1;
    const totalVariantWeight = variants.reduce((sum, variant) => sum + (numericWeight(variant.weight) ?? 0), 0);
    const canApply = dirty && previewIdentity === identity && errors.length === 0 && !busy;
    const symbolHint = knownSymbols.length > 0 ? ` One symbol per line. Known symbols: ${knownSymbols.join(", ")}.` : " One symbol per line.";

    const addMissingExact = (): void => {
        if (missingExactSymbols.length === 0) return;
        const current = [...exactSymbols];
        edit((next) => {
            next[selected] = {type: "exact", symbols: [...current, ...missingExactSymbols]};
        });
    };
    const shuffleExact = (): void => {
        if (!canShuffleExact) return;
        const shuffled = shuffleSymbols(exactSymbols);
        edit((next) => {
            next[selected] = {type: "exact", symbols: shuffled};
        });
    };
    const clearExact = (): void => {
        if (exactSymbols.length === 0) return;
        confirm(`Clear all ${exactSymbols.length} stops from Reel ${selected + 1}'s sequence?`, () => {
            edit((next) => {
                next[selected] = {type: "exact", symbols: []};
            });
        });
    };
    const addVariant = (): void => {
        edit((next) => {
            const existing = definitions(next[selected].variants);
            existing.push({id: nextVariantId(existing), weight: 1, symbols: []});
            next[selected] = {type: "weighted", variants: existing};
        });
    };
    const duplicateVariant = (index: number): void => {
        edit((next) => {
            const existing = definitions(next[selected].variants);
            const source = existing[index];
            if (source === undefined) return;
            const sourceId = typeof source.id === "string" && source.id.trim().length > 0 ? `${source.id.trim()}-copy` : undefined;
            const duplicate = {
                id: nextVariantId(existing, sourceId),
                weight: source.weight ?? 1,
                symbols: symbolsOf(source.symbols),
            };
            existing.splice(index + 1, 0, duplicate);
            next[selected] = {type: "weighted", variants: existing};
        });
    };
    const removeVariant = (index: number): void => {
        edit((next) => {
            next[selected].variants = definitions(next[selected].variants).filter((_, variantIndex) => variantIndex !== index);
        });
    };
    const equalizeVariantWeights = (): void => {
        if (variants.length === 0) return;
        edit((next) => {
            next[selected] = {
                type: "weighted",
                variants: definitions(next[selected].variants).map((variant) => ({...variant, weight: 1})),
            };
        });
    };
    const randomizeVariantWeights = (): void => {
        if (variants.length === 0) return;
        const previous = Object.fromEntries(variants.map((variant, index) => [String(index), numericWeight(variant.weight) ?? 0]));
        const nextWeights = randomWholeValues(variants.map((_, index) => String(index)), 5, previous);
        edit((next) => {
            next[selected] = {
                type: "weighted",
                variants: definitions(next[selected].variants).map((variant, index) => ({
                    ...variant,
                    weight: nextWeights[String(index)] ?? 1,
                })),
            };
        });
    };

    return (
        <PageSection
            legend="Whole sequences"
            action={dirty ? <Badge color="yellow" tt="none">Unapplied changes</Badge> : undefined}
        >
            <Text size="sm" c="dimmed" mb="sm">
                Choose a reel, then author one exact stop sequence or a weighted set of complete alternatives. Preview
                checks the whole design; Apply writes the sequences to the draft, and Save keeps them.
            </Text>
            {draft.length === 0 ? (
                <EmptyState message="No sequence definitions yet." />
            ) : (
                <>
                    <div className="studio-reel-selector" role="group" aria-label="Choose a sequence reel">
                        {draft.map((definition, index) => {
                            const countLabel = definition.type === "weighted"
                                ? `${definitions(definition.variants).length} variant${definitions(definition.variants).length === 1 ? "" : "s"}`
                                : `${symbolsOf(definition.symbols).length} stop${symbolsOf(definition.symbols).length === 1 ? "" : "s"}`;
                            return (
                                <Button
                                    key={index}
                                    size="xs"
                                    variant={index === selected ? "filled" : "default"}
                                    aria-pressed={index === selected}
                                    onClick={() => {
                                        if (index === selected) return;
                                        invalidate();
                                        setSelected(index);
                                    }}
                                >
                                    Reel {index + 1}
                                    <Text component="span" size="xs" c="dimmed" ml={6}>{countLabel}</Text>
                                </Button>
                            );
                        })}
                    </div>
                    <div className="studio-reel-sequence-controls">
                        {reel && (
                            <Select
                                label="Sequence type"
                                maw={340}
                                value={String(reel.type)}
                                data={[
                                    {value: "exact", label: "Exact ordered sequence"},
                                    {value: "weighted", label: "Weighted whole sequences"},
                                ]}
                                onChange={(type) => {
                                    if (type === null || type === reel.type) return;
                                    confirm("Replace this reel's complete definition?", () => edit((next) => {
                                        next[selected] = type === "exact" ? {type, symbols: []} : {type, variants: []};
                                    }));
                                }}
                            />
                        )}
                    </div>
                    {reel?.type === "exact" && (
                        <>
                            <div className="studio-reel-tools studio-reel-tools--single">
                                <div className="studio-reel-tool-group">
                                    <Text size="xs" fw={700} c="dimmed" tt="uppercase" className="studio-reel-tool-label">Exact sequence tools</Text>
                                    <Group gap="xs" wrap="wrap">
                                        <Button
                                            size="xs"
                                            variant="default"
                                            leftSection={<IconPlus size={14} stroke={1.8} aria-hidden="true" />}
                                            disabled={uniqueKnownSymbols.length === 0 || missingExactSymbols.length === 0}
                                            title={missingExactSymbols.length === 0 ? "Every configured symbol is already in this sequence." : `Add missing symbol${missingExactSymbols.length === 1 ? "" : "s"}: ${missingExactSymbols.join(", ")}.`}
                                            onClick={addMissingExact}
                                        >
                                            Add missing
                                        </Button>
                                        <Button
                                            size="xs"
                                            variant="default"
                                            leftSection={<IconRefresh size={14} stroke={1.8} aria-hidden="true" />}
                                            disabled={!canShuffleExact}
                                            onClick={shuffleExact}
                                        >
                                            Shuffle order
                                        </Button>
                                        <Button
                                            size="xs"
                                            variant="subtle"
                                            color="red"
                                            leftSection={<IconTrash size={14} stroke={1.8} aria-hidden="true" />}
                                            disabled={exactSymbols.length === 0}
                                            onClick={clearExact}
                                        >
                                            Clear
                                        </Button>
                                    </Group>
                                    <Text size="xs" c="dimmed">
                                        Fill configured symbols you have not used yet, shuffle the stops, or clear this reel.
                                        Changes stay local until Apply.
                                    </Text>
                                </div>
                            </div>
                            <Textarea
                                label="Exact ordered symbols (one per line)"
                                description={symbolHint}
                                autosize
                                minRows={3}
                                maxRows={10}
                                value={Array.isArray(reel.symbols) ? reel.symbols.join("\n") : ""}
                                onInput={editExactSymbols}
                                onChange={editExactSymbols}
                            />
                            <div className="studio-reel-inline-preview">
                                <Text size="xs" c="dimmed" mb={6}>
                                    Sequence preview · {exactSymbols.length} stop{exactSymbols.length === 1 ? "" : "s"} · stop 1 is the first token
                                </Text>
                                <ReelSymbolTokens
                                    symbols={exactSymbols}
                                    wilds={wilds}
                                    scatters={scatters}
                                    max={48}
                                    emptyLabel="Add at least one symbol to see the sequence."
                                />
                            </div>
                        </>
                    )}
                    {reel?.type === "weighted" && (
                        <>
                            {variants.length === 0 ? (
                                <EmptyState message="No variants on this reel yet. Add a variant to define its weighted sequences." />
                            ) : (
                                <>
                                    <div className="studio-reel-tools studio-reel-tools--single">
                                        <div className="studio-reel-tool-group">
                                            <Text size="xs" fw={700} c="dimmed" tt="uppercase" className="studio-reel-tool-label">Weighted variant tools</Text>
                                            <Group gap="xs" wrap="wrap">
                                                <Button
                                                    size="xs"
                                                    variant="default"
                                                    disabled={variants.length === 0}
                                                    title="Give every variant the same relative weight."
                                                    onClick={equalizeVariantWeights}
                                                >
                                                    Equal weights
                                                </Button>
                                                <Button
                                                    size="xs"
                                                    variant="default"
                                                    leftSection={<IconRefresh size={14} stroke={1.8} aria-hidden="true" />}
                                                    disabled={variants.length === 0}
                                                    title="Replace every variant weight with a random whole number from 1 to 5."
                                                    onClick={randomizeVariantWeights}
                                                >
                                                    Randomize weights
                                                </Button>
                                            </Group>
                                            <Text size="xs" c="dimmed">
                                                Relative weights decide how often each complete sequence is chosen for this reel.
                                                Only a positive total is required; higher weight is picked more often.
                                            </Text>
                                        </div>
                                    </div>
                                    {variants.map((variant, index) => {
                                        const weight = numericWeight(variant.weight);
                                        const variantSymbols = symbolsOf(variant.symbols);
                                        const chance = weight !== undefined && totalVariantWeight > 0
                                            ? (weight / totalVariantWeight) * 100
                                            : undefined;
                                        return (
                                            <div key={index} className="studio-reel-variant">
                                                <Group justify="space-between" align="center" mb="xs" wrap="wrap">
                                                    <Group gap="xs" align="center">
                                                        <Text fw={600} size="sm">Variant {index + 1}</Text>
                                                        {chance !== undefined && (
                                                            <Badge size="xs" variant="light" color="gray" tt="none">
                                                                {formatPercent(chance)} chance
                                                            </Badge>
                                                        )}
                                                    </Group>
                                                    <Group gap={4} wrap="nowrap">
                                                        <Button
                                                            size="compact-xs"
                                                            variant="subtle"
                                                            leftSection={<IconCopy size={13} stroke={1.8} aria-hidden="true" />}
                                                            aria-label={`Duplicate variant ${index + 1}`}
                                                            onClick={() => duplicateVariant(index)}
                                                        >
                                                            Duplicate
                                                        </Button>
                                                        <Button
                                                            size="compact-xs"
                                                            variant="subtle"
                                                            color="red"
                                                            leftSection={<IconTrash size={13} stroke={1.8} aria-hidden="true" />}
                                                            aria-label={`Remove variant ${index + 1}`}
                                                            onClick={() => removeVariant(index)}
                                                        >
                                                            Remove
                                                        </Button>
                                                    </Group>
                                                </Group>
                                                <div className="studio-reel-variant-grid">
                                                    <TextInput
                                                        label={`Variant ${index + 1} ID`}
                                                        value={String(variant.id ?? "")}
                                                        onInput={(event) => editVariantText(index, "id", event.currentTarget.value)}
                                                        onChange={(event) => editVariantText(index, "id", event.currentTarget.value)}
                                                    />
                                                    <TextInput
                                                        label={`Variant ${index + 1} relative weight`}
                                                        placeholder="1"
                                                        inputMode="decimal"
                                                        value={String(variant.weight ?? "")}
                                                        onInput={(event) => editVariantText(index, "weight", event.currentTarget.value)}
                                                        onChange={(event) => editVariantText(index, "weight", event.currentTarget.value)}
                                                    />
                                                </div>
                                                <Textarea
                                                    label={`Variant ${index + 1} ordered symbols (one per line)`}
                                                    description={symbolHint}
                                                    autosize
                                                    minRows={2}
                                                    maxRows={8}
                                                    value={Array.isArray(variant.symbols) ? variant.symbols.join("\n") : ""}
                                                    onInput={(event) => editVariantText(index, "symbols", event.currentTarget.value)}
                                                    onChange={(event) => editVariantText(index, "symbols", event.currentTarget.value)}
                                                />
                                                <div className="studio-reel-inline-preview">
                                                    <Text size="xs" c="dimmed" mb={6}>
                                                        Sequence preview · {variantSymbols.length} stop{variantSymbols.length === 1 ? "" : "s"} · stop 1 is the first token
                                                    </Text>
                                                    <ReelSymbolTokens
                                                        symbols={variantSymbols}
                                                        wilds={wilds}
                                                        scatters={scatters}
                                                        max={32}
                                                        emptyLabel="Add symbols to this variant to see its sequence."
                                                    />
                                                </div>
                                            </div>
                                        );
                                    })}
                                </>
                            )}
                            <Button variant="default" onClick={addVariant}>
                                {variants.length === 0 ? "Add first variant" : "Add variant"}
                            </Button>
                        </>
                    )}
                    {validationErrors.length > 0 && (
                        <Alert color="red" variant="light" title="Check the sequence definitions" mt="sm" data-pokie-reel-sequence-errors="true">
                            <List size="sm" spacing={2}>
                                {validationErrors.map((error, index) => <List.Item key={index}>{error}</List.Item>)}
                            </List>
                        </Alert>
                    )}
                    {message && validationErrors.length === 0 && (
                        <Alert className="studio-success-alert" color="green" variant="light" title="Sequences ready" mt="sm">
                            {message}
                        </Alert>
                    )}
                    {previewIdentity === identity && errors.length === 0 && (
                        <PageSection legend="Probabilities" variant="plain">
                            {payload(draft).map((definition, reelIndex) => {
                                const alternatives =
                                    definition.type === "weighted"
                                        ? (definition.variants as WeightedSequenceVariant[])
                                        : [{id: "exact", weight: 1, symbols: definition.symbols as string[]}];
                                const sequence =
                                    definition.type === "weighted" ? new WeightedSymbolsSequence(alternatives) : undefined;
                                const probabilities = sequence?.getProbabilities() ?? [1];
                                const weights = sequence?.getIntegerWeights();
                                const denominatorLabel = sequence === undefined
                                    ? "1"
                                    : (weights ?? []).reduce((sum, weight) => sum + weight, BigInt(0)).toString();
                                return (
                                    <div key={reelIndex} className="studio-reel-sequence-preview">
                                        <Text size="sm" fw={600} mb={4}>
                                            Reel {reelIndex + 1} · {definition.type === "weighted" ? "Weighted" : "Exact"}
                                        </Text>
                                        <Table.ScrollContainer minWidth={480}>
                                            <Table>
                                                <Table.Thead>
                                                    <Table.Tr>
                                                        <Table.Th>ID</Table.Th>
                                                        <Table.Th>Relative weight</Table.Th>
                                                        <Table.Th>Probability</Table.Th>
                                                        <Table.Th>Ordered symbols</Table.Th>
                                                    </Table.Tr>
                                                </Table.Thead>
                                                <Table.Tbody>
                                                    {alternatives.map((variant, variantIndex) => {
                                                        const probability = probabilities[variantIndex] ?? 0;
                                                        const probabilityLabel = probability === 0
                                                            ? "0%"
                                                            : probability < 0.001 && weights?.[variantIndex] !== undefined
                                                                ? `${weights[variantIndex]}/${denominatorLabel}`
                                                                : formatPercent(probability * 100);
                                                        return (
                                                            <Table.Tr key={variantIndex}>
                                                                <Table.Td>{variant.id}</Table.Td>
                                                                <Table.Td>{variant.weight}</Table.Td>
                                                                <Table.Td>{probabilityLabel}</Table.Td>
                                                                <Table.Td>{variant.symbols.join(" → ")}</Table.Td>
                                                            </Table.Tr>
                                                        );
                                                    })}
                                                </Table.Tbody>
                                            </Table>
                                        </Table.ScrollContainer>
                                    </div>
                                );
                            })}
                        </PageSection>
                    )}
                    <Group mt="md" gap="sm">
                        <Button
                            variant={canApply ? "default" : "filled"}
                            onClick={() => {
                                void inspect();
                            }}
                            loading={busy}
                        >
                            Preview whole sequences
                        </Button>
                        <Button
                            variant={canApply ? "filled" : "default"}
                            disabled={!canApply}
                            onClick={() => {
                                if (!canApply) return;
                                let applied = false;
                                mutate((next) => {
                                    // A sibling buffered field may commit on blur before this activation renders.
                                    if (JSON.stringify(next) !== sourceIdentity) return;
                                    next.reelSequences = clone(payload(draft));
                                    applied = true;
                                });
                                invalidate();
                                if (!applied) {
                                    setValidationErrors(["The game design changed after this preview. Your sequence edits are saved. Preview whole sequences again before applying."]);
                                } else {
                                    setMessage("Whole sequences applied to the draft. Save game to keep the changes.");
                                }
                            }}
                        >
                            Apply whole sequences
                        </Button>
                        <Button
                            variant="default"
                            disabled={!dirty}
                            onClick={() => {
                                invalidate();
                                setDraft(clone(definitions(blueprint.reelSequences)));
                                onDirtyChange?.(false);
                            }}
                        >
                            Cancel sequence changes
                        </Button>
                    </Group>
                </>
            )}
        </PageSection>
    );
}
