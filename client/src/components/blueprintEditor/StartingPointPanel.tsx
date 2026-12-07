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
    onStartWays,
    onStartClusters,
    onImportPar,
    onOpenProject,
    onStartBlank,
    onGenerateTemplate,
    onDeveloperTools,
}: {
    legend?: string;
    onStartLine: () => void;
    onStartWays: () => void;
    onStartClusters: () => void;
    onImportPar: () => void;
    onOpenProject: () => void;
    onStartBlank: () => void;
    onGenerateTemplate: () => void;
    onDeveloperTools: () => void;
}) {
    const standardShapes: Array<{title: string; meta: string; selectLabel: string; illustration: StartCardIllustrationVariant; onSelect: () => void}> = [
        {title: "243 ways", meta: "5×3 · adjacent ways", selectLabel: "Select 243 ways", illustration: "ways243", onSelect: onStartWays},
        {title: "Clusters", meta: "5×3 · connected groups", selectLabel: "Select clusters", illustration: "clusters", onSelect: onStartClusters},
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
                            {cardHeader("blank", "Blank game", "Default 5×3 · editable")}
                            <Text size="xs" c="dimmed">
                                A clean project.
                            </Text>
                        </Stack>
                        <Button variant="default" aria-label="Select blank game" onClick={onStartBlank}>Select</Button>
                    </Stack>
                </Paper>

                <Paper p="md" className="studio-starting-path studio-starting-path--fresh">
                    <Stack gap="xs" h="100%" justify="space-between">
                        <Stack gap={4}>
                            {cardHeader("generated", "Generated template", "Random seed · editable draft")}
                            <Text size="xs" c="dimmed">
                                Random layout, paytable and reels from a seed. Preview exact math for its RTP.
                            </Text>
                        </Stack>
                        <Button variant="default" aria-label="Select generated template" onClick={onGenerateTemplate}>Select</Button>
                    </Stack>
                </Paper>

                <Paper p="md" className="studio-starting-path" data-pokie-starter-choice="true">
                    <Stack gap="xs" h="100%" justify="space-between">
                        <Stack gap={4}>
                            {cardHeader("starter", "5×3 starter", "3 lines · 4 symbols")}
                            <Text size="xs" c="dimmed">
                                Starting values: about 96.8% RTP · 38× max win.
                            </Text>
                        </Stack>
                        <Button variant="default" aria-label="Select 5×3 starter" onClick={onStartLine}>Select</Button>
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
                        <Button variant="default" aria-label="Select PAR sheet" onClick={onImportPar}>Select</Button>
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
                        <Button variant="default" aria-label="Select existing game" onClick={onOpenProject}>Select</Button>
                    </Stack>
                </Paper>

                {standardShapes.map((shape) => (
                    <Paper key={shape.title} p="md" className="studio-starting-path">
                        <Stack gap="xs" h="100%" justify="space-between">
                            <Stack gap={4}>
                                {cardHeader(shape.illustration, shape.title, shape.meta)}
                            </Stack>
                            <Button variant="default" aria-label={shape.selectLabel} onClick={shape.onSelect}>Select</Button>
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
