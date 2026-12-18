import {Button} from "@mantine/core";
import {IconChevronDown} from "@tabler/icons-react";

export type PreviewScenarioKind = "any-win" | "symbol-win" | "free-games" | "free-games-win";

export type PreviewSymbolScenario = {symbolId: string; matchCount: number};

export function readPreviewSymbolScenarios(blueprint: Record<string, unknown>): PreviewSymbolScenario[] {
    const paytable = blueprint.paytable;
    if (typeof paytable !== "object" || paytable === null || Array.isArray(paytable)) return [];
    const declaredSymbols = Array.isArray(blueprint.symbols)
        ? blueprint.symbols.filter((symbol): symbol is string => typeof symbol === "string")
        : [];
    const symbols = [...new Set([...declaredSymbols, ...Object.keys(paytable)])];
    const scenarios: PreviewSymbolScenario[] = [];
    for (const symbolId of symbols) {
        const counts = (paytable as Record<string, unknown>)[symbolId];
        if (typeof counts !== "object" || counts === null || Array.isArray(counts)) continue;
        const matchCounts = Object.entries(counts as Record<string, unknown>)
            .flatMap(([count, payout]) => {
                const matchCount = Number(count);
                return Number.isInteger(matchCount) && matchCount > 0 && typeof payout === "number" && payout > 0
                    ? [matchCount]
                    : [];
            })
            .sort((left, right) => left - right);
        for (const matchCount of matchCounts) scenarios.push({symbolId, matchCount});
    }
    return scenarios;
}

export function PreviewScenariosButton({
    open,
    disabled,
    loading,
    onToggle,
}: {
    open: boolean;
    disabled: boolean;
    loading: boolean;
    onToggle: () => void;
}) {
    return (
        <Button
            variant="default"
            size="lg"
            radius="xl"
            className="studio-preview-scenario-trigger"
            rightSection={(
                <span className="studio-preview-scenario-chevron" data-open={open ? "true" : "false"} aria-hidden="true">
                    <IconChevronDown size={16} stroke={1.8} />
                </span>
            )}
            loading={loading}
            disabled={disabled}
            aria-expanded={open}
            aria-controls="studio-preview-scenarios-panel"
            data-pokie-preview-scenarios="true"
            onClick={onToggle}
        >
            Scenarios
        </Button>
    );
}

export function PreviewScenariosPanel({
    hasFreeGames,
    symbolScenarios,
    disabled,
    onRun,
}: {
    hasFreeGames: boolean;
    symbolScenarios: readonly PreviewSymbolScenario[];
    disabled: boolean;
    onRun: (kind: PreviewScenarioKind, symbol?: PreviewSymbolScenario) => void;
}) {
    return (
        <section className="studio-preview-scenarios-panel" id="studio-preview-scenarios-panel" aria-label="Scenarios" data-pokie-preview-scenarios-panel="true">
            <div className="studio-preview-scenarios-group">
                <span className="studio-preview-scenarios-label">Find a round</span>
                <div className="studio-preview-scenarios-items">
                    <button
                        type="button"
                        className="studio-preview-scenario-chip"
                        disabled={disabled}
                        onClick={() => onRun("any-win")}
                        data-pokie-preview-scenario="any-win"
                    >
                        Any win
                    </button>
                    {hasFreeGames && (
                        <>
                            <button
                                type="button"
                                className="studio-preview-scenario-chip"
                                disabled={disabled}
                                onClick={() => onRun("free-games")}
                                data-pokie-preview-scenario="free-games"
                            >
                                Free games
                            </button>
                            <button
                                type="button"
                                className="studio-preview-scenario-chip"
                                disabled={disabled}
                                onClick={() => onRun("free-games-win")}
                                data-pokie-preview-scenario="free-games-win"
                            >
                                Winning free games
                            </button>
                        </>
                    )}
                </div>
            </div>
            {symbolScenarios.length > 0 && (
                <div className="studio-preview-scenarios-group">
                    <span className="studio-preview-scenarios-label">Symbol wins</span>
                    <div className="studio-preview-scenarios-items studio-preview-scenarios-items--symbols">
                        {symbolScenarios.map((scenario) => (
                            <button
                                key={`${scenario.symbolId}-${scenario.matchCount}`}
                                type="button"
                                className="studio-preview-scenario-chip"
                                disabled={disabled}
                                onClick={() => onRun("symbol-win", scenario)}
                                data-pokie-preview-scenario={`symbol:${scenario.symbolId}:${scenario.matchCount}`}
                            >
                                {scenario.symbolId} × {scenario.matchCount}
                            </button>
                        ))}
                    </div>
                </div>
            )}
        </section>
    );
}
