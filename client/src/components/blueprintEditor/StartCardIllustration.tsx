import type {ReactElement} from "react";
import {PAYLINE_PRESETS} from "../../domain/paylinePresets";

export type StartCardIllustrationVariant =
    | "blank"
    | "generated"
    | "starter"
    | "par"
    | "existing"
    | "lines20"
    | "ways243"
    | "ways6x5"
    | "clusters"
    | "clusters6x5";

type Grid = {
    readonly x: number;
    readonly y: number;
    readonly cell: number;
    readonly gap: number;
    readonly cols: number;
    readonly rows: number;
};

const FIVE_BY_THREE: Grid = {x: 7, y: 25, cell: 9.2, gap: 1.6, cols: 5, rows: 3};
const SIX_BY_FIVE: Grid = {x: 8, y: 14, cell: 7.4, gap: 1.1, cols: 6, rows: 5};
const SPREADSHEET: Grid = {x: 9, y: 18, cell: 9, gap: 1.2, cols: 4, rows: 4};
const CLASSIC_20_PAYLINES = PAYLINE_PRESETS.find((preset) => preset.id === "5x3-classic-20")?.lines ?? [];

function cellRect(grid: Grid, column: number, row: number, className = "cell"): ReactElement {
    return (
        <rect
            key={`${row}-${column}`}
            className={className}
            x={grid.x + column * (grid.cell + grid.gap)}
            y={grid.y + row * (grid.cell + grid.gap)}
            width={grid.cell}
            height={grid.cell}
            rx={1.8}
        />
    );
}

function gridCells(grid: Grid, className = "cell"): ReactElement[] {
    const cells: ReactElement[] = [];
    for (let row = 0; row < grid.rows; row += 1) {
        for (let column = 0; column < grid.cols; column += 1) {
            cells.push(cellRect(grid, column, row, className));
        }
    }
    return cells;
}

function center(grid: Grid, column: number, row: number): {x: number; y: number} {
    return {
        x: grid.x + column * (grid.cell + grid.gap) + grid.cell / 2,
        y: grid.y + row * (grid.cell + grid.gap) + grid.cell / 2,
    };
}

function symbolAt(x: number, y: number, tone: string, shape: number): ReactElement {
    if (shape % 3 === 0) return <circle key={`${x}-${y}-circle`} className={tone} cx={x} cy={y} r={2.1} />;
    if (shape % 3 === 1) {
        return <rect key={`${x}-${y}-diamond`} className={tone} x={x - 2} y={y - 2} width={4} height={4} rx={0.6} transform={`rotate(45 ${x} ${y})`} />;
    }
    return <path key={`${x}-${y}-triangle`} className={tone} d={`M${x} ${y - 2.3} L${x + 2.3} ${y + 1.9} L${x - 2.3} ${y + 1.9} Z`} />;
}

function topDots(): ReactElement {
    return (
        <g>
            <circle className="muted" cx={10} cy={11} r={1.3} />
            <circle className="muted" cx={14.5} cy={11} r={1.3} />
            <circle className="muted" cx={19} cy={11} r={1.3} />
        </g>
    );
}

function filledGrid(grid: Grid, seedOffset = 0): ReactElement {
    const tones = ["ink", "teal", "gold", "accent"];
    const symbols: ReactElement[] = [];
    for (let row = 0; row < grid.rows; row += 1) {
        for (let column = 0; column < grid.cols; column += 1) {
            const point = center(grid, column, row);
            symbols.push(symbolAt(point.x, point.y, tones[(row + column + seedOffset) % tones.length]!, row * 2 + column + seedOffset));
        }
    }
    return <g>{symbols}</g>;
}

function actualPaylines(grid: Grid, lines: readonly number[][]): ReactElement[] {
    return lines.map((line, index) => {
        const points = line.map((row, column) => center(grid, column, row));
        const d = points.map((point, pointIndex) => `${pointIndex === 0 ? "M" : "L"}${point.x} ${point.y}`).join(" ");
        return (
            <path
                key={`payline-${index}`}
                className={index < 5 ? "line" : "line faint"}
                d={d}
                strokeWidth={index < 5 ? 1.05 : 0.55}
            />
        );
    });
}

function payoffLines(grid: Grid, count: 3 | 5): ReactElement {
    const paths: ReactElement[] = [];
    for (let index = 0; index < count; index += 1) {
        const row = index % grid.rows;
        const start = center(grid, 0, row);
        const end = center(grid, grid.cols - 1, row);
        if (index >= 3) {
            const peak = center(grid, 2, (row + 1) % grid.rows);
            paths.push(<path key={`line-${index}`} className="line" d={`M${start.x} ${start.y} L${peak.x} ${peak.y} L${end.x} ${start.y}`} strokeWidth={1.25} />);
        } else {
            paths.push(<path key={`line-${index}`} className="line" d={`M${start.x} ${start.y} H${end.x}`} strokeWidth={1.4} />);
        }
    }
    return <g>{paths}</g>;
}

