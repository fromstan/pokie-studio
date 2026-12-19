import {Alert, Button, NumberInput, SegmentedControl, Text} from "@mantine/core";
import {clusterGridBounds, clusterPaytableIssues, extendClusterPaytable} from "../../domain/clusterPaytable";
import type {BlueprintMutate} from "../../hooks/useBlueprintEditor";

type WinModelType = "lines" | "ways" | "clusters";

type WinModelSelection = {type: WinModelType; minimumClusterSize?: number};

function readWinModel(blueprint: Record<string, unknown>): WinModelSelection {
    const raw = blueprint.winModel;
    if (raw !== null && typeof raw === "object" && !Array.isArray(raw)) {
        const record = raw as Record<string, unknown>;
        if (record.type === "lines" || record.type === "ways" || record.type === "clusters") {
            const minimum = record.minimumClusterSize;
            return {
                type: record.type,
                ...(typeof minimum === "number" && Number.isFinite(minimum) ? {minimumClusterSize: minimum} : {}),
            };
        }
    }
    // A Blueprint with no authored win model uses the engine's line default.
    return {type: "lines"};
}

function hasPaylines(blueprint: Record<string, unknown>): boolean {
    return Array.isArray(blueprint.paylines) && blueprint.paylines.length > 0;
}

function hasPaytable(blueprint: Record<string, unknown>): boolean {
    const paytable = blueprint.paytable;
    return paytable !== null && typeof paytable === "object" && !Array.isArray(paytable) && Object.keys(paytable).length > 0;
}

/** True for the engine's default/line model, including a Blueprint that never authored `winModel`. */
export function isLineWinModel(blueprint: Record<string, unknown>): boolean {
    return readWinModel(blueprint).type === "lines";
}

const WIN_MODEL_DESCRIPTIONS: Record<WinModelType, string> = {
    lines: "Wins follow authored lines.",
    ways: "Adjacent reels match left to right.",
    clusters: "Connected matching groups win.",
};

/**
 * Board-level win evaluation controls, inside the Layout section. Lines keeps the authored line table;
 * Ways and cluster models ignore it. The authored paylines are deliberately not deleted when switching
 * models, so an author can switch back without retyping the line set.
 */
export function WinModelControls({blueprint, mutate}: {blueprint: Record<string, unknown>; mutate: BlueprintMutate}) {
    const winModel = readWinModel(blueprint);
    const clusterBounds = winModel.type === "clusters" ? clusterGridBounds(blueprint) : undefined;
    const clusterIssues = winModel.type === "clusters" ? clusterPaytableIssues(blueprint) : [];
    const setType = (type: WinModelType): void => mutate((draft) => {
        if (type === "clusters") {
            draft.winModel = {type, minimumClusterSize: winModel.minimumClusterSize ?? 5};
            return;
        }
        draft.winModel = {type};
        // Returning to Lines after removing the dormant line table must start empty, not let the
        // engine's built-in defaults masquerade as authored paylines.
        if (type === "lines" && !Array.isArray(draft.paylines)) draft.paylines = [];
    });

    return (
        <div className="studio-win-model" data-pokie-win-model="true">
            <Text component="h3" className="studio-layout-subheading">Win model</Text>
            <SegmentedControl
                value={winModel.type}
                fullWidth
                aria-label="Win model"
                data={[
                    {value: "lines", label: "Lines"},
                    {value: "ways", label: "Ways"},
                    {value: "clusters", label: "Clusters"},
                ]}
                onChange={(value) => {
                    if (value === "lines" || value === "ways" || value === "clusters") setType(value);
                }}
            />
            <Text size="sm" c="dimmed" mt="xs">
                {WIN_MODEL_DESCRIPTIONS[winModel.type]}
            </Text>
            {winModel.type === "clusters" && (
                <NumberInput
                    label="Minimum cluster size"
                    min={2}
                    max={1024}
                    step={1}
                    value={winModel.minimumClusterSize ?? 5}
                    onChange={(value) => {
                        if (typeof value !== "number" || !Number.isInteger(value) || value < 2) return;
                        mutate((draft) => {
                            draft.winModel = {type: "clusters", minimumClusterSize: value};
                        });
                    }}
                    mt="sm"
                    className="studio-win-model-cluster"
                />
            )}
            {winModel.type !== "lines" && hasPaylines(blueprint) && (
                <Alert
                    color="yellow"
                    variant="light"
                    title="Paylines are not used by this win model"
                    mt="sm"
                    data-pokie-win-model-paylines-warning="true"
                >
                    <Text size="sm">
                        {winModel.type} wins ignore lines. They stay here until you remove them.
                        {hasPaytable(blueprint) ? " RTP may change; check Overview." : ""}
                    </Text>
                    <Button
                        variant="default"
                        size="xs"
                        mt="xs"
                        onClick={() => mutate((draft) => {
                            Reflect.deleteProperty(draft, "paylines");
                        })}
                    >
                        Remove unused paylines
                    </Button>
                </Alert>
            )}
            {winModel.type === "clusters" && clusterIssues.length > 0 && (
                <Alert
                    color="yellow"
                    variant="light"
                    title="Cluster paytable needs attention"
                    mt="sm"
                    data-pokie-win-model-cluster-paytable-warning="true"
                >
                    <Text size="sm">
                        Cluster wins pay for connected groups from {clusterBounds?.minimum ?? 5} to {clusterBounds?.maximum ?? "the whole grid"} cells.
                        The current paytable has line-style rows or gaps, so some groups would pay zero.
                    </Text>
                    <Button
                        variant="default"
                        size="xs"
                        mt="xs"
                        data-pokie-extend-cluster-paytable="true"
                        onClick={() => mutate((draft) => {
                            extendClusterPaytable(draft);
                        })}
                    >
                        Extend cluster paytable
                    </Button>
                </Alert>
            )}
            {winModel.type !== "lines" && !(winModel.type === "clusters" && clusterIssues.length > 0) && !hasPaylines(blueprint) && hasPaytable(blueprint) && (
                <Alert
                    color="yellow"
                    variant="light"
                    title="RTP may change"
                    mt="sm"
                    data-pokie-win-model-rtp-warning="true"
                >
                    <Text size="sm">This model can pay more combinations. Check Overview before saving.</Text>
                </Alert>
            )}
        </div>
    );
}
