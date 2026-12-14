/**
 * A flat schematic of the board. It renders the selected reel/row counts and, when paylines are
 * supplied, overlays every authored line. The SVG is decorative: the surrounding captions and line
 * summaries carry the same information in text.
 */
export function BoardPreview({
    reels,
    rows,
    paylines = [],
    activeLine,
    highlightedCells = [],
    compact = false,
}: {
    reels: number;
    rows: number;
    paylines?: readonly (readonly number[])[];
    activeLine?: number;
    highlightedCells?: readonly {reel: number; row: number}[];
    compact?: boolean;
}) {
    const safeReels = Math.max(1, Math.floor(Number.isFinite(reels) ? reels : 1));
    const safeRows = Math.max(1, Math.floor(Number.isFinite(rows) ? rows : 1));
    const cell = compact ? 14 : 26;
    const gap = compact ? 3 : 5;
    const padding = compact ? 0 : 2;
    const labelGutter = compact ? 0 : 24;
    const bottomGutter = compact ? 0 : 18;
    const gridWidth = safeReels * cell + Math.max(0, safeReels - 1) * gap;
    const gridHeight = safeRows * cell + Math.max(0, safeRows - 1) * gap;
    const x0 = labelGutter + padding;
    const y0 = padding;
    const width = x0 + gridWidth + padding;
    const height = y0 + gridHeight + bottomGutter + padding;

    const center = (reel: number, row: number) => ({
        x: x0 + reel * (cell + gap) + cell / 2,
        y: y0 + row * (cell + gap) + cell / 2,
    });

    const linePoints = (line: readonly number[]) =>
        line.slice(0, safeReels).flatMap((value, reel) => {
            const numeric = typeof value === "number" && Number.isFinite(value) ? Math.round(value) : 0;
            const row = Math.max(0, Math.min(safeRows - 1, numeric));
            return [{reel, row, ...center(reel, row)}];
        });

    const activePoints = activeLine === undefined ? [] : linePoints(paylines[activeLine] ?? []);
    const isOnActiveLine = (reel: number, row: number) =>
        activePoints.some((point) => point.reel === reel && point.row === row);
    const isHighlighted = (reel: number, row: number) =>
        highlightedCells.some((cell) => cell.reel === reel && cell.row === row);

    return (
        <svg
            className={`studio-board-preview${compact ? " studio-board-preview--compact" : ""}`}
            viewBox={`0 0 ${width} ${height}`}
            data-pokie-board-preview="true"
            data-pokie-board-reels={safeReels}
            data-pokie-board-rows={safeRows}
            aria-hidden="true"
            focusable="false"
        >
            {Array.from({length: safeRows}, (_, row) =>
                Array.from({length: safeReels}, (_, reel) => (
                    <rect
                        key={`cell-${row}-${reel}`}
                        className={`board-cell${isOnActiveLine(reel, row) ? " board-cell--on-line" : ""}${isHighlighted(reel, row) ? " board-cell--highlight" : ""}`}
                        x={x0 + reel * (cell + gap)}
                        y={y0 + row * (cell + gap)}
                        width={cell}
                        height={cell}
                        rx={compact ? 2 : 3}
                    />
                )),
            )}
            {!compact && Array.from({length: safeRows}, (_, row) => {
                const point = center(0, row);
                return (
                    <text key={`row-${row}`} className="board-label" x={x0 - 7} y={point.y} textAnchor="end" dominantBaseline="middle">
                        {row + 1}
                    </text>
                );
            })}
            {!compact && Array.from({length: safeReels}, (_, reel) => {
                const point = center(reel, 0);
                return (
                    <text key={`reel-${reel}`} className="board-label" x={point.x} y={y0 + gridHeight + 13} textAnchor="middle">
                        {reel + 1}
                    </text>
                );
            })}
            {paylines.map((line, index) => {
                const points = linePoints(line);
                if (points.length === 0) return null;
                const isActive = activeLine === index;
                const isDimmed = activeLine !== undefined && !isActive;
                return (
                    <g
                        key={`line-${index}`}
                        className={`studio-board-line${isActive ? " studio-board-line--active" : ""}${isDimmed ? " studio-board-line--dimmed" : ""}`}
                    >
                        <polyline points={points.map((point) => `${point.x},${point.y}`).join(" ")} />
                        {points.map((point) => (
                            <circle key={`${point.reel}-${point.row}`} className="board-point" cx={point.x} cy={point.y} r={compact ? 2.2 : 3.2} />
                        ))}
                    </g>
                );
            })}
        </svg>
    );
}
