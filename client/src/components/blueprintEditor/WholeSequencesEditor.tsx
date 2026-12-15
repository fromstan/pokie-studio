import {retainWholeSequenceDraft} from "../../domain/blueprintFormOps";
import {Alert, Button, Group, List, Select, Table, Text, Textarea, TextInput} from "@mantine/core";
import {useEffect, useRef, useState} from "react";
import {WeightedSymbolsSequence} from "@fromstan/pokie-core/browser";
import type {WeightedSequenceVariant} from "@fromstan/pokie-core";
import {validateBlueprintReelSequences} from "@fromstan/pokie-core/browser";
import {previewGameModel, validateBlueprint} from "../../api/apiClient";
import {useStudioApi} from "../../context/StudioApiProvider";
import {describeReelIssue} from "../../domain/reelIssueMessages";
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
    const variants = reel?.type === "weighted" ? definitions(reel.variants) : [];
    const canApply = dirty && previewIdentity === identity && errors.length === 0 && !busy;
    const symbolHint = knownSymbols.length > 0 ? ` One symbol per line. Known symbols: ${knownSymbols.join(", ")}.` : " One symbol per line.";

    return (
        <PageSection legend="Whole sequences">
            <Text size="sm" c="dimmed" mb="sm">
                Each reel is one exact sequence or a weighted set of complete alternatives. Relative weights only need a
                positive total; save the game to write the applied source.
            </Text>
            {draft.length === 0 ? (
                <EmptyState message="No sequence definitions yet." />
            ) : (
                <>
                    <div className="studio-reel-sequence-controls">
                        <Select
                            label="Sequence reel"
                            data={draft.map((_, i) => ({value: String(i), label: `Reel ${i + 1}`}))}
                            value={String(selected)}
                            onChange={(value) => {
                                if (value === null) return;
                                invalidate();
                                setSelected(Number(value));
                            }}
                        />
                        {reel && (
                            <Select
                                label="Sequence type"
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
                            <Textarea
                                label="Exact ordered symbols (one per line)"
                                description={symbolHint}
                                autosize
                                minRows={3}
                                value={Array.isArray(reel.symbols) ? reel.symbols.join("\n") : ""}
                                onInput={editExactSymbols}
                                onChange={editExactSymbols}
                            />
                            <div className="studio-reel-inline-preview">
                                <Text size="xs" c="dimmed" mb={6}>Sequence preview · stop 1 is the first token</Text>
                                <ReelSymbolTokens
                                    symbols={symbolsOf(reel.symbols)}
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
                                variants.map((variant, index) => (
                                    <div key={index} className="studio-reel-variant">
                                        <Group justify="space-between" align="center" mb="xs">
                                            <Text fw={600} size="sm">Variant {index + 1}</Text>
                                            <Button
                                                size="compact-xs"
                                                variant="subtle"
                                                color="red"
                                                aria-label={`Remove variant ${index + 1}`}
                                                onClick={() =>
                                                    edit((next) => {
                                                        next[selected].variants = definitions(next[selected].variants).filter(
                                                            (_, i) => i !== index,
                                                        );
                                                    })
                                                }
                                            >
                                                Remove
                                            </Button>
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
                                            value={Array.isArray(variant.symbols) ? variant.symbols.join("\n") : ""}
                                            onInput={(event) => editVariantText(index, "symbols", event.currentTarget.value)}
                                            onChange={(event) => editVariantText(index, "symbols", event.currentTarget.value)}
                                        />
                                        <div className="studio-reel-inline-preview">
                                            <Text size="xs" c="dimmed" mb={6}>Sequence preview · stop 1 is the first token</Text>
                                            <ReelSymbolTokens
                                                symbols={symbolsOf(variant.symbols)}
                                                wilds={wilds}
                                                scatters={scatters}
                                                max={32}
                                                emptyLabel="Add symbols to this variant to see its sequence."
                                            />
                                        </div>
                                    </div>
                                ))
                            )}
                            <Button
                                variant="default"
                                onClick={() =>
                                    edit((next) => {
                                        next[selected].variants = [
                                            ...definitions(next[selected].variants),
                                            {id: `variant-${variants.length + 1}`, weight: 1, symbols: []},
                                        ];
                                    })
                                }
                            >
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
                                const denominator = weights?.reduce((sum, weight) => sum + weight, BigInt(0)).toString();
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
                                                    {alternatives.map((variant, i) => (
                                                        <Table.Tr key={i}>
                                                            <Table.Td>{variant.id}</Table.Td>
                                                            <Table.Td>{variant.weight}</Table.Td>
                                                            <Table.Td>
                                                                {probabilities[i] === 0 && variant.weight > 0
                                                                    ? `${weights?.[i]}/${denominator}`
                                                                    : probabilities[i]}
                                                            </Table.Td>
                                                            <Table.Td>{variant.symbols.join(" → ")}</Table.Td>
                                                        </Table.Tr>
                                                    ))}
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
