import {formatAnalysisNumber} from "../../domain/formatAnalysisNumber.js";
import {Alert, Anchor, Badge, Button, Group, Table, Text, TextInput, Title} from "@mantine/core";
import {useState} from "react";
import {buildReplayDownloadUrl, sampleOutcomeSource} from "../../api/apiClient";
import type {OutcomeSourceSampleView} from "../../api/types";
import {useStudioApi} from "../../context/StudioApiProvider";
import {errorMessage} from "../../domain/errorMessage";
import {describeRoundRecord} from "../../domain/interpret/Replay";
import {OUTCOME_SOURCE_SAMPLE_CAPABILITY, type ProjectHeaderView} from "../../domain/interpret/ProjectDashboard";
import {ErrorState} from "../common/ErrorState";
import {AdvancedDisclosure} from "../common/AdvancedDisclosure";
import {ExactPayoutDistribution} from "../common/ExactPayoutDistribution";
import {IssueList} from "../common/IssueList";
import {RoundRecordInspector} from "../common/RoundRecordInspector";

type OutcomeSourceHeader = Extract<ProjectHeaderView, {status: "outcome-source"}>;

// The Project Dashboard's own Overview tab body for a resolved "outcomeLibrary"/"stakeAdapter" project
// (see ProjectDashboard.ts's own "outcome-source" ProjectHeaderView variant) -- mounted by
// ProjectDashboardPage as that tab's content exactly the way OverviewTab is for a "loaded" project,
// through the same capability-gated nav (Play/Simulation/Replay/Build-Export/Certification each reach
// this project type too, whenever its own resolved capabilities actually grant them -- see
// OUTCOME_SOURCE_SAMPLE_CAPABLE_CAPABILITIES/BUILD_EXPORT_CAPABLE_CAPABILITIES/
// CERTIFICATION_CAPABLE_CAPABILITIES in ProjectDashboardPage.tsx), never a special-cased page swap that
// bypasses it. Shows the canonical reader's own descriptor/limitations and, per mode, its own
// precomputed exact analysis (never a re-derived/regenerated game-model calculation -- see
// CanonicalOutcomeSourceDescriptor's own doc comment). Only an "outcomeLibrary" project offers "Draw an
// outcome" -- see OUTCOME_SOURCE_SAMPLE_CAPABILITY's own doc comment for why a "stakeAdapter" export has
// no draw contract of its own; the route itself still enforces this (the structured diagnostic is
// rendered if the button is ever reached for a type that doesn't support it).
// "onRoundRecorded", when given, fires after every successful draw -- a sample draw passes through the
// same shared StudioRoundRecorder every other Studio tab's rounds do (see StudioServer's own outcome-
// source sample route), so a caller wired to it (ProjectDashboardPage, passing its own
// refreshRecentSpins) sees this draw in the Replay tab's "Session Spin" list without the user having to
// remember to click that list's own Refresh button. The dashboard also refreshes Replay Recent,
// which uses the durable recorded descriptor returned as replayId, rather than session history.
export function OutcomeSourceOverview({header, onRoundRecorded}: {header: OutcomeSourceHeader; onRoundRecorded?: () => void}) {
    const fetchImpl = useStudioApi();
    const [seed, setSeed] = useState("");
    const [result, setResult] = useState<OutcomeSourceSampleView | undefined>(undefined);
    const [error, setError] = useState<string | undefined>(undefined);
    const [drawing, setDrawing] = useState(false);

    const {report} = header;
    const errorIssues = report.issues.filter((issue) => issue.severity === "error");
    const hasErrors = errorIssues.length > 0;
    const canSample = header.capabilities.includes(OUTCOME_SOURCE_SAMPLE_CAPABILITY);

    const onDraw = (modeName: string) => {
        setDrawing(true);
        setError(undefined);
        sampleOutcomeSource(fetchImpl, modeName, seed.trim().length > 0 ? seed.trim() : undefined)
            .then((sampled) => {
                setResult(sampled);
                if (sampled.supported) {
                    onRoundRecorded?.();
                }
            })
            .catch((thrown: unknown) => setError(errorMessage(thrown)))
            .finally(() => setDrawing(false));
    };

    return (
        <div>
            <Title order={4}>Outcome Source</Title>
            <Text size="xs" c="dimmed" className="studio-technical-text" mt={2} style={{overflowWrap: "anywhere"}} data-pokie-outcome-source-location>
                {report.rootPath}
            </Text>
            <Group gap="xs" mt="xs">
                <Badge>{report.descriptor.kind === "native" ? "Native exact library" : "Stake Engine export"}</Badge>
                <Badge color={report.descriptor.streaming ? "teal" : "gray"}>{report.descriptor.streaming ? "streams outcomes" : "reads source fully"}</Badge>
                {report.modes.map((mode) => (
                    <Badge key={mode.modeName} variant="light" tt="none">
                        {mode.modeName}
                    </Badge>
                ))}
            </Group>

            {hasErrors && (
                <div style={{marginTop: "0.75rem"}}>
                    <ErrorState
                        message={`${errorIssues.length === 1 ? "1 issue" : `${errorIssues.length} issues`} found while reading this source. Fix or regenerate its outcome files, then reopen this project.`}
                    />
                    <div style={{marginTop: "0.5rem"}}>
                        <IssueList title="Outcome source issues" issues={report.issues} />
                    </div>
                </div>
            )}

            {!hasErrors && (
                <>
                    <div className="studio-outcome-mode-table">
                        <Table.ScrollContainer minWidth={680}>
                            <Table mt="sm" data-testid="outcome-source-mode-table">
                                <Table.Thead>
                                    <Table.Tr>
                                        <Table.Th>Mode</Table.Th>
                                        <Table.Th>RTP</Table.Th>
                                        <Table.Th>Hit frequency</Table.Th>
                                        <Table.Th>Volatility (std. deviation, bet units)</Table.Th>
                                        <Table.Th>Max win (× bet)</Table.Th>
                                        {canSample && <Table.Th>Actions</Table.Th>}
                                    </Table.Tr>
                                </Table.Thead>
                                <Table.Tbody>
                                    {report.modes.map((mode) => (
                                        <Table.Tr key={mode.modeName}>
                                            <Table.Td>{mode.modeName}</Table.Td>
                                            <Table.Td>{formatAnalysisNumber(mode.analysis.rtp * 100, 2)}%</Table.Td>
                                            <Table.Td>{formatAnalysisNumber(mode.analysis.hitFrequency * 100, 2)}%</Table.Td>
                                            <Table.Td>{formatAnalysisNumber(mode.analysis.standardDeviation, 2)}</Table.Td>
                                            <Table.Td>{mode.analysis.maxWin ?? mode.analysis.maxRatio}</Table.Td>
                                            {canSample && (
                                                <Table.Td>
                                                    <Button size="xs" loading={drawing} onClick={() => onDraw(mode.modeName)}>
                                                        {`Draw an outcome (${mode.modeName})`}
                                                    </Button>
                                                </Table.Td>
                                            )}
                                        </Table.Tr>
                                    ))}
                                </Table.Tbody>
                            </Table>
                        </Table.ScrollContainer>
                    </div>
                    {/* Same data as labelled cards at phone widths: six table columns cannot share
                        380px without reducing every label to one letter per line. */}
                    <div className="studio-outcome-mode-cards" data-testid="outcome-source-mode-cards">
                        {report.modes.map((mode) => (
                            <article className="studio-outcome-mode-card" key={mode.modeName}>
                                <Group justify="space-between" align="center" gap="xs">
                                    <Text fw={600}>{mode.modeName}</Text>
                                </Group>
                                <dl className="studio-outcome-mode-metrics">
                                    <div><dt>RTP</dt><dd>{formatAnalysisNumber(mode.analysis.rtp * 100, 2)}%</dd></div>
                                    <div><dt>Hit frequency</dt><dd>{formatAnalysisNumber(mode.analysis.hitFrequency * 100, 2)}%</dd></div>
                                    <div><dt>Volatility (σ)</dt><dd>{formatAnalysisNumber(mode.analysis.standardDeviation, 2)}</dd></div>
                                    <div><dt>Max win (× bet)</dt><dd>{mode.analysis.maxWin ?? mode.analysis.maxRatio}</dd></div>
                                </dl>
                                {canSample && (
                                    <Button size="xs" fullWidth loading={drawing} onClick={() => onDraw(mode.modeName)}>
                                        {`Draw an outcome (${mode.modeName})`}
                                    </Button>
                                )}
                            </article>
                        ))}
                    </div>
                </>
            )}

            {!hasErrors && report.modes.length > 0 && (
                <div className="studio-inline-status" data-pokie-outcome-snapshot-status="true">
                    <Badge color="blue" variant="light" tt="none">Fixed snapshot</Badge>
                    {report.descriptor.limitations.length > 0 && (
                        <Badge color="yellow" variant="light" tt="none">
                            {report.descriptor.limitations.length} reader limitation{report.descriptor.limitations.length === 1 ? "" : "s"}
                        </Badge>
                    )}
                    <Text size="sm" c="dimmed">Exact probabilities from this saved design; edits require regeneration.</Text>
                </div>
            )}
            <AdvancedDisclosure label="snapshot and reader limitations">
                <Text size="sm">
                    These are exact probabilities computed from one saved design — never a sampled estimate. Editing the source paytable, reels or
                    features later does not update this library; regenerate it before using these numbers for the changed design.
                </Text>
                {report.descriptor.limitations.length > 0 && (
                    <ul style={{margin: "0.5rem 0 0", paddingLeft: "1.2rem"}}>
                        {report.descriptor.limitations.map((limitation) => (
                            <li key={limitation}>{limitation}</li>
                        ))}
                    </ul>
                )}
            </AdvancedDisclosure>

            {canSample && !hasErrors && (
                <TextInput mt="sm" label="Seed (optional)" placeholder="deterministic seed" value={seed} onChange={(event) => setSeed(event.currentTarget.value)} style={{maxWidth: 320}} />
            )}

            {!hasErrors && report.modes.length > 0 && (
                <div style={{marginTop: "0.75rem"}}>
                    {report.modes.map((mode) => (
                        <ExactPayoutDistribution key={mode.modeName} buckets={mode.analysis.payoutDistribution} label={`payout distribution · ${mode.modeName}`} />
                    ))}
                </div>
            )}

            {error && (
                <div style={{marginTop: "0.75rem"}}>
                    <ErrorState message={error} />
                </div>
            )}

            {result && result.supported && (
                <Alert className="studio-success-alert" color="teal" mt="sm" title={`Drew outcome "${result.selection.outcome.id}"`}>
                    <Text size="sm" mb="sm">
                        {`library "${result.selection.libraryId}" · weight ${result.selection.outcome.weight} of ${result.selection.totalWeight}`}
                    </Text>
                    {/* The drawn outcome's own round -- rendered through the same RoundRecordInspector every
                        other "round we can inspect" surface (Replay, Session Spin) already uses, instead of a
                        page-local flat multiplier/total-win summary. A drawn outcome carries no content hash of
                        its own (see RoundRecordDisplayView's own doc comment) and no session state to show
                        before/after it. */}
                    <RoundRecordInspector artifact={describeRoundRecord(result.selection.outcome.record)} />
                    {result.replayId !== undefined && (
                        <div>
                            <Anchor href={buildReplayDownloadUrl(result.replayId)} download>Download draw replay JSON</Anchor>
                            <Text size="sm" mt="xs">
                                {result.replay
                                    ? "Saved in Replay Recent. Open Replay, choose Saved round, then pick this recorded round to reproduce & compare."
                                    : "Saved in Replay Recent for inspection and export. No seed was recorded, so exact reproduction is unavailable."}
                            </Text>
                        </div>
                    )}
                </Alert>
            )}

            {result && !result.supported && (
                <Alert color="orange" mt="sm" title="Not supported">
                    <Text size="sm">{result.diagnostic.message}</Text>
                </Alert>
            )}
        </div>
    );
}
