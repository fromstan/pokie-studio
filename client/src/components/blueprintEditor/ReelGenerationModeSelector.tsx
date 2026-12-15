import {useEffect, useState, type ReactNode} from "react";
import {useConfirm} from "../../hooks/useConfirm";
import {WholeSequencesEditor} from "./WholeSequencesEditor";
import {Alert, Button, Group, Radio, Text} from "@mantine/core";
import {IconChartBar, IconLayoutGrid, IconListDetails, IconRecycle, IconSettings} from "@tabler/icons-react";
import {ReelsSymbolsSequencesGenerator, SeededRandomNumberGenerator} from "@fromstan/pokie-core/browser";
import {getReelGenerationMode, setReelGenerationMode, type ReelGenerationMode} from "../../domain/blueprintFormOps";
import type {BlueprintMutate, ReelGenerationModeDraftsRef, ReelStripGenerationDraftsRef} from "../../hooks/useBlueprintEditor";
import {EmptyState} from "../common/EmptyState";
import {PageSection} from "../common/PageSection";
import {symbolArtworkFromBlueprint} from "../common/SymbolPresentation";
import {asStringList} from "../../domain/asStringList";
import {ReelSymbolTokens} from "./ReelSymbolTokens";
import {ReelStripGenerationEditor} from "./ReelStripGenerationEditor";
import {ReelStripsEditor} from "./ReelStripsEditor";
import {StopWindowPreview} from "./StopWindowPreview";
import {SymbolWeightsEditor} from "./SymbolWeightsEditor";

function hasWeights(value: unknown): boolean {
    return typeof value === "object" && value !== null && !Array.isArray(value) && Object.keys(value).length > 0;
}

const REEL_SOURCES: Array<{value: ReelGenerationMode; label: string; description: string; icon: ReactNode}> = [
    {value: "default", label: "Default (recommended)", description: "Zero setup: let the engine choose the reel mix and strip length.", icon: <IconSettings size={15} stroke={1.7} aria-hidden="true" />},
    {value: "reelStrips", label: "Manual reel strips", description: "Author the exact stop order for every reel.", icon: <IconListDetails size={15} stroke={1.7} aria-hidden="true" />},
    {value: "reelStripGeneration", label: "Per-reel modeler", description: "Mix literal strips and per-reel generated rules.", icon: <IconLayoutGrid size={15} stroke={1.7} aria-hidden="true" />},
    {value: "symbolWeights", label: "Symbol weights", description: "Share one stop-weight table across every reel.", icon: <IconChartBar size={15} stroke={1.7} aria-hidden="true" />},
    {value: "reelSequences", label: "Whole-sequence variants (advanced)", description: "Use complete exact or weighted sequences per reel.", icon: <IconRecycle size={15} stroke={1.7} aria-hidden="true" />},
];

function count(value: unknown, fallback: number): number {
    return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : fallback;
}

// Use the same browser-safe generator and default stop weights the engine applies to an implicit
// default reel model. A fixed illustrative seed keeps the guide stable while editing; the build's
// own strips are seeded from the blueprint hash and may land in a different order.
function defaultSampleStrips(
    symbols: readonly string[],
    wilds: readonly string[],
    scatters: readonly string[],
    reels: number,
): string[][] {
    if (symbols.length === 0) return [];
    const seed = `studio-default-preview:${reels}:${symbols.join("\u0000")}|${wilds.join("\u0000")}|${scatters.join("\u0000")}`;
    return new ReelsSymbolsSequencesGenerator<string>(new SeededRandomNumberGenerator(seed))
        .generate(reels, [...symbols], [...wilds], [...scatters])
        .map((strip) => strip.toArray());
}

