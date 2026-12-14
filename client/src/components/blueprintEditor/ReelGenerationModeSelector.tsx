import {useState} from "react";
import {useConfirm} from "../../hooks/useConfirm";
import {WholeSequencesEditor} from "./WholeSequencesEditor";
import {Alert, Radio, Text} from "@mantine/core";
import {getReelGenerationMode, setReelGenerationMode, type ReelGenerationMode} from "../../domain/blueprintFormOps";
import type {BlueprintMutate, ReelGenerationModeDraftsRef, ReelStripGenerationDraftsRef} from "../../hooks/useBlueprintEditor";
import {PageSection} from "../common/PageSection";
import {ReelStripGenerationEditor} from "./ReelStripGenerationEditor";
import {ReelStripsEditor} from "./ReelStripsEditor";
import {SymbolWeightsEditor} from "./SymbolWeightsEditor";

function hasWeights(value: unknown): boolean {
    return typeof value === "object" && value !== null && !Array.isArray(value) && Object.keys(value).length > 0;
}

const REEL_SOURCES: Array<{value: ReelGenerationMode; label: string; description: string}> = [
    {value: "default", label: "Default (recommended)", description: "Let the engine build the strips from symbol weights."},
    {value: "reelStrips", label: "Manual reel strips", description: "Type the exact stop order for each reel."},
    {value: "reelStripGeneration", label: "Per-reel modeler", description: "Build each reel from literal stops or generated rules."},
    {value: "symbolWeights", label: "Symbol weights", description: "Set relative weights; the engine builds the strips."},
    {value: "reelSequences", label: "Whole-sequence variants (advanced)", description: "Use complete weighted sequences for each reel."},
];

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

    return (
        <div>
            <PageSection legend="Reel source">
                <Text size="sm" c="dimmed" mb="sm">
                    Choose how strips are built. Switching keeps the other source in this session; only the selected
                    source is saved.
                </Text>
                <Radio.Group value={mode} onChange={(value) => {
                    const targetMode = value as ReelGenerationMode;
                    const hadWeights = hasWeights(blueprint.symbolWeights) || hasWeights(modeDrafts.current.symbolWeights);
                    const change = (): void => {
                        setSequenceDirty(false);
                        Reflect.deleteProperty(modeDrafts.current, "wholeSequenceDraft");
                        onDirtyChange?.(false);
                        setWeightNotice(targetMode === "symbolWeights" && mode !== "symbolWeights" && !hadWeights
                            ? "Symbol weights were filled from the reels already in this design. Review the new table before saving."
                            : undefined);
                        mutate((b) => setReelGenerationMode(b, targetMode, modeDrafts.current));
                    };
                    if (sequenceDirty || modeDrafts.current.wholeSequenceDraft?.dirty) confirm("Switch reel source and discard unapplied whole-sequence edits?", change);
                    else change();
                }}>
                    <div className="studio-reel-source-grid">
                        {REEL_SOURCES.map((source) => (
                            <div
                                key={source.value}
                                className="studio-reel-source-option"
                                data-selected={mode === source.value ? "true" : "false"}
                            >
                                <Radio value={source.value} label={source.label} />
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
