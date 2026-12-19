import {Badge, Text} from "@mantine/core";
import {
    IconDice,
    IconLock,
    IconProgress,
    IconRefresh,
    IconSettings,
    IconSparkles,
    IconStack2,
    IconTrophy,
    IconWand,
} from "@tabler/icons-react";
import type {ReactNode} from "react";
import type {GameModelMechanics, GameModelProjection} from "../../api/types";
import {ErrorState} from "../common/ErrorState";
import {SummaryCard, SummaryUnavailable, formatSummaryNumber, type SummaryEditProps} from "./SummaryShared";

function Chip({children}: {children: ReactNode}) {
    return <span className="studio-summary-data-chip">{children}</span>;
}

function MechanicTile({title, icon, children}: {title: string; icon: ReactNode; children: ReactNode}) {
    return (
        <div className="studio-summary-mechanic-card">
            <div className="studio-summary-mechanic-head">
                <span className="studio-summary-mechanic-icon" aria-hidden="true">{icon}</span>
                <Text fw={700} size="sm">{title}</Text>
            </div>
            <div className="studio-summary-mechanic-body">{children}</div>
        </div>
    );
}

/**
 * Mechanics panel as a small gallery: each feature is one compact tile with its own icon and only
 * the numbers that define it. No prose tables, no raw JSON dumps for rules or outcomes.
 */
