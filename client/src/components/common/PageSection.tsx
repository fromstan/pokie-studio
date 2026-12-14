import {Fieldset, Group} from "@mantine/core";
import {createContext, createElement, useContext, type ReactNode} from "react";

// A real heading inside the fieldset legend so assistive technology can navigate the page by
// section. The nesting depth decides the level: top-level sections are H2, a section inside one is
// H3, and so on. Fieldset's own legend remains the visual label; the heading only supplies outline
// semantics and inherits every bit of the legend's typography.
const PageSectionDepthContext = createContext(0);

// `action`, when given, renders alongside `legend` (e.g. a section's own Edit/Save/Cancel controls --
// see GameModelSections.tsx) instead of requiring every caller that needs one to hand-roll its own
// legend layout.
export function PageSection({
    id,
    className,
    legend,
    icon,
    action,
    hidden,
    variant = "card",
    showLegend = true,
    children,
}: {
    id?: string;
    className?: string;
    legend: string;
    /** A decorative icon that helps scanners recognize the section before reading its title. */
    icon?: ReactNode;
    action?: ReactNode;
    hidden?: boolean;
    /**
     * `"card"` is the primary surface. `"plain"` is a supporting group inside another card or a
     * disclosure: same semantics and legend, but no second frame competing with its parent.
     */
    variant?: "card" | "plain";
    /** Omit the visible legend when an enclosing section already supplies this heading. */
    showLegend?: boolean;
    children: ReactNode;
}) {
    const depth = useContext(PageSectionDepthContext);
    const headingOrder = Math.min(6, depth + 2);
    const heading = createElement(
        `h${headingOrder}`,
        {className: "studio-section-heading"},
        icon === undefined ? null : createElement("span", {className: "studio-section-icon", "aria-hidden": true}, icon),
        legend,
    );
    return (
        <Fieldset
            className={className === undefined ? "studio-section" : `studio-section ${className}`}
            data-depth={depth}
            data-variant={variant}
            id={id}
            legend={
                !showLegend ? undefined : action ? (
                    <Group justify="space-between" wrap="wrap" gap="xs">
                        {heading}
                        {action}
                    </Group>
                ) : (
                    heading
                )
            }
            hidden={hidden}
            mb="md"
        >
            <PageSectionDepthContext.Provider value={depth + 1}>{children}</PageSectionDepthContext.Provider>
        </Fieldset>
    );
}
