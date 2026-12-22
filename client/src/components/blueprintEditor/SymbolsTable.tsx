import {Alert, Badge, Button, Checkbox, Group, Loader, Modal, Text, TextInput} from "@mantine/core";
import {IconPalette} from "@tabler/icons-react";
import {notifications} from "@mantine/notifications";
import {useEffect, useState} from "react";
import {importSymbolArtwork, importSymbolPackArtwork, listSymbolPacks, pickNativePath} from "../../api/apiClient";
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
import {pickBrowserFiles, uploadBrowserFiles} from "../../domain/browserFileUpload";
import type {StudioSymbolPackView} from "../../api/types";
import type {BlueprintMutate} from "../../hooks/useBlueprintEditor";
import {BufferedTextInput} from "../common/BufferedTextInput";
import {EmptyState} from "../common/EmptyState";
import {PickForMeButton} from "../common/PickForMeButton";
import {PageSection} from "../common/PageSection";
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
        return {reelCount, reels, summary: "No reels configured."};
    }
    const summarize = (source: string): ReelPlacement => ({
        reelCount,
        reels,
        summary: reels.size === 0
            ? `Not on authored reels (${source}).`
            : `${reels.size} of ${reelCount} ${reelCount === 1 ? "reel" : "reels"} (${source}).`,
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
            return {reelCount, reels, summary: `Shared weight ${formatPayout(weight)} on every reel.`};
        }
        return {reelCount, reels, summary: "No weight yet."};
    }
    return {reelCount, reels, summary: "Engine default reels."};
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
            draggable={false}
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
    const artwork = symbolArtworkFromBlueprint(blueprint);
    const artworkCount = symbols.filter((symbolId) => typeof artwork[symbolId] === "string").length;
    const [packModalOpened, setPackModalOpened] = useState(false);
    // Target symbol while browsing the built-in library for one specific symbol card.
    const [packPickerTarget, setPackPickerTarget] = useState<string>();
    const [packs, setPacks] = useState<StudioSymbolPackView[]>([]);
    const [packsLoading, setPacksLoading] = useState(false);
    const [packError, setPackError] = useState<string>();
    const [applyingPack, setApplyingPack] = useState<string>();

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
            title: "Symbols picked for you",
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
            // Start where your images actually live (the remembered artwork folder, then Documents/Home)
            // instead of Studio's own dist directory. Try the server's real OS dialog first; when the
            // server is headless/remote, use the browser's own native file dialog and upload the PNG.
            const startLocation = await resolveBrowseStartLocation({
                fetchImpl,
                currentValue: "",
                browseId: "symbol-artwork",
                kind: "file",
            });
            const picked = await pickNativePath(fetchImpl, {
                kind: "file",
                ...(startLocation === undefined ? {} : {startPath: startLocation}),
                fileFilters: [{name: "PNG image", extensions: ["png"]}],
            });
            if (picked.status === "selected") {
                await importArtwork(symbolId, picked.path);
                return;
            }
            if (picked.status === "cancelled") return;
            const files = await pickBrowserFiles("file", ["png"]);
            if (files === undefined) return;
            const uploaded = await uploadBrowserFiles(fetchImpl, "file", files);
            if (uploaded.status === "selected") {
                await importArtwork(symbolId, uploaded.path);
                return;
            }
            if (uploaded.status === "error") {
                setDiagnostic(`Couldn't upload symbol artwork: ${uploaded.message}`);
            }
        } catch (error) {
            setDiagnostic(error instanceof Error ? error.message : String(error));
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

    const loadPacks = (): void => {
        if (packs.length > 0 || packsLoading) return;
        setPacksLoading(true);
        setPackError(undefined);
        listSymbolPacks(fetchImpl)
            .then((next) => setPacks(next))
            .catch((error: unknown) => setPackError(error instanceof Error ? error.message : String(error)))
            .finally(() => setPacksLoading(false));
    };

    const openArtworkPacks = (): void => {
        setPackModalOpened(true);
        loadPacks();
    };

    // Opens the shared built-in library for one symbol card, so any asset can be attached to any
    // symbol id -- not only the ones whose id or alias already matches.
    const openPackPicker = (symbolId: string): void => {
        setPackPickerTarget(symbolId);
        setPackError(undefined);
        loadPacks();
    };

    const targetForPackSymbol = (pack: StudioSymbolPackView, packSymbolId: string): string | undefined => {
        const candidates = [packSymbolId, ...(pack.aliases[packSymbolId] ?? [])];
        return symbols.find((symbolId) => candidates.includes(symbolId));
    };

    const applyPackArtwork = async (pack: StudioSymbolPackView, packSymbolId: string, targetSymbol: string): Promise<boolean> => {
        setApplyingPack(`${pack.id}:${packSymbolId}`);
        setPackError(undefined);
        try {
            const imported = await importSymbolPackArtwork(fetchImpl, pack.id, packSymbolId);
            if (imported.status === "error") {
                setPackError(imported.error);
                return false;
            }
            mutate((draft) => {
                const current = typeof draft.symbolArtwork === "object" && draft.symbolArtwork !== null && !Array.isArray(draft.symbolArtwork)
                    ? draft.symbolArtwork as Record<string, unknown>
                    : {};
                draft.symbolArtwork = {...current, [targetSymbol]: imported.reference};
            });
            return true;
        } catch (error) {
            setPackError(error instanceof Error ? error.message : String(error));
            return false;
        } finally {
            setApplyingPack(undefined);
        }
    };

    const applyPackArtworkToPickerTarget = async (pack: StudioSymbolPackView, packSymbolId: string): Promise<void> => {
        const target = packPickerTarget;
        if (target === undefined) return;
        const applied = await applyPackArtwork(pack, packSymbolId, target);
        if (!applied) return;
        setPackPickerTarget(undefined);
        notifications.show({
            color: "teal",
            title: "Artwork attached",
            message: `${packSymbolId} from ${pack.name} is now the artwork for ${target}.`,
        });
    };

    const applyWholePack = async (pack: StudioSymbolPackView): Promise<void> => {
        const matches = pack.symbols.flatMap((item) => {
            const target = targetForPackSymbol(pack, item.symbolId);
            return target === undefined ? [] : [{symbolId: item.symbolId, target}];
        });
        if (matches.length === 0) {
            setPackError(`No symbols in this design match the ${pack.name} pack.`);
            return;
        }
        setApplyingPack(pack.id);
        setPackError(undefined);
        try {
            const imported = await Promise.all(matches.map(async (match) => ({
                target: match.target,
                result: await importSymbolPackArtwork(fetchImpl, pack.id, match.symbolId),
            })));
            const references = Object.fromEntries(imported.flatMap((entry) => entry.result.status === "ok" ? [[entry.target, entry.result.reference]] : []));
            if (Object.keys(references).length === 0) {
                setPackError("None of the selected built-in artwork could be imported.");
                return;
            }
            mutate((draft) => {
                const current = typeof draft.symbolArtwork === "object" && draft.symbolArtwork !== null && !Array.isArray(draft.symbolArtwork)
                    ? draft.symbolArtwork as Record<string, unknown>
                    : {};
                draft.symbolArtwork = {...current, ...references};
            });
            notifications.show({
                color: "teal",
                title: "Built-in artwork applied",
                message: `${Object.keys(references).length} symbol${Object.keys(references).length === 1 ? "" : "s"} from ${pack.name}.`,
            });
            setPackModalOpened(false);
        } catch (error) {
            setPackError(error instanceof Error ? error.message : String(error));
        } finally {
            setApplyingPack(undefined);
        }
    };

    return (
        <PageSection legend="Symbols">
            <div className="studio-symbols-toolbar" data-pokie-symbols-toolbar="true">
                <Group gap="xs" wrap="wrap" align="center">
                    <PickForMeButton
                        onClick={randomizeSymbols}
                        data-pokie-symbols-random="true"
                        title="Fill symbols, wild and scatter with a demo set."
                    />
                    <Text size="xs" c="dimmed">
                        Demo set: 4–6 royals, one wild and one scatter.
                    </Text>
                    <Button
                        variant="default"
                        size="compact-sm"
                        leftSection={<IconPalette size={15} stroke={1.7} aria-hidden="true" />}
                        onClick={openArtworkPacks}
                        data-pokie-symbol-artwork-packs="true"
                    >
                        Artwork pack
                    </Button>
                </Group>
                <div className="studio-symbols-counts">
                    <Badge variant="light">{symbols.length} symbols</Badge>
                    <Badge variant="light" color="grape">{wilds.length} wild</Badge>
                    <Badge variant="light" color="orange">{scatters.length} scatter</Badge>
                    <Badge variant="light" color="gray">{artworkCount} artwork</Badge>
                </div>
            </div>
            <Text size="xs" c="dimmed" mb="md">
                Wild substitutes in wins; scatter counts anywhere. A symbol cannot be both.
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
                                    <label className="studio-symbol-role-option" data-kind="wild" data-active={isWild ? "true" : "false"} title="Substitutes for regular symbols in wins.">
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
                                        </span>
                                    </label>
                                    <label className="studio-symbol-role-option" data-kind="scatter" data-active={isScatter ? "true" : "false"} title="Counts anywhere on screen; pays anywhere if it has payouts.">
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
                                            <Text size="xs" c="dimmed">No payouts.</Text>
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
                                            {hasArtwork ? "PNG attached." : "Optional PNG."}
                                        </Text>
                                    </div>
                                    <Group gap="xs" wrap="wrap">
                                        <Button
                                            size="xs"
                                            variant="light"
                                            leftSection={<IconPalette size={14} />}
                                            onClick={() => openPackPicker(symbolId)}
                                            data-pokie-symbol-pack-picker={symbolId}
                                        >
                                            From pack
                                        </Button>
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
                        {payingScatters.join(", ")} {payingScatters.length === 1 ? "is" : "are"} also in the paytable.
                        Scatter wins pay anywhere, which can raise RTP sharply — check Overview.
                    </Text>
                </Alert>
            )}

            <div className="studio-symbol-add-panel">
                <Text fw={600} size="sm">Add symbol</Text>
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

            <Modal
                opened={packModalOpened}
                onClose={() => setPackModalOpened(false)}
                title="Built-in symbol artwork"
                size="lg"
                centered
                styles={{body: {maxHeight: "70vh", overflowY: "auto"}}}
            >
                <Text size="sm" c="dimmed" mb="sm">
                    Apply a complete pack to matching symbol ids, or pick one image at a time.
                </Text>
                {packsLoading && <Loader size="sm" />}
                {packError !== undefined && <Alert color="red" variant="light" mb="sm">{packError}</Alert>}
                {packs.map((pack) => {
                    const matched = pack.symbols.filter((item) => targetForPackSymbol(pack, item.symbolId) !== undefined);
                    return (
                        <section key={pack.id} className="studio-symbol-pack">
                            <Group justify="space-between" align="center" wrap="wrap" gap="xs" mb="xs">
                                <div>
                                    <Text fw={700} size="sm">{pack.name}</Text>
                                    {pack.description !== undefined && <Text size="xs" c="dimmed">{pack.description}</Text>}
                                </div>
                                <Button
                                    size="compact-sm"
                                    onClick={() => void applyWholePack(pack)}
                                    loading={applyingPack === pack.id}
                                    disabled={matched.length === 0 || applyingPack !== undefined}
                                    data-pokie-symbol-pack-apply={pack.id}
                                >
                                    Apply {matched.length} matched
                                </Button>
                            </Group>
                            <div className="studio-symbol-pack-grid">
                                {pack.symbols.map((item) => {
                                    const target = targetForPackSymbol(pack, item.symbolId);
                                    const key = `${pack.id}:${item.symbolId}`;
                                    return (
                                        <button
                                            key={key}
                                            type="button"
                                            className="studio-symbol-pack-item"
                                            disabled={target === undefined || applyingPack !== undefined}
                                            onClick={() => target === undefined ? undefined : void applyPackArtwork(pack, item.symbolId, target)}
                                            title={target === undefined ? `No matching symbol for ${item.symbolId}` : `Apply to ${target}`}
                                            data-pokie-symbol-pack-item={key}
                                        >
                                            <img src={item.previewPath} alt={item.symbolId} />
                                            <strong>{item.symbolId}</strong>
                                            <span>{target ?? "no match"}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        </section>
                    );
                })}
            </Modal>

            <Modal
                opened={packPickerTarget !== undefined}
                onClose={() => setPackPickerTarget(undefined)}
                title={packPickerTarget === undefined ? "Choose artwork" : `Choose artwork for ${packPickerTarget}`}
                size="lg"
                centered
                styles={{body: {maxHeight: "70vh", overflowY: "auto"}}}
                data-pokie-symbol-pack-picker-modal="true"
            >
                <Text size="sm" c="dimmed" mb="sm">
                    Pick any built-in image for this symbol, or use Change / Select PNG to upload your own from disk.
                </Text>
                {packsLoading && <Loader size="sm" />}
                {packError !== undefined && <Alert color="red" variant="light" mb="sm">{packError}</Alert>}
                {packs.map((pack) => (
                    <section key={pack.id} className="studio-symbol-pack">
                        <Group justify="space-between" align="center" wrap="wrap" gap="xs" mb="xs">
                            <div>
                                <Text fw={700} size="sm">{pack.name}</Text>
                                {pack.description !== undefined && <Text size="xs" c="dimmed">{pack.description}</Text>}
                            </div>
                            <Text size="xs" c="dimmed">{pack.symbols.length} images</Text>
                        </Group>
                        <div className="studio-symbol-pack-grid">
                            {pack.symbols.map((item) => {
                                const key = `${pack.id}:${item.symbolId}`;
                                return (
                                    <button
                                        key={key}
                                        type="button"
                                        className="studio-symbol-pack-item"
                                        disabled={packPickerTarget === undefined || applyingPack !== undefined}
                                        onClick={() => void applyPackArtworkToPickerTarget(pack, item.symbolId)}
                                        title={`Use ${item.symbolId} for ${packPickerTarget ?? "this symbol"}`}
                                        data-pokie-symbol-pack-pick={key}
                                    >
                                        <img src={item.previewPath} alt={item.symbolId} />
                                        <strong>{item.symbolId}</strong>
                                    </button>
                                );
                            })}
                        </div>
                    </section>
                ))}
            </Modal>
        </PageSection>
    );
}
