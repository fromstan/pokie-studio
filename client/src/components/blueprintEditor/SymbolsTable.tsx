import {Alert, Badge, Button, Checkbox, Group, Text, TextInput} from "@mantine/core";
import {notifications} from "@mantine/notifications";
import {useEffect, useState} from "react";
import {importSymbolArtwork, pickNativePath} from "../../api/apiClient";
import {useStudioApi} from "../../context/StudioApiProvider";
import {asStringList} from "../../domain/asStringList";
import {
    addSymbol,
    duplicateSymbolAt,
    getSymbolDeletionBlockers,
    moveSymbolAt,
    payingScatterSymbols,
    removeSymbolAt,
    renameSymbol,
    toggleScatterSymbol,
    toggleWildSymbol,
} from "../../domain/blueprintFormOps";
import {randomSymbolConfiguration} from "../../domain/gameRandomizer";
import {setRememberedBrowseLocation} from "../../domain/rememberedBrowseLocation";
import {resolveBrowseStartLocation} from "../../domain/resolveBrowseStartLocation";
import type {BlueprintMutate} from "../../hooks/useBlueprintEditor";
import {BufferedTextInput} from "../common/BufferedTextInput";
import {EmptyState} from "../common/EmptyState";
import {PageSection} from "../common/PageSection";
import {PathBrowseModal} from "../common/PathBrowseModal";
import {RowActions} from "../common/RowActions";
import {symbolArtworkFromBlueprint} from "../common/SymbolPresentation";

function asRecord(value: unknown): Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function formatPayout(value: number): string {
    if (!Number.isFinite(value)) return "—";
    return value.toLocaleString("en-US", {maximumFractionDigits: 4});
}

function symbolPayouts(blueprint: Record<string, unknown>, symbolId: string): Array<{matchCount: number; payout: number}> {
    const paytable = asRecord(blueprint.paytable);
    const entries = asRecord(paytable[symbolId]);
    return Object.entries(entries)
        .map(([matchCount, payout]) => ({matchCount: Number(matchCount), payout}))
        .filter((entry): entry is {matchCount: number; payout: number} => Number.isFinite(entry.matchCount) && typeof entry.payout === "number")
        .sort((left, right) => left.matchCount - right.matchCount);
}

type ReelPlacement = {reelCount: number; reels: Set<number>; summary: string};

function asReelCount(blueprint: Record<string, unknown>): number {
    if (typeof blueprint.reels === "number" && Number.isInteger(blueprint.reels) && blueprint.reels > 0) return blueprint.reels;
    for (const field of ["reelStrips", "reelStripGeneration", "reelSequences"] as const) {
        const value = blueprint[field];
        if (Array.isArray(value) && value.length > 0) return value.length;
    }
    return 0;
}

function symbolReelPlacement(blueprint: Record<string, unknown>, symbolId: string): ReelPlacement {
    const reelCount = asReelCount(blueprint);
    const reels = new Set<number>();
    if (reelCount === 0) {
        return {reelCount, reels, summary: "No reels configured yet. Set the reels in Layout."};
    }
    const summarize = (source: string): ReelPlacement => ({
        reelCount,
        reels,
        summary: reels.size === 0
            ? `Not placed on any authored reel yet (${source}).`
            : `Appears on ${reels.size} of ${reelCount} ${reelCount === 1 ? "reel" : "reels"} (${source}).`,
    });

    if (Array.isArray(blueprint.reelStrips)) {
        blueprint.reelStrips.forEach((strip, index) => {
            if (Array.isArray(strip) && strip.includes(symbolId)) reels.add(index);
        });
        return summarize("manual strips");
    }
    if (Array.isArray(blueprint.reelStripGeneration)) {
        blueprint.reelStripGeneration.forEach((entry, index) => {
            const reel = asRecord(entry);
            if (reel.type === "literal") {
                if (asStringList(reel.strip).includes(symbolId)) reels.add(index);
                return;
            }
            const counts = asRecord(reel.symbolCounts);
            const weights = asRecord(reel.symbolWeights);
            const locked = asRecord(reel.lockedPositions);
            if (typeof counts[symbolId] === "number" && counts[symbolId] > 0) reels.add(index);
            else if (typeof weights[symbolId] === "number" && weights[symbolId] > 0) reels.add(index);
            else if (Object.values(locked).includes(symbolId)) reels.add(index);
            else if (JSON.stringify(reel.constraints ?? []).includes(`"${symbolId}"`)) reels.add(index);
        });
        return summarize("per-reel modeler");
    }
    if (Array.isArray(blueprint.reelSequences)) {
        blueprint.reelSequences.forEach((entry, index) => {
            const reel = asRecord(entry);
            if (reel.type === "exact") {
                if (asStringList(reel.symbols).includes(symbolId)) reels.add(index);
                return;
            }
            if (Array.isArray(reel.variants) && reel.variants.some((variant) => asStringList(asRecord(variant).symbols).includes(symbolId))) {
                reels.add(index);
            }
        });
        return summarize("whole sequences");
    }
    if (blueprint.symbolWeights !== undefined) {
        const weights = asRecord(blueprint.symbolWeights);
        const weight = weights[symbolId];
        if (typeof weight === "number" && weight > 0) {
            for (let index = 0; index < reelCount; index += 1) reels.add(index);
            return {reelCount, reels, summary: `Shared weight ${formatPayout(weight)} — the engine builds every reel from it.`};
        }
        return {reelCount, reels, summary: "Not in symbol weights yet."};
    }
    return {reelCount, reels, summary: "Default engine reels — no per-reel placement is authored."};
}

