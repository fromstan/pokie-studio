import {Text} from "@mantine/core";

/**
 * A compact, read-only visual of an ordered reel strip. Stops keep their order and wild/scatter
 * symbols are tinted, so an author can recognise the strip before opening the full editor.
 */
export function ReelSymbolTokens({
    symbols,
    wilds = [],
    scatters = [],
    max = 32,
    emptyLabel = "No stops yet.",
    ariaLabel,
}: {
    symbols: readonly string[];
    wilds?: readonly string[];
    scatters?: readonly string[];
    max?: number;
    emptyLabel?: string;
    ariaLabel?: string;
}) {
    if (symbols.length === 0) {
        return <Text size="xs" c="dimmed">{emptyLabel}</Text>;
    }
    const visible = symbols.slice(0, Math.max(0, max));
    const hidden = symbols.length - visible.length;
    return (
        <div className="studio-reel-token-row" aria-label={ariaLabel}>
            {visible.map((symbolId, index) => {
                const role = wilds.includes(symbolId) ? " is-wild" : scatters.includes(symbolId) ? " is-scatter" : "";
                return (
                    <span
                        key={`${symbolId}-${index}`}
                        className={`studio-reel-token${role}`}
                        title={`Stop ${index + 1}: ${symbolId}${role === " is-wild" ? " (wild)" : role === " is-scatter" ? " (scatter)" : ""}`}
                    >
                        {symbolId}
                    </span>
                );
            })}
            {hidden > 0 && <span className="studio-reel-token studio-reel-token--more">+{hidden}</span>}
        </div>
    );
}
