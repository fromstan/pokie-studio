import {Anchor, Text} from "@mantine/core";
import {useDisclosure} from "@mantine/hooks";
import {useId, useRef, type ReactNode} from "react";
import {useDisclosureToggleAnchor} from "../../hooks/useDisclosureToggleAnchor";
import {PageSection} from "./PageSection";

// The "show/hide the technical stuff" toggle -- an Anchor that flips a PageSection open/closed --
// duplicated ad hoc across every tab (each with its own noun: "advanced settings"/"advanced
// options"/"advanced spin options"/"raw blueprint JSON"). One shared component defaults to
// "advanced details", with `detail` carrying whatever specific parenthetical a given screen wants
// to keep (e.g. "seed, workers"). A parent can use `label` when the disclosure is not technical,
// such as the project location in the page header.
//
// Follows the WAI-ARIA "Disclosure (Show/Hide)" pattern: the toggle is a real <button> (via
// `component="button"`) carrying `aria-expanded` (so assistive tech announces open/closed state, not
// just the Show/Hide label swap) and `aria-controls` pointing at the revealed region's own id. The
// controlled region is always mounted -- toggled via the native `hidden` attribute, not conditional
// rendering -- so `aria-controls` never names an element absent from the DOM (a dangling IDREF):
// `hidden` removes it from both layout and the accessibility tree on its own, no extra `aria-hidden`
// needed, and the *same* element (never a fresh one) is what gets revealed on open.
//
// Opening or closing keeps the toggle where it was clicked, the toggle stays visible while a long
// panel scrolls, and the panel always ends with its own Hide control.
export function AdvancedDisclosure({
    detail,
    defaultOpened = false,
    children,
    label = "advanced details",
    className,
}: {
    detail?: string;
    defaultOpened?: boolean;
    children: ReactNode;
    label?: string;
    className?: string;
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
        <div className={className === undefined ? "studio-disclosure" : `studio-disclosure ${className}`}>
            <Text size="sm" mt="sm" className={`studio-disclosure-toggle${opened ? " studio-disclosure-toggle--open" : ""}`}>
                <Anchor
                    ref={toggleRef}
                    component="button"
                    type="button"
                    aria-expanded={opened}
                    aria-controls={contentId}
                    onClick={toggleAtTop}
                >
                    {opened ? "Hide" : "Show"} {label}{detail ? ` (${detail})` : ""}
                </Anchor>
            </Text>
            <PageSection id={contentId} legend="Advanced details" hidden={!opened} variant="plain">
                {children}
            </PageSection>
            {opened && (
                <Text size="sm" mt="sm" className="studio-disclosure-end">
                    <Anchor component="button" type="button" aria-label="Hide details at the end" onClick={toggleAtTop}>
                        Hide {label}
                    </Anchor>
                </Text>
            )}
        </div>
    );
}
