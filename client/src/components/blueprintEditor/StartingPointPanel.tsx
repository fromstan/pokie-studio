import {Anchor, Button, Group, Paper, SimpleGrid, Stack, Text} from "@mantine/core";
import {IconCompass, IconSettings} from "@tabler/icons-react";
import {PageSection} from "../common/PageSection";
import {StartCardIllustration, type StartCardIllustrationVariant} from "./StartCardIllustration";

/**
 * The first thing a new author sees before the full editor. Every start path is visible at once:
 * starter, blank, generated, PAR import, existing game, and the five standard structural shapes.
 * They all use the same card treatment; the standard shapes identify themselves as demos in copy.
 */
export function StartingPointPanel({
    legend = "Choose a starting point",
    onStartLine,
    onStartLines20,
    onStartWays,
    onStartClusters,
    onStartWays6x5,
    onStartClusters6x5,
    onImportPar,
    onOpenProject,
    onStartBlank,
    onGenerateTemplate,
    onDeveloperTools,
}: {
    legend?: string;
    onStartLine: () => void;
    onStartLines20: () => void;
    onStartWays: () => void;
    onStartClusters: () => void;
    onStartWays6x5: () => void;
    onStartClusters6x5: () => void;
    onImportPar: () => void;
    onOpenProject: () => void;
    onStartBlank: () => void;
    onGenerateTemplate: () => void;
    onDeveloperTools: () => void;
}) {
    const standardShapes: Array<{title: string; meta: string; label: string; illustration: StartCardIllustrationVariant; onSelect: () => void}> = [
        {title: "20 lines", meta: "5×3 · structural demo", label: "5×3 · 20 lines", illustration: "lines20", onSelect: onStartLines20},
        {title: "243 ways", meta: "5×3 · structural demo", label: "5×3 · 243 ways", illustration: "ways243", onSelect: onStartWays},
        {title: "6×5 ways", meta: "6 reels × 5 rows · structural demo", label: "6×5 · ways", illustration: "ways6x5", onSelect: onStartWays6x5},
        {title: "Clusters", meta: "5×3 · structural demo", label: "Clusters", illustration: "clusters", onSelect: onStartClusters},
        {title: "6×5 clusters", meta: "6×5 · structural demo", label: "6×5 · clusters", illustration: "clusters6x5", onSelect: onStartClusters6x5},
    ];

    const cardHeader = (variant: StartCardIllustrationVariant, title: string, meta: string) => (
        <Group gap="sm" align="flex-start" wrap="nowrap">
            <StartCardIllustration variant={variant} />
            <Stack gap={2} style={{minWidth: 0}}>
                <Text fw={700}>{title}</Text>
                <Text size="xs" c="dimmed">{meta}</Text>
            </Stack>
        </Group>
    );

    return (
        <PageSection legend={legend} icon={<IconCompass size={18} stroke={1.7} />}>
            <SimpleGrid cols={{base: 1, sm: 2, lg: 5}} spacing="sm">
                <Paper p="md" className="studio-starting-path studio-starting-path--fresh">
                    <Stack gap="xs" h="100%" justify="space-between">
                        <Stack gap={4}>
                            {cardHeader("blank", "Blank game", "5×3 · empty design")}
                            <Text size="xs" c="dimmed">
                                No symbols, paytable or reels.
                            </Text>
                        </Stack>
                        <Button variant="default" onClick={onStartBlank}>Start blank</Button>
                    </Stack>
                </Paper>

                <Paper p="md" className="studio-starting-path studio-starting-path--fresh">
                    <Stack gap="xs" h="100%" justify="space-between">
                        <Stack gap={4}>
                            {cardHeader("generated", "Generated template", "Random · structural draft")}
                            <Text size="xs" c="dimmed">
                                Random layout from a seed. RTP not tuned.
                            </Text>
                        </Stack>
                        <Button variant="default" onClick={onGenerateTemplate}>Generate template</Button>
                    </Stack>
                </Paper>

                <Paper p="md" className="studio-starting-path" data-pokie-starter-choice="true">
                    <Stack gap="xs" h="100%" justify="space-between">
                        <Stack gap={4}>
                            {cardHeader("starter", "5×3 starter", "3 lines · demo math")}
                            <Text size="xs" c="dimmed">
                                Demo math: about 96.8% RTP · 38× max win.
                            </Text>
                        </Stack>
                        <Button variant="default" onClick={onStartLine}>Use the starter</Button>
                    </Stack>
                </Paper>

                <Paper p="md" className="studio-starting-path">
                    <Stack gap="xs" h="100%" justify="space-between">
                        <Stack gap={4}>
                            {cardHeader("par", "PAR sheet", "Excel workbook")}
                            <Text size="xs" c="dimmed">
                                Paytable, reels and RTP from Excel.
                            </Text>
                        </Stack>
                        <Button variant="default" onClick={onImportPar}>Open PAR import</Button>
                    </Stack>
                </Paper>

                <Paper p="md" className="studio-starting-path">
                    <Stack gap="xs" h="100%" justify="space-between">
                        <Stack gap={4}>
                            {cardHeader("existing", "Existing game", "Saved project")}
                            <Text size="xs" c="dimmed">
                                Continue a saved design or game package.
                            </Text>
                        </Stack>
                        <Button variant="default" onClick={onOpenProject}>Open Projects</Button>
                    </Stack>
                </Paper>

                {standardShapes.map((shape) => (
                    <Paper key={shape.label} p="md" className="studio-starting-path">
                        <Stack gap="xs" h="100%" justify="space-between">
                            <Stack gap={4}>
                                {cardHeader(shape.illustration, shape.title, shape.meta)}
                            </Stack>
                            <Button variant="default" onClick={shape.onSelect}>{shape.label}</Button>
                        </Stack>
                    </Paper>
                ))}
            </SimpleGrid>
            <Text size="xs" c="dimmed" mt="sm">
                <Anchor component="button" type="button" onClick={onDeveloperTools} style={{display: "inline-flex", alignItems: "center", gap: 4, minHeight: 44}}>
                    <IconSettings size={16} stroke={1.7} aria-hidden="true" /> Developer tools
                </Anchor>
            </Text>
        </PageSection>
    );
}
