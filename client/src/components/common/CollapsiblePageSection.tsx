import {Anchor, Text} from "@mantine/core";
import {useDisclosure} from "@mantine/hooks";
import {useRef, useId, type ReactNode} from "react";
import {useDisclosureToggleAnchor} from "../../hooks/useDisclosureToggleAnchor";
import {PageSection} from "./PageSection";

// A normal PageSection whose long body is collapsed by default. The legend and a one-line summary
// stay visible, so the page is shorter without hiding whether the section passed or failed. Mirrors
// AdvancedDisclosure's WAI-ARIA disclosure contract: a real button, aria-expanded, and an
// aria-controls region that is always mounted and toggled via `hidden`.
//
// The toggle is sticky while the panel is open, and the panel ends with its own Hide control. A long
// panel therefore never strands the author at the bottom of content with the only exit far above.
export function CollapsiblePageSection({
    legend,
    icon,
    summary,
    defaultOpened = false,
    detailsLabel = "details",
    variant = "card",
    children,
}: {
    legend: string;
    /** Decorative section icon, passed through to PageSection. */
    icon?: ReactNode;
    summary: string;
    defaultOpened?: boolean;
    /** Visible link noun, e.g. "field list"; the accessible name keeps the stable "Show <legend> details" form. */
    detailsLabel?: string;
    /** See PageSection's own variant contract. */
    variant?: "card" | "plain";
    children: ReactNode;
}) {
    const [opened, {toggle}] = useDisclosure(defaultOpened);
    const toggleRef = useRef<HTMLButtonElement>(null);
    const rememberTogglePosition = useDisclosureToggleAnchor(toggleRef);
    const contentId = useId();
    const toggleAtTop = (): void => {
        rememberTogglePosition();
        toggle();
    };
    return (
        <PageSection legend={legend} icon={icon} variant={variant}>
            <Text size="sm" c="dimmed">
                {summary}
            </Text>
            <div className="studio-disclosure">
                <Text size="sm" mt="xs" className={`studio-disclosure-toggle${opened ? " studio-disclosure-toggle--open" : ""}`}>
                    <Anchor
                        ref={toggleRef}
                        component="button"
                        type="button"
                        aria-expanded={opened}
                        aria-controls={contentId}
                        aria-label={`${opened ? "Hide" : "Show"} ${legend} details`}
                        onClick={toggleAtTop}
                    >
                        {opened ? "Hide" : "Show"} {detailsLabel}
                    </Anchor>
                </Text>
                <div id={contentId} hidden={!opened}>
                    {children}
                </div>
            </div>
            {opened && (
                <Text size="sm" mt="sm" className="studio-disclosure-end">
                    <Anchor component="button" type="button" onClick={toggleAtTop} aria-label={`Hide ${legend} details at the end`}>
                        Hide {legend}
                    </Anchor>
                </Text>
            )}
        </PageSection>
    );
}