function SymbolArtworkTile({symbolId, artwork}: {symbolId: string; artwork: Record<string, string>}) {
    const reference = artwork[symbolId];
    const [failedReference, setFailedReference] = useState<string>();
    useEffect(() => {
        setFailedReference(undefined);
    }, [reference]);
    if (reference === undefined || reference === failedReference) {
        return <span className="studio-symbol-tile-fallback">{symbolId}</span>;
    }
    return (
        <img
            src={`/api/project/symbol-artwork?path=${encodeURIComponent(reference)}`}
            alt={symbolId}
            onError={() => setFailedReference(reference)}
        />
    );
}

export function SymbolsTable({blueprint, mutate}: {blueprint: Record<string, unknown>; mutate: BlueprintMutate}) {
    const fetchImpl = useStudioApi();
    const symbols = asStringList(blueprint.symbols);
    const wilds = asStringList(blueprint.wilds);
    const scatters = asStringList(blueprint.scatters);
    const payingScatters = payingScatterSymbols(blueprint);
    const [newSymbolId, setNewSymbolId] = useState("");
    const [diagnostic, setDiagnostic] = useState<string>();
    const [renameRevision, setRenameRevision] = useState(0);
    const [artworkBrowserSymbolId, setArtworkBrowserSymbolId] = useState<string>();
    const [artworkBrowserStartPath, setArtworkBrowserStartPath] = useState("");
    const artwork = symbolArtworkFromBlueprint(blueprint);
    const artworkCount = symbols.filter((symbolId) => typeof artwork[symbolId] === "string").length;

    const rememberArtworkDirectory = (sourcePath: string): void => {
        const directory = sourcePath.replace(/[\\/][^\\/]*$/, "");
        if (directory.length > 0 && directory !== sourcePath) {
            setRememberedBrowseLocation("symbol-artwork", directory);
        }
    };

    const randomizeSymbols = (): void => {
        const config = randomSymbolConfiguration({
            symbols,
            wilds: asStringList(blueprint.wilds),
            scatters: asStringList(blueprint.scatters),
        });
        const nextSet = new Set(config.symbols);
        mutate((draft) => {
            draft.symbols = config.symbols;
            draft.wilds = config.wilds;
            draft.scatters = config.scatters;
            if (typeof draft.paytable === "object" && draft.paytable !== null && !Array.isArray(draft.paytable)) {
                const paytable = {...(draft.paytable as Record<string, unknown>)};
                for (const symbolId of Object.keys(paytable)) {
                    if (!nextSet.has(symbolId) || config.wilds.includes(symbolId)) Reflect.deleteProperty(paytable, symbolId);
                }
                draft.paytable = paytable;
            }
        });
        setDiagnostic(undefined);
        const specialText = [
            ...config.wilds.map((symbol) => `wild ${symbol}`),
            ...config.scatters.map((symbol) => `scatter ${symbol}`),
        ].join(", ");
        notifications.show({
            color: "teal",
            title: "Symbols randomized",
            message: `Using ${config.symbols.join(", ")}${specialText.length > 0 ? ` · ${specialText}` : " · no wild or scatter"}.`,
        });
    };

    const addNewSymbol = (): void => {
        const id = newSymbolId.trim();
        let problem: string | undefined;
        mutate((b) => {
            problem = addSymbol(b, id);
        });
        setDiagnostic(problem);
        if (problem !== undefined) {
            notifications.show({
                color: "red",
                title: "Symbol not added",
                message: problem,
            });
            return;
        }
        setNewSymbolId("");
    };

    const importArtwork = async (symbolId: string, sourcePath: string): Promise<void> => {
        setDiagnostic(undefined);
        try {
            const imported = await importSymbolArtwork(fetchImpl, sourcePath);
            if (imported.status === "error") {
                setDiagnostic(imported.error);
                return;
            }
            rememberArtworkDirectory(sourcePath);
            mutate((draft) => {
                const current = typeof draft.symbolArtwork === "object" && draft.symbolArtwork !== null && !Array.isArray(draft.symbolArtwork)
                    ? draft.symbolArtwork as Record<string, unknown>
                    : {};
                draft.symbolArtwork = {...current, [symbolId]: imported.reference};
            });
        } catch (error) {
            setDiagnostic(error instanceof Error ? error.message : String(error));
        }
    };

    const selectArtwork = async (symbolId: string): Promise<void> => {
        setDiagnostic(undefined);
        try {
            // Start where your images actually live (the remembered artwork folder, then
            // Documents/Home) instead of Studio's own dist directory. This is a plain OS picker when
            // Studio can show one; the fallback browser below gets the same start location and its own
            // typed-path field.
            const startLocation = await resolveBrowseStartLocation({
                fetchImpl,
                currentValue: "",
                browseId: "symbol-artwork",
                kind: "file",
            });
            setArtworkBrowserStartPath(startLocation ?? "");
            const picked = await pickNativePath(fetchImpl, {
                kind: "file",
                ...(startLocation === undefined ? {} : {startPath: startLocation}),
                fileFilters: [{name: "PNG image", extensions: ["png"]}],
            });
            if (picked.status === "selected") {
                await importArtwork(symbolId, picked.path);
                return;
            }
            if (picked.status !== "cancelled") {
                // A remote/headless Studio server cannot show an OS picker. Its rendered filesystem
                // browser is the same truthful fallback PathInput uses, so artwork selection remains
                // actionable instead of stopping at an environment-specific picker message.
                setArtworkBrowserSymbolId(symbolId);
            }
        } catch (error) {
            setDiagnostic(error instanceof Error ? error.message : String(error));
            setArtworkBrowserStartPath("");
            setArtworkBrowserSymbolId(symbolId);
        }
    };

    const removeArtwork = (symbolId: string): void => {
        mutate((draft) => {
            const current = typeof draft.symbolArtwork === "object" && draft.symbolArtwork !== null && !Array.isArray(draft.symbolArtwork)
                ? {...draft.symbolArtwork as Record<string, unknown>}
                : {};
            Reflect.deleteProperty(current, symbolId);
            if (Object.keys(current).length === 0) Reflect.deleteProperty(draft, "symbolArtwork");
            else draft.symbolArtwork = current;
        });
    };

    return (
        <PageSection legend="Symbols">
            <div className="studio-symbols-toolbar" data-pokie-symbols-toolbar="true">
                <Group gap="xs" wrap="wrap" align="center">
                    <Button variant="default" onClick={randomizeSymbols} data-pokie-symbols-random="true">
                        Random
                    </Button>
                    <Text size="xs" c="dimmed">
                        Picks 4–6 royal symbols from A, K, Q, J, 10, 9, 8 with a random wild/scatter, both, or neither.
                    </Text>
                </Group>
                <div className="studio-symbols-counts">
                    <Badge variant="light">{symbols.length} symbols</Badge>
                    <Badge variant="light" color="grape">{wilds.length} wild</Badge>
                    <Badge variant="light" color="orange">{scatters.length} scatter</Badge>
                    <Badge variant="light" color="gray">{artworkCount} artwork</Badge>
                </div>
            </div>
            <Text size="sm" c="dimmed" mb="md">
                Each symbol has one id, optional Wild/Scatter roles, its paytable payout and an optional PNG used in the
                reel and game views. A symbol cannot be both wild and scatter.
            </Text>
            {diagnostic && <Text role="alert" size="sm" c="red" mb="sm" className="studio-symbols-diagnostic">{diagnostic}</Text>}

            {symbols.length === 0 ? (
                <div className="studio-symbols-empty" data-pokie-symbols-empty-row="true">
                    <EmptyState message="No symbols yet. Add the first symbol id below." />
                </div>
            ) : (
                <div className="studio-symbol-grid">
                    {symbols.map((symbolId, index) => {
                        const isWild = wilds.includes(symbolId);
                        const isScatter = scatters.includes(symbolId);
                        const payouts = symbolPayouts(blueprint, symbolId);
                        const placement = symbolReelPlacement(blueprint, symbolId);
                        const hasArtwork = typeof artwork[symbolId] === "string";
                        return (
                            <article
                                key={index}
                                className="studio-symbol-card"
                                data-role={isWild ? "wild" : isScatter ? "scatter" : "regular"}
                                data-symbol-id={symbolId}
                            >
                                <header className="studio-symbol-card-header">
                                    <div className="studio-symbol-tile">
                                        <SymbolArtworkTile symbolId={symbolId} artwork={artwork} />
                                    </div>
                                    <div className="studio-symbol-card-identity">
                                        <BufferedTextInput
                                            key={`${index}-${renameRevision}`}
                                            label={`Symbol ${index + 1} id`}
                                            value={symbolId}
                                            onCommit={(value) => {
                                                let problem: string | undefined;
                                                mutate((b) => {
                                                    problem = renameSymbol(b, symbolId, value);
                                                });
                                                setDiagnostic(problem);
                                                if (problem !== undefined) {
                                                    // Remount the buffered field so a rejected rename snaps back to the
                                                    // persisted id instead of leaving the invalid text looking applied.
                                                    setRenameRevision((revision) => revision + 1);
                                                    notifications.show({
                                                        color: "red",
                                                        title: "Symbol rename not applied",
                                                        message: problem,
                                                    });
                                                }
                                            }}
                                        />
                                        <div className="studio-symbol-role-badges">
                                            {isWild && <Badge size="xs" color="grape" variant="light">Wild</Badge>}
                                            {isScatter && <Badge size="xs" color="orange" variant="light">Scatter</Badge>}
                                            {!isWild && !isScatter && <Badge size="xs" color="gray" variant="light">Regular</Badge>}
                                            {isScatter && payouts.length > 0 && <Badge size="xs" color="orange" variant="outline">Pays anywhere</Badge>}
                                        </div>
                                    </div>
                                    <div className="studio-symbol-card-actions">
                                        <RowActions
                                            itemLabel={`symbol ${index + 1}`}
                                            onDuplicate={() => mutate((b) => duplicateSymbolAt(b, index))}
                                            onRemove={() => {
                                                const blockers = getSymbolDeletionBlockers(blueprint, symbolId);
                                                if (blockers.length > 0) {
                                                    setDiagnostic(`Cannot delete "${symbolId}" while it is referenced by ${blockers.join(", ")}. Rename it to update those references, or remove them first.`);
                                                    return;
                                                }
                                                setDiagnostic(undefined);
                                                mutate((b) => removeSymbolAt(b, index));
                                            }}
                                            onMoveUp={index > 0 ? () => mutate((b) => moveSymbolAt(b, index, index - 1)) : undefined}
                                            onMoveDown={index < symbols.length - 1 ? () => mutate((b) => moveSymbolAt(b, index, index + 1)) : undefined}
                                        />
                                    </div>
                                </header>

                                <div className="studio-symbol-roles">
                                    <label className="studio-symbol-role-option" data-kind="wild" data-active={isWild ? "true" : "false"}>
                                        <Checkbox
                                            size="md"
                                            aria-label={`Symbol ${index + 1} is wild`}
                                            checked={isWild}
                                            onChange={() => {
                                                setDiagnostic(undefined);
                                                mutate((b) => toggleWildSymbol(b, symbolId));
                                            }}
                                        />
                                        <span>
                                            <Text size="sm" fw={600}>Wild</Text>
                                            <Text size="xs" c="dimmed">Substitutes for regular symbols in wins.</Text>
                                        </span>
                                    </label>
                                    <label className="studio-symbol-role-option" data-kind="scatter" data-active={isScatter ? "true" : "false"}>
                                        <Checkbox
                                            size="md"
                                            aria-label={`Symbol ${index + 1} is scatter`}
                                            checked={isScatter}
                                            onChange={() => {
                                                setDiagnostic(undefined);
                                                mutate((b) => toggleScatterSymbol(b, symbolId));
                                            }}
                                        />
                                        <span>
                                            <Text size="sm" fw={600}>Scatter</Text>
                                            <Text size="xs" c="dimmed">Counts anywhere on screen; pays anywhere if it has payouts.</Text>
                                        </span>
                                    </label>
                                </div>

                                <div className="studio-symbol-facts">
                                    <div className="studio-symbol-fact-block">
                                        <Text size="xs" fw={600} c="dimmed" tt="uppercase" className="studio-symbol-block-label">Paytable</Text>
                                        {payouts.length > 0 ? (
                                            <div className="studio-symbol-pay-chips">
                                                {payouts.map((entry) => (
                                                    <span key={entry.matchCount} className="studio-symbol-pay-chip">
                                                        <span>{entry.matchCount}×</span>
                                                        <strong>{formatPayout(entry.payout)}</strong>
                                                    </span>
                                                ))}
                                            </div>
                                        ) : (
                                            <Text size="xs" c="dimmed">No payouts assigned yet.</Text>
                                        )}
                                        {isScatter && payouts.length > 0 && (
                                            <Text size="xs" c="orange.8" mt={4}>Scatter pays anywhere on the screen.</Text>
                                        )}
                                    </div>
                                    <div className="studio-symbol-fact-block">
                                        <Text size="xs" fw={600} c="dimmed" tt="uppercase" className="studio-symbol-block-label">On reels</Text>
                                        {placement.reelCount > 0 && (
                                            <div
                                                className="studio-symbol-reel-map"
                                                role="img"
                                                aria-label={`${symbolId} appears on ${placement.reels.size} of ${placement.reelCount} reels`}
                                            >
                                                {Array.from({length: placement.reelCount}, (_, reelIndex) => {
                                                    const present = placement.reels.has(reelIndex);
                                                    return (
                                                        <span
                                                            key={reelIndex}
                                                            className="studio-symbol-reel-pill"
                                                            data-present={present ? "true" : "false"}
                                                            title={`Reel ${reelIndex + 1}: ${present ? `contains ${symbolId}` : "absent"}`}
                                                        >
                                                            {reelIndex + 1}
                                                        </span>
                                                    );
                                                })}
                                            </div>
                                        )}
                                        <Text size="xs" c="dimmed" mt={placement.reelCount > 0 ? 4 : 0}>{placement.summary}</Text>
                                    </div>
                                </div>

                                <div className="studio-symbol-artwork-row">
                                    <div className="studio-symbol-artwork-info">
                                        <Text size="xs" fw={600} c="dimmed" tt="uppercase" className="studio-symbol-block-label">Artwork</Text>
                                        <Text size="xs" c="dimmed">
                                            {hasArtwork ? "PNG attached — shown in reels and game views." : "Optional PNG for reels and game views."}
                                        </Text>
                                    </div>
                                    <Group gap="xs" wrap="nowrap">
                                        {hasArtwork ? (
                                            <>
                                                <Button size="xs" variant="default" onClick={() => {
                                                    void selectArtwork(symbolId);
                                                }}>Change</Button>
                                                <Button size="xs" color="red" variant="subtle" onClick={() => removeArtwork(symbolId)}>Remove</Button>
                                            </>
                                        ) : (
                                            <Button size="xs" variant="default" onClick={() => {
                                                void selectArtwork(symbolId);
                                            }}>Select PNG</Button>
                                        )}
                                    </Group>
                                </div>
                            </article>
                        );
                    })}
                </div>
            )}

            {payingScatters.length > 0 && (
                <Alert color="yellow" variant="light" title="Scatter pays anywhere" mt="md">
                    <Text size="sm">
                        {payingScatters.join(", ")} {payingScatters.length === 1 ? "is" : "are"} also in the paytable. A scatter pays anywhere on the screen, so this can raise RTP sharply. Check Exact math before saving this design.
                    </Text>
                </Alert>
            )}

            <div className="studio-symbol-add-panel">
                <div>
                    <Text fw={600} size="sm">Add a symbol</Text>
                    <Text size="xs" c="dimmed">Add the id here, then assign roles, payouts and artwork on its card.</Text>
                </div>
                <Group align="flex-end" gap="xs" wrap="wrap">
                    <TextInput
                        label="New symbol id"
                        placeholder="e.g. S"
                        value={newSymbolId}
                        onChange={(event) => setNewSymbolId(event.currentTarget.value)}
                        onKeyDown={(event) => {
                            if (event.key === "Enter") {
                                event.preventDefault();
                                addNewSymbol();
                            }
                        }}
                    />
                    <Button variant="default" onClick={addNewSymbol}>
                        Add symbol
                    </Button>
                </Group>
            </div>

            <PathBrowseModal
                opened={artworkBrowserSymbolId !== undefined}
                onClose={() => setArtworkBrowserSymbolId(undefined)}
                onSelect={(path) => {
                    if (artworkBrowserSymbolId !== undefined) {
                        void importArtwork(artworkBrowserSymbolId, path);
                    }
                }}
                kind="file"
                initialPath={artworkBrowserStartPath}
                title="Select PNG artwork"
            />
        </PageSection>
    );
}