function DefaultReelsGuide({blueprint, onSwitchMode}: {blueprint: Record<string, unknown>; onSwitchMode: (mode: ReelGenerationMode) => void}) {
    const symbols = asStringList(blueprint.symbols);
    const wilds = asStringList(blueprint.wilds);
    const scatters = asStringList(blueprint.scatters);
    const reels = count(blueprint.reels, 5);
    const rows = count(blueprint.rows, 3);
    const sampleRows = Math.min(Math.max(rows, 2), 4);
    const sampleStrips = defaultSampleStrips(symbols, wilds, scatters, reels);
    const artwork = symbolArtworkFromBlueprint(blueprint);
    const [selectedReel, setSelectedReel] = useState(0);
    useEffect(() => {
        if (selectedReel >= sampleStrips.length) setSelectedReel(Math.max(0, sampleStrips.length - 1));
    }, [sampleStrips.length, selectedReel]);
    const selectedStrip = sampleStrips[selectedReel] ?? sampleStrips[0] ?? [];
    return (
        <PageSection legend="Engine default reels" icon={<IconSettings size={17} stroke={1.7} aria-hidden="true" />}>
            <div className="studio-reel-default-grid">
                <div className="studio-reel-default-visual">
                    <div className="studio-reel-flow" aria-hidden="true">
                        <span className="studio-reel-flow-node"><IconChartBar size={14} stroke={1.7} /> {symbols.length} symbols</span>
                        <span className="studio-reel-flow-arrow">→</span>
                        <span className="studio-reel-flow-node">Engine defaults</span>
                        <span className="studio-reel-flow-arrow">→</span>
                        <span className="studio-reel-flow-node"><IconRecycle size={14} stroke={1.7} /> {reels} × {rows} board</span>
                    </div>
                    {symbols.length === 0 ? (
                        <EmptyState message="Add symbols in Symbols to see a sample reel layout." />
                    ) : (
                        <>
                            <div className="studio-reel-default-columns" aria-hidden="true">
                                {Array.from({length: Math.min(reels, 6)}, (_, reelIndex) => {
                                    const strip = sampleStrips[reelIndex] ?? symbols;
                                    return (
                                        <div key={reelIndex} className="studio-reel-default-column">
                                            <Text size="xs" c="dimmed" ta="center">Reel {reelIndex + 1}</Text>
                                            {Array.from({length: sampleRows}, (_, rowIndex) => {
                                                const symbolId = strip.length === 0
                                                    ? (symbols[rowIndex % symbols.length] as string)
                                                    : (strip[rowIndex % strip.length] as string);
                                                const role = wilds.includes(symbolId) ? " is-wild" : scatters.includes(symbolId) ? " is-scatter" : "";
                                                return <span key={rowIndex} className={`studio-reel-token${role}`}>{symbolId}</span>;
                                            })}
                                        </div>
                                    );
                                })}
                            </div>
                            <Text size="xs" c="dimmed">
                                Illustrative sample only — shuffled by the engine&apos;s default generator and stop weights; the
                                exact strip order is seeded from this design during build.
                            </Text>
                        </>
                    )}
                </div>
                <div className="studio-reel-default-copy">
                    <Text fw={600} size="sm">A zero-maintenance reel source</Text>
                    <Text size="sm" c="dimmed">
                        Studio saves no authored reel model. The engine chooses the strips at build time, so the design stays
                        compact but gives you no direct control over the stop order.
                    </Text>
                    <dl className="studio-reel-default-facts">
                        <div><dt>Reels</dt><dd>{reels}</dd></div>
                        <div><dt>Rows</dt><dd>{rows}</dd></div>
                        <div><dt>Symbols</dt><dd>{symbols.length}</dd></div>
                        <div><dt>Authored reel data</dt><dd>None</dd></div>
                    </dl>
                    <div className="studio-reel-hint">
                        <Text size="sm">Need exact control? Switch to <strong>Manual reel strips</strong> or <strong>Symbol weights</strong>.</Text>
                        <Group gap="xs" mt="xs" wrap="wrap">
                            <Button
                                size="xs"
                                variant="default"
                                onClick={() => onSwitchMode("reelStrips")}
                                data-pokie-switch-reel-source="reelStrips"
                            >
                                Use Manual strips
                            </Button>
                            <Button
                                size="xs"
                                variant="default"
                                onClick={() => onSwitchMode("symbolWeights")}
                                data-pokie-switch-reel-source="symbolWeights"
                            >
                                Use Symbol weights
                            </Button>
                        </Group>
                    </div>
                </div>
            </div>
            {sampleStrips.length > 0 && (
                <PageSection legend="Stop window preview" variant="plain" className="studio-reel-default-viewer">
                    <Text size="sm" c="dimmed" mb="sm">
                        Inspect the shuffled sample for one reel with the same stop window and track controls as the
                        authored reel models. The exact build order is seeded from the full design.
                    </Text>
                    <div className="studio-reel-selector" role="group" aria-label="Choose a default sample reel">
                        {sampleStrips.map((strip, reelIndex) => (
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
                    <StopWindowPreview
                        key={`${selectedReel}-${selectedStrip.length}`}
                        strip={selectedStrip}
                        defaultRows={rows}
                        wilds={wilds}
                        scatters={scatters}
                        artwork={artwork}
                    />
                </PageSection>
            )}
        </PageSection>
    );
}

export function ReelGenerationModeSelector({
    blueprint,
    mutate,
    drafts,
    modeDrafts,
    revision,
    onDirtyChange,
}: {
    blueprint: Record<string, unknown>;
    mutate: BlueprintMutate;
    drafts: ReelStripGenerationDraftsRef;
    modeDrafts: ReelGenerationModeDraftsRef;
    revision: number;
    onDirtyChange?: (dirty: boolean) => void;
}) {
    const confirm = useConfirm();
    const [sequenceDirty, setSequenceDirty] = useState(false);
    const [weightNotice, setWeightNotice] = useState<string>();
    const mode = getReelGenerationMode(blueprint);
    const switchMode = (targetMode: ReelGenerationMode): void => {
        if (targetMode === mode) return;
        const hadWeights = hasWeights(blueprint.symbolWeights) || hasWeights(modeDrafts.current.symbolWeights);
        const change = (): void => {
            setSequenceDirty(false);
            Reflect.deleteProperty(modeDrafts.current, "wholeSequenceDraft");
            onDirtyChange?.(false);
            if (targetMode === "symbolWeights" && !hadWeights) {
                setWeightNotice(mode === "reelStrips" || mode === "reelStripGeneration" || mode === "reelSequences"
                    ? "Symbol weights were filled from the reels already in this design. Review the new table before saving."
                    : "Symbol weights start with equal weight 1 for each configured symbol. Review the new table before saving.");
            } else {
                setWeightNotice(undefined);
            }
            mutate((b) => setReelGenerationMode(b, targetMode, modeDrafts.current));
        };
        if (sequenceDirty || modeDrafts.current.wholeSequenceDraft?.dirty) confirm("Switch reel source and discard unapplied whole-sequence edits?", change);
        else change();
    };

    return (
        <div>
            <PageSection legend="Reel source">
                <Text size="sm" c="dimmed" mb="sm">
                    Choose how strips are built. Switching keeps the other source in this session; only the selected
                    source is saved.
                </Text>
                <Radio.Group value={mode} onChange={(value) => switchMode(value as ReelGenerationMode)}>
                    <div className="studio-reel-source-grid">
                        {REEL_SOURCES.map((source) => (
                            <div
                                key={source.value}
                                className="studio-reel-source-option"
                                data-selected={mode === source.value ? "true" : "false"}
                            >
                                <Radio
                                    value={source.value}
                                    label={(
                                        <span className="studio-reel-source-label">
                                            <span className="studio-reel-source-icon">{source.icon}</span>
                                            {source.label}
                                        </span>
                                    )}
                                />
                                <Text size="xs" c="dimmed" className="studio-reel-source-description">
                                    {source.description}
                                </Text>
                            </div>
                        ))}
                    </div>
                </Radio.Group>
                {weightNotice !== undefined && (
                    <Alert color="blue" variant="light" mt="sm" data-pokie-symbol-weights-prefill="true">
                        <Text size="sm">{weightNotice}</Text>
                    </Alert>
                )}
            </PageSection>

            {mode === "default" && <DefaultReelsGuide blueprint={blueprint} onSwitchMode={switchMode} />}
            {mode === "reelSequences" && <WholeSequencesEditor blueprint={blueprint} mutate={mutate} revision={revision} modeDrafts={modeDrafts} onDirtyChange={dirty => {
                setSequenceDirty(dirty);
                onDirtyChange?.(dirty);
            }} />}
            {mode === "reelStrips" && <ReelStripsEditor blueprint={blueprint} mutate={mutate} />}
            {mode === "reelStripGeneration" && <ReelStripGenerationEditor blueprint={blueprint} mutate={mutate} drafts={drafts} revision={revision} />}
            {mode === "symbolWeights" && <SymbolWeightsEditor blueprint={blueprint} mutate={mutate} />}
        </div>
    );
}
