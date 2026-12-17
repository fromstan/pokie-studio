import {Text} from "@mantine/core";
import type {ReactNode} from "react";

export function formatSummaryNumber(value: number): string {
    if (!Number.isFinite(value)) return "—";
    return value.toLocaleString("en-US", {maximumFractionDigits: 4});
}

export type SummaryCardProps = {
    title: string;
    icon: ReactNode;
    badges?: ReactNode;
    span?: "half" | "wide" | "full";
    className?: string;
    children: ReactNode;
};

/**
 * One distinct panel on the Summary board. Filled cards with a quiet icon head replace the old
 * editorial sections; every card keeps its own edges, so two sections can never read as one paragraph.
 */
export function SummaryCard({title, icon, badges, span = "full", className, children}: SummaryCardProps) {
    return (
        <section className={`studio-summary-card studio-summary-card--${span}${className === undefined ? "" : ` ${className}`}`} aria-label={title}>
            <header className="studio-summary-card-head">
                <span className="studio-summary-card-icon" aria-hidden="true">{icon}</span>
                <Text fw={700} className="studio-summary-card-title">{title}</Text>
                {badges !== undefined && <div className="studio-summary-card-badges">{badges}</div>}
            </header>
            <div className="studio-summary-card-body">{children}</div>
        </section>
    );
}

export function SummaryUnavailable({reason}: {reason: string}) {
    return (
        <div className="studio-summary-unavailable">
            <Text size="sm" c="dimmed">Not available yet.</Text>
            <details className="studio-summary-details">
                <summary>Details</summary>
                <pre>{reason}</pre>
            </details>
        </div>
    );
}
