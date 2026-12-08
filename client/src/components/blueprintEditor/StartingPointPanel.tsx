import {Anchor, Text} from "@mantine/core";
import {IconArrowRight, IconCompass, IconSettings} from "@tabler/icons-react";
import {useState} from "react";
import {PageSection} from "../common/PageSection";
import {StartIllustration, type StartIllustrationVariant} from "./StartIllustration";

type StartOption = {
    title: string;
    selectLabel: string;
    summary: string;
    illustration: StartIllustrationVariant;
    onSelect: () => void;
    isStarter?: boolean;
};

/**
 * The first thing a new author sees before the full editor. The five starts are a menu of rows
 * grouped by intent, with a large specimen of the highlighted choice beside it. The rows carry all
 * the information and the single Select action; the specimen is decorative, so nothing depends on
 * hovering it before a choice can be made.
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
                {
                    title: "Start from scratch",
                    selectLabel: "Select start from scratch",
                    summary: "An empty 5×3 game. You choose the symbols, reels and rules.",
                    illustration: "blank",
                    onSelect: onStartBlank,
                },
                {
                    title: "Random game",
                    selectLabel: "Select random game",
                    summary: "A complete 5×3 game with a generated name and paytable.",
                    illustration: "generated",
                    onSelect: onGenerateTemplate,
                },
            ],
        },
        {
            id: "ready",
            label: "Ready-made slots",
            options: [
                {
                    title: "Classic Slot",
                    selectLabel: "Select Classic Slot",
                    summary: "5×3 with five paylines and 96.8% RTP.",
                    illustration: "starter",
                    onSelect: onStartLine,
                    isStarter: true,
                },
                {
                    title: "Ways Slot",
                    selectLabel: "Select Ways Slot",
                    summary: "5×3 with 243 ways. Wins form on adjacent reels.",
                    illustration: "ways243",
                    onSelect: onStartWays,
                },
                {
                    title: "Clusters Slot",
                    selectLabel: "Select Clusters Slot",
                    summary: "5×3 with cluster wins of five or more symbols.",
                    illustration: "clusters",
                    onSelect: onStartClusters,
                },
            ],
        },
    ];

    const [preview, setPreview] = useState<StartOption>(groups[0]!.options[0]!);

    return (
        <PageSection legend={legend} icon={<IconCompass size={18} stroke={1.7} />}>
            <div className="studio-start-workbench">
                <div className="studio-start-list">
                    {groups.map((group) => (
                        <section
                            key={group.id}
                            className={`studio-start-group studio-start-group--${group.id}`}
                            aria-labelledby={`studio-start-${group.id}`}
                        >
                            <Text component="h3" id={`studio-start-${group.id}`} className="studio-start-group-label">{group.label}</Text>
                            <div className="studio-start-options">
                                {group.options.map((option) => (
                                    <button
                                        key={option.title}
                                        type="button"
                                        className="studio-start-option"
                                        aria-label={option.selectLabel}
                                        data-pokie-starter-choice={option.isStarter === true ? "true" : undefined}
                                        onClick={option.onSelect}
                                        onPointerEnter={() => setPreview(option)}
                                        onFocus={() => setPreview(option)}
                                    >
                                        <span className="studio-start-option-art">
                                            <StartIllustration variant={option.illustration} />
                                        </span>
                                        <span className="studio-start-option-copy">
                                            <span className="studio-start-option-title">{option.title}</span>
                                            <span className="studio-start-option-summary">{option.summary}</span>
                                        </span>
                                        <span className="studio-start-option-action">
                                            Select
                                            <IconArrowRight className="studio-start-option-arrow" size={16} stroke={1.7} aria-hidden="true" />
                                        </span>
                                    </button>
                                ))}
                            </div>
                        </section>
                    ))}
                </div>

                <div className="studio-start-preview" aria-hidden="true">
                    <Text className="studio-start-preview-kicker">Start preview</Text>
                    <div className="studio-start-preview-art">
                        <StartIllustration variant={preview.illustration} />
                    </div>
                    <Text className="studio-start-preview-title">{preview.title}</Text>
                    <Text className="studio-start-preview-summary">{preview.summary}</Text>
                </div>
            </div>
            <Text size="xs" c="dimmed" mt="sm">
                <Anchor component="button" type="button" onClick={onDeveloperTools} style={{display: "inline-flex", alignItems: "center", gap: 4, minHeight: 44}}>
                    <IconSettings size={16} stroke={1.7} aria-hidden="true" /> Developer tools
                </Anchor>
            </Text>
        </PageSection>
    );
}
