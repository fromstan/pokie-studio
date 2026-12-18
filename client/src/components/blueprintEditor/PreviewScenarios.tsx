import {Button, Menu} from "@mantine/core";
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

export function PreviewScenarios({
    hasFreeGames,
    symbolScenarios,
    disabled,
    loading,
    onRun,
}: {
    hasFreeGames: boolean;
    symbolScenarios: readonly PreviewSymbolScenario[];
    disabled: boolean;
    loading: boolean;
    onRun: (kind: PreviewScenarioKind, symbol?: PreviewSymbolScenario) => void;
}) {
    return (
        <Menu shadow="md" width={230} position="bottom-start" withinPortal>
            <Menu.Target>
                <Button
                    variant="default"
                    size="lg"
                    radius="xl"
                    rightSection={<IconChevronDown size={16} stroke={1.8} aria-hidden="true" />}
                    loading={loading}
                    disabled={disabled}
                    data-pokie-preview-scenarios="true"
                    className="studio-preview-scenario-trigger"
                >
                    Scenarios
                </Button>
            </Menu.Target>
            <Menu.Dropdown className="studio-preview-scenarios-menu">
                <Menu.Label>Find a round</Menu.Label>
                <Menu.Item onClick={() => onRun("any-win")} data-pokie-preview-scenario="any-win">Any win</Menu.Item>
                {hasFreeGames && (
                    <>
                        <Menu.Item onClick={() => onRun("free-games")} data-pokie-preview-scenario="free-games">Free games</Menu.Item>
                        <Menu.Item onClick={() => onRun("free-games-win")} data-pokie-preview-scenario="free-games-win">Winning free games</Menu.Item>
                    </>
                )}
                {symbolScenarios.length > 0 && (
                    <>
                        <Menu.Divider />
                        <Menu.Label>Symbol wins</Menu.Label>
                        {symbolScenarios.map((scenario) => (
                            <Menu.Item
                                key={`${scenario.symbolId}-${scenario.matchCount}`}
                                onClick={() => onRun("symbol-win", scenario)}
                                data-pokie-preview-scenario={`symbol:${scenario.symbolId}:${scenario.matchCount}`}
                            >
                                {scenario.symbolId} × {scenario.matchCount}
                            </Menu.Item>
                        ))}
                    </>
                )}
            </Menu.Dropdown>
        </Menu>
    );
}
