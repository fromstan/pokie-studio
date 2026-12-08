import {Anchor, Text} from "@mantine/core";
import {IconArrowUpRight, IconCompass, IconSettings} from "@tabler/icons-react";
import {PageSection} from "../common/PageSection";
import {StartCardIllustration, type StartCardIllustrationVariant} from "./StartCardIllustration";

type StartOption = {
    title: string;
    selectLabel: string;
    illustration: StartCardIllustrationVariant;
    onSelect: () => void;
    isStarter?: boolean;
};

/**
 * The first thing a new author sees before the full editor. Five starts are arranged as a gallery:
 * two ways to begin fresh and three ready-made slot structures. The illustration itself is the
 * selection surface, so there is one action per choice instead of a card plus a repeated button.
 */
export function StartingPointPanel({
    legend = "Choose a starting point",
    onStartLine,
    onStartWays,
    onStartClusters,
    onStartBlank,
    onGenerateTemplate,
    onDeveloperTools,
}: {
    legend?: string;
    onStartLine: () => void;
    onStartWays: () => void;
    onStartClusters: () => void;
    onStartBlank: () => void;
    onGenerateTemplate: () => void;
    onDeveloperTools: () => void;
}) {
    const groups: Array<{id: string; label: string; options: StartOption[]}> = [
        {
            id: "fresh",
            label: "Start fresh",
            options: [
                {title: "Start from scratch", selectLabel: "Select start from scratch", illustration: "blank", onSelect: onStartBlank},
                {title: "Random game", selectLabel: "Select random game", illustration: "generated", onSelect: onGenerateTemplate},
            ],
        },
        {
            id: "ready",
            label: "Ready-made slots",
            options: [
                {title: "Classic Slot", selectLabel: "Select Classic Slot", illustration: "starter", onSelect: onStartLine, isStarter: true},
                {title: "Ways Slot", selectLabel: "Select Ways Slot", illustration: "ways243", onSelect: onStartWays},
                {title: "Clusters Slot", selectLabel: "Select Clusters Slot", illustration: "clusters", onSelect: onStartClusters},
            ],
        },
    ];

    return (
        <PageSection legend={legend} icon={<IconCompass size={18} stroke={1.7} />}>
            <div className="studio-start-groups">
                {groups.map((group) => (
                    <section
                        key={group.id}
                        className={`studio-start-group studio-start-group--${group.id}`}
                        aria-labelledby={`studio-start-${group.id}`}
                    >
                        <Text component="h3" id={`studio-start-${group.id}`} className="studio-start-group-label">{group.label}</Text>
                        <div className="studio-start-tiles">
                            {group.options.map((option) => (
                                <button
                                    key={option.title}
                                    type="button"
                                    className="studio-start-tile"
                                    aria-label={option.selectLabel}
                                    data-pokie-starter-choice={option.isStarter === true ? "true" : undefined}
                                    onClick={option.onSelect}
                                >
                                    <StartCardIllustration variant={option.illustration} />
                                    <span className="studio-start-tile-caption">
                                        <span className="studio-start-tile-title">{option.title}</span>
                                        <IconArrowUpRight className="studio-start-tile-arrow" size={18} stroke={1.7} aria-hidden="true" />
                                    </span>
                                </button>
                            ))}
                        </div>
                    </section>
                ))}
            </div>
            <Text size="xs" c="dimmed" mt="sm">
                <Anchor component="button" type="button" onClick={onDeveloperTools} style={{display: "inline-flex", alignItems: "center", gap: 4, minHeight: 44}}>
                    <IconSettings size={16} stroke={1.7} aria-hidden="true" /> Developer tools
                </Anchor>
            </Text>
        </PageSection>
    );
}