function waysArrows(grid: Grid): ReactElement {
    const arrows: ReactElement[] = [];
    const rows = grid.rows === 3 ? [0, 1, 2] : [1, 2, 3];
    for (const row of rows) {
        const start = center(grid, 0, row);
        const end = center(grid, grid.cols - 1, row);
        const tip = end.x + 2.2;
        arrows.push(<path key={`way-${row}`} className="line" d={`M${start.x} ${start.y} H${tip}`} strokeWidth={1.35} />);
        arrows.push(<path key={`tip-${row}`} className="line" d={`M${tip - 2.4} ${start.y - 2.2} L${tip} ${start.y} L${tip - 2.4} ${start.y + 2.2}`} strokeWidth={1.35} />);
    }
    return <g>{arrows}</g>;
}

function clusterCells(grid: Grid, cells: ReadonlyArray<readonly [number, number]>): ReactElement {
    const highlights = cells.map(([column, row]) => cellRect(grid, column, row, "cell cluster-cell"));
    const links: ReactElement[] = [];
    for (let index = 1; index < cells.length; index += 1) {
        const previous = center(grid, cells[index - 1]![0], cells[index - 1]![1]);
        const next = center(grid, cells[index]![0], cells[index]![1]);
        links.push(<path key={`link-${index}`} className="cluster-link" d={`M${previous.x} ${previous.y} L${next.x} ${next.y}`} />);
    }
    const symbols = cells.map(([column, row], index) => {
        const point = center(grid, column, row);
        return symbolAt(point.x, point.y, "accent", index);
    });
    return <g>{highlights}{links}{symbols}</g>;
}

function IllustrationContent({variant}: {variant: StartCardIllustrationVariant}) {
    switch (variant) {
        case "blank":
            return (
                <g>
                    {topDots()}
                    {gridCells(FIVE_BY_THREE, "cell cell-dashed")}
                    <path className="muted-line" d="M29 39 h6 M32 36 v6" strokeWidth={1.4} />
                </g>
            );
        case "generated":
            return (
                <g>
                    {topDots()}
                    {gridCells(FIVE_BY_THREE)}
                    {filledGrid(FIVE_BY_THREE, 1)}
                    <path className="accent" d="M50 8 l1.2 3.2 L54.4 12.4 l-3.2 1.2 L50 16.8 l-1.2-3.2 L45.6 12.4 l3.2-1.2 Z" />
                </g>
            );
        case "starter":
            return (
                <g>
                    {topDots()}
                    {gridCells(FIVE_BY_THREE)}
                    {payoffLines(FIVE_BY_THREE, 3)}
                </g>
            );
        case "par":
            return (
                <g>
                    {topDots()}
                    {gridCells(SPREADSHEET, "cell")}
                    {Array.from({length: 4}, (_, column) => cellRect(SPREADSHEET, column, 0, "cell accent-soft"))}
                    <path className="accent-line" d="M49 6 v7 m-3-3 l3 3 l3-3" strokeWidth={1.5} />
                    <path className="muted-line" d="M13 45 v5 M19 42 v8 M25 44 v6" strokeWidth={1.2} />
                </g>
            );
        case "existing":
            return (
                <g>
                    <rect className="cell back-card" x={15} y={12} width={38} height={30} rx={5} />
                    <rect className="cell back-card" x={10.5} y={17} width={43} height={33} rx={5.5} />
                    <rect className="front-card" x={6} y={22} width={52} height={34} rx={6} />
                    <g>
                        {gridCells({x: 10, y: 27, cell: 8, gap: 1.5, cols: 4, rows: 2}, "cell mini-cell")}
                    </g>
                </g>
            );
        case "lines20":
            return (
                <g>
                    {topDots()}
                    {gridCells(FIVE_BY_THREE)}
                    {actualPaylines(FIVE_BY_THREE, CLASSIC_20_PAYLINES)}
                </g>
            );
        case "ways243":
            return (
                <g>
                    {topDots()}
                    {gridCells(FIVE_BY_THREE)}
                    {waysArrows(FIVE_BY_THREE)}
                </g>
            );
        case "ways6x5":
            return (
                <g>
                    {topDots()}
                    {gridCells(SIX_BY_FIVE)}
                    {waysArrows(SIX_BY_FIVE)}
                </g>
            );
        case "clusters":
            return (
                <g>
                    {topDots()}
                    {gridCells(FIVE_BY_THREE)}
                    {clusterCells(FIVE_BY_THREE, [[0, 0], [1, 0], [1, 1], [2, 1]])}
                </g>
            );
        case "clusters6x5":
            return (
                <g>
                    {topDots()}
                    {gridCells(SIX_BY_FIVE)}
                    {clusterCells(SIX_BY_FIVE, [[1, 1], [2, 1], [2, 2], [3, 2], [3, 3], [4, 2]])}
                </g>
            );
    }
}

/**
 * A small square preview of the mechanic a starting card will apply: empty reels, generated symbols,
 * paylines, adjacent ways, clusters, a PAR spreadsheet, or a stack of existing projects. It is
 * decorative because the card's own title and description already name the choice.
 */
export function StartCardIllustration({variant, size = 60}: {variant: StartCardIllustrationVariant; size?: number}) {
    return (
        <svg
            className="studio-start-illustration"
            width={size}
            height={size}
            viewBox="0 0 64 64"
            aria-hidden="true"
            focusable="false"
        >
            <rect className="bg" x={1} y={1} width={62} height={62} rx={10} />
            <IllustrationContent variant={variant} />
        </svg>
    );
}