export function SummaryMechanicsPanel({section, onEdit, editId}: {section: GameModelProjection["mechanics"]} & SummaryEditProps) {
    if (section.status === "invalid") {
        return (
            <SummaryCard title="Mechanics" icon={<IconSettings size={17} stroke={1.7} aria-hidden="true" />} span="half" onEdit={onEdit} editId={editId}>
                <ErrorState message="Fix these rules, then preview again." detail={section.reason} />
            </SummaryCard>
        );
    }
    if (section.status === "unavailable") {
        return (
            <SummaryCard title="Mechanics" icon={<IconSettings size={17} stroke={1.7} aria-hidden="true" />} span="half" onEdit={onEdit} editId={editId}>
                <SummaryUnavailable reason={section.reason} />
            </SummaryCard>
        );
    }
    const mechanics: GameModelMechanics = section.data;
    const {freeGames, lockAndSpin, jackpot, modifiers, cascade, respins, collection, weightedBonus} = mechanics;
    const count = [freeGames, lockAndSpin, jackpot, modifiers, cascade, respins, collection, weightedBonus].filter((entry) => entry !== undefined).length;
    return (
        <SummaryCard
            title="Mechanics"
            icon={<IconSettings size={17} stroke={1.7} aria-hidden="true" />}
            span="half"
            onEdit={onEdit}
            editId={editId}
            badges={<Badge variant="light" color={count === 0 ? "gray" : "copper"}>{count === 0 ? "Base game" : count}</Badge>}
        >
            {count === 0 ? (
                <div className="studio-summary-mechanics-empty">
                    <IconSparkles size={20} stroke={1.6} aria-hidden="true" />
                    <Text size="sm" c="dimmed">No extra features. Base game only.</Text>
                </div>
            ) : (
                <div className="studio-summary-mechanics-grid">
                    {freeGames && (
                        <MechanicTile title="Free games" icon={<IconSparkles size={16} stroke={1.7} />}>
                            <div className="studio-summary-chip-row">
                                <Chip>Scatter {freeGames.scatterSymbol || "—"}</Chip>
                                <Chip>{freeGames.maxFreeGames === undefined ? "No cap" : `Cap ${freeGames.maxFreeGames}`}</Chip>
                            </div>
                            {Object.keys(freeGames.awardsByCount).length > 0 && (
                                <div className="studio-summary-chip-row">
                                    {Object.entries(freeGames.awardsByCount)
                                        .sort(([left], [right]) => Number(left) - Number(right))
                                        .map(([awardCount, awarded]) => (
                                            <Chip key={awardCount}>{awardCount} → {awarded}</Chip>
                                        ))}
                                </div>
                            )}
                        </MechanicTile>
                    )}
                    {cascade && (
                        <MechanicTile title="Cascade" icon={<IconStack2 size={16} stroke={1.7} />}>
                            <div className="studio-summary-chip-row">
                                <Chip>Max {cascade.maxCascades}</Chip>
                            </div>
                        </MechanicTile>
                    )}
                    {respins && (
                        <MechanicTile title="Respins" icon={<IconRefresh size={16} stroke={1.7} />}>
                            <div className="studio-summary-chip-row">
                                <Chip>{respins.trigger.symbolId} × {respins.trigger.minimumCount}</Chip>
                                <Chip>Grant {respins.grant}</Chip>
                                <Chip>Max {respins.maxRespins}</Chip>
                                {respins.retrigger === "reset" && <Chip>Resets</Chip>}
                            </div>
                        </MechanicTile>
                    )}
                    {weightedBonus && (() => {
                        const totalWeight = weightedBonus.outcomes.reduce((sum, outcome) => sum + Math.max(0, outcome.weight), 0);
                        return (
                            <MechanicTile title="Bonus outcomes" icon={<IconDice size={16} stroke={1.7} />}>
                                <div className="studio-summary-chip-row">
                                    <Chip>{weightedBonus.trigger.symbolId} × {weightedBonus.trigger.minimumCount}</Chip>
                                    <Chip>Max {weightedBonus.feature.maxDuration}</Chip>
                                </div>
                                {weightedBonus.outcomes.length > 0 && (
                                    <>
                                        <div className="studio-summary-weight-bar" aria-hidden="true">
                                            {weightedBonus.outcomes.map((outcome, index) => (
                                                <span key={`${outcome.id}-${index}`} data-tone={index % 4} style={{flexGrow: Math.max(0, outcome.weight)}} />
                                            ))}
                                        </div>
                                        <div className="studio-summary-chip-row">
                                            {weightedBonus.outcomes.map((outcome) => (
                                                <Chip key={outcome.id}>
                                                    {outcome.id}: {formatSummaryNumber(outcome.payout)}{outcome.payoutUnits === "bet-multiple" ? "×" : ""}
                                                    {totalWeight > 0 ? ` · ${Math.round((Math.max(0, outcome.weight) / totalWeight) * 100)}%` : ""}
                                                </Chip>
                                            ))}
                                        </div>
                                    </>
                                )}
                            </MechanicTile>
                        );
                    })()}
                    {collection && (
                        <MechanicTile title="Collection" icon={<IconProgress size={16} stroke={1.7} />}>
                            <div className="studio-summary-collection-meter">
                                <div className="studio-summary-tier-bar" aria-hidden="true">
                                    <span style={{width: `${Math.min(100, Math.max(0, (collection.contribution / Math.max(1, collection.threshold)) * 100))}%`}} />
                                </div>
                                <span className="studio-summary-chip-row"><Chip>{collection.contribution} / {collection.threshold}</Chip></span>
                            </div>
                            <div className="studio-summary-chip-row">
                                <Chip>Payout {collection.payout}</Chip>
                                <Chip>Cap {collection.cap}</Chip>
                                <Chip>{collection.symbolId}</Chip>
                            </div>
                        </MechanicTile>
                    )}
                    {modifiers && (
                        <MechanicTile title="Wild modifiers" icon={<IconWand size={16} stroke={1.7} />}>
                            <div className="studio-summary-chip-row">
                                {modifiers.wilds.map((wild) => (
                                    <Chip key={wild.symbol}>
                                        {wild.symbol}{wild.factor === undefined ? "" : ` ×${wild.factor}`}
                                    </Chip>
                                ))}
                                {modifiers.rules.map((rule, index) => (
                                    <Chip key={`${rule.id}-${index}`}>
                                        {rule.type === "transform"
                                            ? `${rule.from} → ${rule.to}`
                                            : rule.type === "sticky"
                                                ? `${rule.symbol} · ${rule.lifetime}`
                                                : rule.type === "reel"
                                                    ? `${rule.symbol} · ${rule.reels.length} reels`
                                                    : rule.symbol}
                                    </Chip>
                                ))}
                                {modifiers.rules.length === 0 && modifiers.wilds.length > 0 && <Chip>No screen rules</Chip>}
                            </div>
                        </MechanicTile>
                    )}
                    {lockAndSpin && (
                        <MechanicTile title="Lock & Spin" icon={<IconLock size={16} stroke={1.7} />}>
                            <div className="studio-summary-chip-row">
                                <Chip>Min {lockAndSpin.minimumCount}</Chip>
                                <Chip>Respins {lockAndSpin.initialRespins}</Chip>
                                {lockAndSpin.payout.amountsAreBetMultiples && <Chip>Bet multiples</Chip>}
                                {Object.entries(lockAndSpin.symbolEffects).map(([symbol, effect]) => (
                                    <Chip key={symbol}>
                                        {symbol} {effect.kind === "multiplier" ? `×${effect.factor}` : effect.amount}
                                    </Chip>
                                ))}
                            </div>
                        </MechanicTile>
                    )}
                    {jackpot && (
                        <MechanicTile title="Jackpot" icon={<IconTrophy size={16} stroke={1.7} />}>
                            <div className="studio-summary-chip-row">
                                <Chip>
                                    {jackpot.pool.type === "fixed"
                                        ? `${formatSummaryNumber(jackpot.pool.amount)}×`
                                        : `Seed ${formatSummaryNumber(jackpot.pool.seedValue)}×`}
                                </Chip>
                                <Chip>Feed {formatSummaryNumber(jackpot.contribution.percentage)}%</Chip>
                                <Chip>{jackpot.trigger.symbolId} × {jackpot.trigger.minimumCount}</Chip>
                            </div>
                        </MechanicTile>
                    )}
                </div>
            )}
        </SummaryCard>
    );
}
