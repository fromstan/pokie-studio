import {Fieldset, Group} from "@mantine/core";
import type {ReactNode} from "react";

// `action`, when given, renders alongside `legend` (e.g. a section's own Edit/Save/Cancel controls --
// see GameModelSections.tsx) instead of requiring every caller that needs one to hand-roll its own
// legend layout.
export function PageSection({
    id,
    legend,
    action,
    hidden,
    variant = "card",
    children,
}: {
    id?: string;
    legend: string;
    action?: ReactNode;
    hidden?: boolean;
    /**
     * `"card"` is the primary surface. `"plain"` is a supporting group inside another card or a
     * disclosure: same semantics and legend, but no second frame competing with its parent.
     */
    variant?: "card" | "plain";
    children: ReactNode;
}) {
    return (
        <Fieldset
            className="studio-section"
            data-variant={variant}
            id={id}
            legend={
                action ? (
                    <Group justify="space-between" wrap="wrap" gap="xs">
                        <span>{legend}</span>
                        {action}
                    </Group>
                ) : (
                    legend
                )
            }
            hidden={hidden}
            mb="md"
        >
            {children}
        </Fieldset>
    );
}
