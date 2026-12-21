import {Alert, Anchor, Badge, Button, Checkbox, Group, Loader, Modal, Select, Text, TextInput} from "@mantine/core";
import {useCallback, useEffect, useRef, useState, type ReactNode} from "react";
import {useNavigate} from "react-router-dom";
import {
    closeProject,
    duplicateProjectRegistryEntry,
    getContext,
    listProjectRegistry,
    loadBlueprint,
    openProject,
    previewProjectImport,
    ProjectOpenError,
    ProjectOpenInProgressError,
    registerProjectImport,
    relocateProjectRegistryEntry,
    removeMissingProjectRegistryEntries,
    removeProjectRegistryEntry,
    validateBlueprint,
    type FetchLike,
} from "../../api/apiClient";
import type {StudioProjectImportPreviewResult, StudioProjectRegistryView, StudioProjectType, ValidationIssue} from "../../api/types";
import {useStudioApi} from "../../context/StudioApiProvider";
import {useGuardedAction} from "../../context/DesignNavigationGuardContext";
import {migratePersistedProjectBlueprintDraft} from "../../domain/blueprintDraftStorage";
import {errorMessage} from "../../domain/errorMessage";
import {formatTimestamp} from "../../domain/formatTimestamp";
import {PROJECT_CONTEXT_CHANGED_EVENT} from "../../domain/projectContextEvents";
import {describeProjectActionError} from "../../domain/projectActionError";
import {migrateProfileTargetsStorage} from "../../domain/profileTargets";
import {describeWasmProjectPathError, describeWasmProjectRegistrationError} from "../../domain/wasmProjectActionError";
import {describeProjectType, describeProjectTypeWithArticle, PROJECT_TYPE_LABEL} from "../../domain/interpret/ProjectDashboard";
import {useConfirm} from "../../hooks/useConfirm";
import {useDesignFocusVisibility} from "../../hooks/useDesignFocusVisibility";
import {useDoubleSubmitGuard} from "../../hooks/useDoubleSubmitGuard";
import {useOpenProject} from "../../hooks/useOpenProject";
import {useProjectJobs} from "../../hooks/useProjectJobs";
import {useMathSnapshotActivity} from "../../hooks/useMathSnapshotActivity";
import {EmptyState} from "../common/EmptyState";
import {ErrorState} from "../common/ErrorState";
import {LoadingState} from "../common/LoadingState";
import {IconAlertTriangle, IconBinary, IconBrandTypescript, IconCheck, IconCopy, IconDatabase, IconFileCode2, IconFileImport, IconFileSpreadsheet, IconFolder, IconFolderOpen, IconPencil, IconPlugConnected, IconPlus, IconRefresh, IconSearch, IconTrash, IconChevronLeft, IconChevronRight} from "@tabler/icons-react";
import {PageSection} from "../common/PageSection";
import {PathInput} from "../common/PathInput";
import {QuickActions} from "../common/QuickActions";

type ListView =
    | {status: "loading"}
    // `detail` -- present only when the failure was a Home Open Project that carried the server's own raw
    // npm diagnostic (see apiClient's ProjectOpenError); absent for every other listView failure.
    | {status: "error"; message: string; detail?: string}
    | {status: "empty"}
    // Keep the registered rows available when Open fails. Blueprint materialization can fail
    // transiently (for example while its local dependency install is retried), and replacing this
    // state with a bare error used to remove the very Open action needed to retry it.
    | {status: "loaded"; entries: StudioProjectRegistryView[]; openError?: {message: string; detail?: string}};

type RecognizedPreview = Extract<StudioProjectImportPreviewResult, {status: "recognized"}>;

type ImportView =
    | {status: "idle"}
    | {status: "detecting"}
    | {status: "error"; message: string}
    | {status: "unrecognized"; path: string}
    | {status: "recognized"; result: RecognizedPreview}
    | {status: "registering"; result: RecognizedPreview}
    | {status: "registered"; name: string};

type ImportDesignCheck =
    | {status: "loading"}
    | {status: "ok"; warnings: ValidationIssue[]}
    | {status: "invalid"; errors: ValidationIssue[]; warnings: ValidationIssue[]}
    | {status: "error"; message: string};

// Detection only reads a small package manifest and its project shape, so an interactive request
// should never leave Import Project waiting indefinitely.  A bounded failure keeps the next action
// visible if the Studio server or an intermediary stops responding.
const PROJECT_IMPORT_DETECTION_TIMEOUT_MS = 15_000;

// The ProjectTypes Home's Open action (StudioHomeService.openProject/loadProjectDashboardContext) can
// load runnable packages and Blueprints, as well as canonical outcome-source projects and exchangeable
// PAR workbooks. A Blueprint is materialized into a runtime package; an outcome library, Stake Engine
// export, or PAR workbook loads its own capability-gated dashboard, including Build/Export. Canonical WASM
// opens its ordinary portable-runtime dashboard; legacy manifest-only components retain inspection. PAR workbooks additionally
// retain their dedicated Design Game action below.
const RUNTIME_OR_ARTIFACT_OPENABLE_TYPES: ReadonlySet<StudioProjectType> = new Set<StudioProjectType>([
    "tsPackage",
    "blueprint",
    "outcomeLibrary",
    "stakeAdapter",
    "parWorkbook",
]);

function isOpenable(entry: StudioProjectRegistryView): boolean {
    return entry.type === "wasm"
        ? entry.capabilities.includes("wasm.canonical") || (entry.wasmPresentation !== undefined && entry.capabilities.includes(entry.wasmPresentation.infoCapability))
        : RUNTIME_OR_ARTIFACT_OPENABLE_TYPES.has(entry.type);
}

function describeAvailability(entry: StudioProjectRegistryView): string {
    if (entry.status === "ok") return "Available";
    if (entry.status === "missing") return "Needs attention";
    return entry.unavailableReason ?? "Unavailable";
}

const PROJECTS_PER_PAGE = 10;

// The registry is a comparison table, not a forensic log. Use the same unambiguous local
// day.month.year, 24-hour format as the rest of Studio.
function formatRegistryTimestamp(value: string | number): string {
    return formatTimestamp(value);
}

type ProjectTypeFilter = "all" | StudioProjectType;
type ProjectStatusFilter = "all" | "ok" | "missing" | "unavailable";
type ProjectSort = "recent" | "name";

function previewProjectImportWithTimeout(fetchImpl: FetchLike, location: string): Promise<StudioProjectImportPreviewResult> {
    return new Promise((resolve, reject) => {
        const timeout = setTimeout(
            () => reject(new Error("Project detection timed out. Confirm Studio is still reachable, then try again.")),
            PROJECT_IMPORT_DETECTION_TIMEOUT_MS,
        );
        previewProjectImport(fetchImpl, location)
            .then(resolve, reject)
            .finally(() => clearTimeout(timeout));
    });
}

// Projects list -- every project Studio can reopen, most recently opened first.
const PROJECT_TYPE_ICON_PROPS = {size: 15, stroke: 1.7, "aria-hidden": true} as const;

function projectTypeIcon(type: StudioProjectType): ReactNode {
    switch (type) {
        case "blueprint":
            return <IconFileCode2 {...PROJECT_TYPE_ICON_PROPS} />;
        case "parWorkbook":
            return <IconFileSpreadsheet {...PROJECT_TYPE_ICON_PROPS} />;
        case "wasm":
            return <IconBinary {...PROJECT_TYPE_ICON_PROPS} />;
        case "tsPackage":
            return <IconBrandTypescript {...PROJECT_TYPE_ICON_PROPS} />;
        case "outcomeLibrary":
            return <IconDatabase {...PROJECT_TYPE_ICON_PROPS} />;
        case "stakeAdapter":
            return <IconPlugConnected {...PROJECT_TYPE_ICON_PROPS} />;
        default:
            return <IconFolder {...PROJECT_TYPE_ICON_PROPS} />;
    }
}

const PROJECT_TYPE_LEGEND: ReadonlyArray<{type: StudioProjectType; label: string}> = [
    {type: "blueprint", label: PROJECT_TYPE_LABEL.blueprint},
    {type: "parWorkbook", label: PROJECT_TYPE_LABEL.parWorkbook},
    {type: "wasm", label: "Playable WASM game"},
    {type: "tsPackage", label: PROJECT_TYPE_LABEL.tsPackage},
    {type: "outcomeLibrary", label: PROJECT_TYPE_LABEL.outcomeLibrary},
    {type: "stakeAdapter", label: PROJECT_TYPE_LABEL.stakeAdapter},
];

export function ProjectsPanel({
    registryVersion = 0,
    registeredProject,
    isVisible = true,
}: {
    registryVersion?: number;
    registeredProject?: StudioProjectRegistryView;
    isVisible?: boolean;
}) {
    const fetchImpl = useStudioApi();
    const navigate = useNavigate();
    const confirm = useConfirm();
    const controlsRegion = useRef<HTMLDivElement>(null);
    useDesignFocusVisibility(controlsRegion, isVisible);
    const openAndNavigate = useOpenProject();
    const guardedDesignNavigation = useGuardedAction();
    const [listView, setListView] = useState<ListView>({status: "loading"});
    const [refreshVersion, setRefreshVersion] = useState(0);
    const [location, setLocation] = useState("");
    const [importOpened, setImportOpened] = useState(false);
    const [importView, setImportView] = useState<ImportView>({status: "idle"});
    const [importDesignCheck, setImportDesignCheck] = useState<ImportDesignCheck>();
    const importDesignCheckRequest = useRef(0);
    const [registerName, setRegisterName] = useState("");
    const [removeError, setRemoveError] = useState<string | undefined>(undefined);
    const [duplicateError, setDuplicateError] = useState<string | undefined>(undefined);
    const [duplicateNotice, setDuplicateNotice] = useState<string | undefined>(undefined);
    const [duplicatingLocation, setDuplicatingLocation] = useState<string | undefined>(undefined);
    const [openingLocation, setOpeningLocation] = useState<string | undefined>(undefined);
    const [copiedLocation, setCopiedLocation] = useState<string | undefined>(undefined);
    const [relocatingEntry, setRelocatingEntry] = useState<StudioProjectRegistryView | undefined>(undefined);
    const [relocationLocation, setRelocationLocation] = useState("");
    // A rendered confirmation can immediately follow a browser input event. Keep the submitted path
    // alongside React's display state so that confirmation always uses that event's latest value, even
    // before React has committed the controlled input's re-render.
    const relocationLocationRef = useRef("");
    const [relocationError, setRelocationError] = useState<string | undefined>(undefined);
    const [search, setSearch] = useState("");
    const [sort, setSort] = useState<ProjectSort>("recent");
    const [typeFilter, setTypeFilter] = useState<ProjectTypeFilter>("all");
    // Available projects are the useful default. A machine that has accumulated missing registry
    // entries (old temp projects, moved folders) should not turn the first Projects visit into a
    // 15,000-row graveyard; those rows are still reachable through the Availability filter and a
    // dedicated "Review missing" notice below.
    const [statusFilter, setStatusFilter] = useState<ProjectStatusFilter>("ok");
    const [page, setPage] = useState(1);
    const [selectedLocations, setSelectedLocations] = useState<ReadonlySet<string>>(new Set());
    const [removingSelected, setRemovingSelected] = useState(false);
    const [activeProjectRoot, setActiveProjectRoot] = useState<string | undefined>(undefined);
    const [removingAllMissing, setRemovingAllMissing] = useState(false);
    const [bulkRemovalError, setBulkRemovalError] = useState<string | undefined>(undefined);
    const detectGuard = useDoubleSubmitGuard();
    const registerGuard = useDoubleSubmitGuard();
    const openGuard = useDoubleSubmitGuard();
    const relocateGuard = useDoubleSubmitGuard();

    // Both mutating actions below (register/remove) already receive the server's own resulting entry
    // (or, for remove, already know which location was removed) straight from their own response, so they
    // update `listView` from that directly instead of re-fetching the whole list -- one round trip, not
    // two, and the row a user just acted on updates immediately rather than waiting on a second request.
    const upsertEntry = useCallback((entry: StudioProjectRegistryView): void => {
        setListView((previous) => {
            const withoutExisting = (previous.status === "loaded" ? previous.entries : []).filter(
                (existing) => existing.location !== entry.location,
            );
            return {status: "loaded", entries: [entry, ...withoutExisting]};
        });
    }, []);

    const removeEntry = (location: string): void => {
        setListView((previous) => {
            if (previous.status !== "loaded") {
                return previous;
            }
            const remaining = previous.entries.filter((entry) => entry.location !== location);
            return remaining.length === 0 ? {status: "empty"} : {status: "loaded", entries: remaining};
        });
    };

    // Home keeps this panel mounted while Design Game is visible, so a route change does not by itself
    // remount it. Refresh whenever Projects becomes visible: an entry may have been moved outside Studio
    // while the user was designing. `cancelled` also guards against a request settling after the panel
    // becomes hidden or unmounts.
    useEffect(() => {
        let cancelled = false;
        if (!isVisible) {
            return () => {
                cancelled = true;
            };
        }
        setRemoveError(undefined);
        setBulkRemovalError(undefined);
        // Preserve a just-saved project's optimistic row while this reconciliation request is in
        // flight. Otherwise opening Projects immediately after Save would briefly erase that row.
        setListView((previous) => previous.status === "loaded" ? previous : {status: "loading"});
        listProjectRegistry(fetchImpl)
            .then((entries) => {
                if (!cancelled) {
                    setListView(entries.length === 0 ? {status: "empty"} : {status: "loaded", entries});
                }
            })
            .catch((error: unknown) => {
                if (!cancelled) {
                    setListView({status: "error", message: describeProjectActionError("Your projects list", errorMessage(error))});
                }
            });
        return () => {
            cancelled = true;
        };
    }, [fetchImpl, isVisible, refreshVersion, registryVersion]);

    // The server keeps the opened project alive while Home is visible. Observe that project's own
    // running jobs so its registry card can show a quiet activity spinner, without a separate panel.
    useEffect(() => {
        if (!isVisible) return;
        let cancelled = false;
        const load = (): void => {
            getContext(fetchImpl)
                .then((context) => {
                    if (!cancelled) setActiveProjectRoot(context.mode === "project" ? context.projectRoot : undefined);
                })
                .catch(() => {
                    if (!cancelled) setActiveProjectRoot(undefined);
                });
        };
        load();
        window.addEventListener(PROJECT_CONTEXT_CHANGED_EVENT, load);
        return () => {
            cancelled = true;
            window.removeEventListener(PROJECT_CONTEXT_CHANGED_EVENT, load);
        };
    }, [fetchImpl, isVisible, refreshVersion, registryVersion]);
    const activeProjectJobs = useProjectJobs(fetchImpl, activeProjectRoot, refreshVersion);
    const mathSnapshotBusy = useMathSnapshotActivity(fetchImpl, activeProjectRoot, isVisible);
    const busyProjectRoot = activeProjectRoot !== undefined && (mathSnapshotBusy || activeProjectJobs.jobs.some((job) =>
        job.status === "queued" || job.status === "running" || job.status === "cancelling"))
        ? activeProjectRoot
        : undefined;

    // save-managed already has the canonical row the registry wrote. Render it immediately rather
    // than waiting for the invalidating list request above; that request remains the eventual
    // reconciliation source and the direct upsert uses the same deduplication path as Import/Relocate.
    useEffect(() => {
        if (registeredProject !== undefined) {
            upsertEntry(registeredProject);
        }
    }, [registeredProject, upsertEntry]);

    const openImport = (): void => {
        setImportView({status: "idle"});
        setLocation("");
        setRegisterName("");
        setImportDesignCheck(undefined);
        setImportOpened(true);
    };

    useEffect(() => {
        if (importView.status === "registered") setImportOpened(false);
    }, [importView.status]);

    const handleCopyLocation = (entry: StudioProjectRegistryView): void => {
        navigator.clipboard.writeText(entry.location)
            .then(() => {
                setCopiedLocation(entry.location);
                window.setTimeout(() => setCopiedLocation((current) => current === entry.location ? undefined : current), 1600);
            })
            .catch(() => setCopiedLocation(undefined));
    };

    const handleOpen = (entry: StudioProjectRegistryView): void => {
        if (!openGuard.begin()) {
            return;
        }
        setListView((previous) => previous.status === "loaded" ? {...previous, openError: undefined} : previous);
        setOpeningLocation(entry.location);
        const subject = entry.type === "blueprint" ? "The game design" : "The game";
        openAndNavigate(entry.location)
            .catch((error: unknown) =>
                setListView((previous) => {
                    const openError = {
                        message: error instanceof ProjectOpenInProgressError
                            ? `This project is already opening (job ${error.jobId}). Wait for that opening to finish, then choose Open again; the active job remains visible on Home.`
                            : describeWasmProjectPathError(subject, errorMessage(error)),
                        detail: error instanceof ProjectOpenError ? error.detail : undefined,
                    };
                    return previous.status === "loaded" ? {...previous, openError} : {status: "error", ...openError};
                }),
            )
            .finally(() => {
                openGuard.end();
                setOpeningLocation(undefined);
            });
    };

    const handleDuplicate = (entry: StudioProjectRegistryView): void => {
        if (duplicatingLocation !== undefined) return;
        setDuplicateError(undefined);
        setDuplicateNotice(undefined);
        setDuplicatingLocation(entry.location);
        duplicateProjectRegistryEntry(fetchImpl, entry.location)
            .then((result) => {
                upsertEntry(result.entry);
                setDuplicateNotice(
                    `Created "${result.name}" as a new game design with a fresh Game id. The original is unchanged.`,
                );
            })
            .catch((error: unknown) => {
                setDuplicateError(describeProjectActionError("Duplicating this game", errorMessage(error)));
            })
            .finally(() => setDuplicatingLocation(undefined));
    };

    const handleRemove = (entry: StudioProjectRegistryView): void => {
        setRemoveError(undefined);
        confirm(`Remove "${entry.name}" from Projects? This only forgets it here -- nothing on disk is deleted.`, () => {
            removeProjectRegistryEntry(fetchImpl, entry.location)
                .then(() => {
                    setRemoveError(undefined);
                    removeEntry(entry.location);
                    window.dispatchEvent(new Event(PROJECT_CONTEXT_CHANGED_EVENT));
                })
                .catch((error: unknown) => {
                    // A failed removal must not replace the whole loaded registry with an error screen.
                    // Keep every row visible so the author can retry just this action.
                    setRemoveError(describeProjectActionError("Removing this game", errorMessage(error)));
                });
        }, undefined, {operation: "project-remove", title: "Remove from Projects?", confirmColor: "red"});
    };

    const setFilters = (nextSearch: string, nextType: ProjectTypeFilter, nextStatus: ProjectStatusFilter): void => {
        setSearch(nextSearch);
        setTypeFilter(nextType);
        setStatusFilter(nextStatus);
        setPage(1);
    };

    const handleBulkRemoveSelected = (): void => {
        const locations = [...selectedLocations];
        if (locations.length === 0 || removingSelected) {
            return;
        }
        confirm(
            `Remove ${locations.length} selected project${locations.length === 1 ? "" : "s"} from Projects? This only forgets them here -- nothing on disk is deleted.`,
            () => {
                setRemovingSelected(true);
                setBulkRemovalError(undefined);
                Promise.allSettled(locations.map((entryLocation) => removeProjectRegistryEntry(fetchImpl, entryLocation)))
                    .then((results) => {
                        const removedLocations = new Set(
                            results.flatMap((result, index) => result.status === "fulfilled" ? [locations[index]] : []),
                        );
                        if (removedLocations.size > 0) {
                            setListView((previous) => {
                                if (previous.status !== "loaded") {
                                    return previous;
                                }
                                const entries = previous.entries.filter((entry) => !removedLocations.has(entry.location));
                                return entries.length === 0 ? {status: "empty"} : {...previous, entries};
                            });
                            setSelectedLocations((previous) => new Set([...previous].filter((location) => !removedLocations.has(location))));
                            window.dispatchEvent(new Event(PROJECT_CONTEXT_CHANGED_EVENT));
                        }
                        if (removedLocations.size !== locations.length) {
                            setBulkRemovalError("Some selected projects could not be removed. The remaining selections are still available to retry.");
                        }
                    })
                    .finally(() => setRemovingSelected(false));
            },
            undefined,
            {operation: "project-remove-selected", title: "Remove selected projects?", confirmColor: "red"},
        );
    };

    const handleRemoveAllMissing = (): void => {
        const missingLocations = missingEntries.map((entry) => entry.location);
        if (missingLocations.length === 0 || removingAllMissing) {
            return;
        }
        confirm(
            `Remove all ${missingLocations.length} missing project${missingLocations.length === 1 ? "" : "s"} from Projects? This only forgets them here -- nothing on disk is deleted.`,
            () => {
                setRemovingAllMissing(true);
                setBulkRemovalError(undefined);
                removeMissingProjectRegistryEntries(fetchImpl)
                    .then(() => {
                        const removedLocations = new Set(missingLocations);
                        setListView((previous) => {
                            if (previous.status !== "loaded") {
                                return previous;
                            }
                            const entries = previous.entries.filter((entry) => !removedLocations.has(entry.location));
                            return entries.length === 0 ? {status: "empty"} : {...previous, entries};
                        });
                        setSelectedLocations((previous) => new Set([...previous].filter((location) => !removedLocations.has(location))));
                        window.dispatchEvent(new Event(PROJECT_CONTEXT_CHANGED_EVENT));
                    })
                    .catch((error: unknown) => setBulkRemovalError(describeProjectActionError("Removing missing projects", errorMessage(error))))
                    .finally(() => setRemovingAllMissing(false));
            },
            undefined,
            {operation: "project-remove-missing", title: "Remove missing projects?", confirmColor: "red"},
        );
    };

    const handleLocationChange = (value: string): void => {
        setLocation(value);
        importDesignCheckRequest.current++;
        setImportDesignCheck(undefined);
        if (importView.status !== "idle") {
            setImportView({status: "idle"});
        }
    };

    const handleRelocate = (): void => {
        const newLocation = relocationLocationRef.current.trim();
        if (relocatingEntry === undefined || newLocation.length === 0 || !relocateGuard.begin()) {
            return;
        }
        setRelocationError(undefined);
        relocateProjectRegistryEntry(fetchImpl, relocatingEntry.location, newLocation)
            .then((result) => {
                relocateGuard.end();
                if (result.status !== "ok") {
                    setRelocationError(`"${result.path}" isn't a recognized game location. Choose another location or retry.`);
                    return;
                }
                migrateProfileTargetsStorage(relocatingEntry.location, result.entry.location, window.localStorage);
                migratePersistedProjectBlueprintDraft(relocatingEntry.location, result.entry.location, window.sessionStorage);
                removeEntry(relocatingEntry.location);
                upsertEntry(result.entry);
                setRelocatingEntry(undefined);
                setRelocationLocation("");
                relocationLocationRef.current = "";
                // Relocating the currently open Project also moves the server-owned current root.
                window.dispatchEvent(new Event(PROJECT_CONTEXT_CHANGED_EVENT));
            })
            .catch((error: unknown) => {
                relocateGuard.end();
                setRelocationError(describeWasmProjectPathError("The new game location", errorMessage(error)));
            });
    };

    const handleDetect = (): void => {
        const trimmed = location.trim();
        if (trimmed.length === 0 || !detectGuard.begin()) {
            return;
        }
        setImportView({status: "detecting"});
        importDesignCheckRequest.current++;
        const designCheckRequest = importDesignCheckRequest.current;
        setImportDesignCheck(undefined);
        previewProjectImportWithTimeout(fetchImpl, trimmed)
            .then((result) => {
                detectGuard.end();
                if (result.status === "recognized") {
                    setRegisterName(result.suggestedName);
                    setImportView({status: "recognized", result});
                    if (result.type === "blueprint") {
                        setImportDesignCheck({status: "loading"});
                        loadBlueprint(fetchImpl, result.location)
                            .then((loaded) => {
                                if (designCheckRequest !== importDesignCheckRequest.current) return;
                                if (loaded.status !== "ok") {
                                    setImportDesignCheck({status: "error", message: loaded.error});
                                    return;
                                }
                                return validateBlueprint(fetchImpl, loaded.blueprint).then((validation) => {
                                    if (designCheckRequest !== importDesignCheckRequest.current) return;
                                    if (validation.status === "invalid") {
                                        setImportDesignCheck({status: "invalid", errors: validation.errors, warnings: validation.warnings});
                                    } else if (validation.status === "ok") {
                                        setImportDesignCheck({status: "ok", warnings: validation.warnings});
                                    } else {
                                        setImportDesignCheck({status: "error", message: "The design check was inconclusive."});
                                    }
                                });
                            })
                            .catch((error: unknown) => {
                                if (designCheckRequest === importDesignCheckRequest.current) {
                                    setImportDesignCheck({status: "error", message: errorMessage(error)});
                                }
                            });
                    }
                } else {
                    setImportView({status: "unrecognized", path: result.path});
                }
            })
            .catch((error: unknown) => {
                detectGuard.end();
                setImportView({status: "error", message: describeWasmProjectPathError("That game location", errorMessage(error))});
            });
    };

    // A detected PAR sheet can be registered like every other supported project, making its public
    // Open action and self-republish Build/Export dashboard reachable. It also retains the separate
    // Design Game route for the guided Import -> Diagnose & map -> Preview -> Apply flow.
    const renderEntryName = (entry: StudioProjectRegistryView): ReactNode => {
        if (entry.status === "missing") {
            return <Text c="dimmed" fw={600} title={entry.name}>{entry.name}</Text>;
        }
        if (entry.status === "ok" && isOpenable(entry)) {
            return (
                <Anchor component="button" type="button" fw={600} title={entry.name} onClick={() => handleOpen(entry)}>
                    {entry.name}
                </Anchor>
            );
        }
        return <Text fw={600} title={entry.name}>{entry.name}</Text>;
    };

    const handleGoToDesignGame = (path: string): void => {
        navigate("/home/design", {state: {initialParSheetPath: path, returnTo: "/home/projects", returnLabel: "Back to Projects"}});
    };

    const handleRegister = (): void => {
        if (importView.status !== "recognized" || !registerGuard.begin()) {
            return;
        }
        const {result} = importView;
        if (result.existing !== undefined) {
            registerGuard.end();
            return;
        }
        const trimmedName = registerName.trim();
        setImportView({status: "registering", result});
        // A package directory can be recognized from package.json while its declared entry file is
        // still missing (the common "not built yet" state). Opening it before registration gives the
        // author the real load diagnostic instead of adding a project that cannot be opened.
        const preflight = result.type === "tsPackage"
            ? getContext(fetchImpl).then((context) => context.mode === "project"
                ? undefined
                : openProject(fetchImpl, result.location)
                    .then(() => closeProject(fetchImpl, true).then(() => undefined).catch(() => undefined)))
            : Promise.resolve();
        preflight
            .then(() => registerProjectImport(fetchImpl, result.location, trimmedName.length > 0 ? trimmedName : result.suggestedName))
            .then((registration) => {
                registerGuard.end();
                if (registration.status === "ok") {
                    setImportView({status: "registered", name: registration.entry.name});
                    setLocation("");
                    upsertEntry(registration.entry);
                } else {
                    setImportView({status: "unrecognized", path: registration.path});
                }
            })
            .catch((error: unknown) => {
                registerGuard.end();
                setImportView({
                    status: "error",
                    message: result.type === "tsPackage"
                        ? "Studio found this package folder, but it could not load as a playable game. If its entry file is missing, run \"npm install && npm run build\" in the package folder, then try again."
                        : describeWasmProjectRegistrationError(errorMessage(error)),
                });
            });
    };

    const entries = listView.status === "loaded" ? listView.entries : [];
    const searchNeedle = search.trim().toLocaleLowerCase();
    const orderedEntries = sort === "name"
        ? [...entries].sort((left, right) => left.name.localeCompare(right.name, undefined, {sensitivity: "base"}))
        : entries;
    const filteredEntries = orderedEntries.filter((entry) => {
        const typeLabel = entry.type === "wasm" ? describeProjectType(entry.type, entry.wasmPresentation) : describeProjectType(entry.type);
        const matchesSearch = searchNeedle.length === 0 || [entry.name, entry.location, typeLabel, entry.origin]
            .some((value) => value.toLocaleLowerCase().includes(searchNeedle));
        return matchesSearch && (typeFilter === "all" || entry.type === typeFilter) && (statusFilter === "all" || entry.status === statusFilter);
    });
    const pageCount = Math.max(1, Math.ceil(filteredEntries.length / PROJECTS_PER_PAGE));
    const currentPage = Math.min(page, pageCount);
    const pageEntries = filteredEntries.slice((currentPage - 1) * PROJECTS_PER_PAGE, currentPage * PROJECTS_PER_PAGE);
    const availablePageEntries = pageEntries.filter((entry) => entry.status === "ok");
    const missingPageEntries = pageEntries.filter((entry) => entry.status === "missing");
    const unavailablePageEntries = pageEntries.filter((entry) => entry.status === "unavailable");
    const missingEntries = entries.filter((entry) => entry.status === "missing");
    const selectedFiltered = filteredEntries.filter((entry) => selectedLocations.has(entry.location));
    const toggleSelection = (location: string, checked: boolean): void => {
        setSelectedLocations((previous) => {
            const next = new Set(previous);
            if (checked) next.add(location);
            else next.delete(location);
            return next;
        });
    };
    const renderProjectCard = (entry: StudioProjectRegistryView): ReactNode => {
        const typeLabel = entry.type === "wasm" ? describeProjectType(entry.type, entry.wasmPresentation) : describeProjectType(entry.type);
        const selected = selectedLocations.has(entry.location);
        const busy = busyProjectRoot === entry.location;
        const openable = entry.status === "ok" && isOpenable(entry);
        const copied = copiedLocation === entry.location;
        const openParDesign = (): void => {
            guardedDesignNavigation(() => {
                handleGoToDesignGame(entry.location);
                return Promise.resolve();
            }).catch(() => undefined);
        };
        const beginRelocate = (): void => {
            setRelocatingEntry(entry);
            setRelocationLocation("");
            relocationLocationRef.current = "";
            setRelocationError(undefined);
        };
        return (
            <article
                key={entry.location}
                className={`project-registry-entry studio-project-card${selected ? " is-selected" : ""}${entry.status !== "ok" ? " is-unavailable" : ""}${busy ? " is-busy" : ""}`}
                role="listitem"
                aria-label={`${entry.name}, ${typeLabel}, ${describeAvailability(entry)}`}
                data-project-type={entry.type}
                data-project-status={entry.status}
                data-pokie-project-card="true"
            >
                {busy && (
                    <span className="studio-project-card-activity" title="Process running">
                        <Loader size={15} color="copper" aria-label="Process running" />
                    </span>
                )}
                <div className="studio-project-card-top">
                    <div className="project-registry-selection" data-label="Select project">
                        <Checkbox
                            size="md"
                            aria-label={`Select project ${entry.name}`}
                            checked={selected}
                            onChange={(event) => toggleSelection(entry.location, event.currentTarget.checked)}
                        />
                    </div>
                    <div className="studio-project-card-head" data-label="Project">
                        <span className="studio-project-card-icon" aria-hidden="true" title={typeLabel}>{projectTypeIcon(entry.type)}</span>
                        <div className="studio-project-card-copy">
                            <div className="studio-project-card-title">{renderEntryName(entry)}</div>
                            {(entry.status !== "ok" || entry.importedFromParSheetPath !== undefined) && (
                                <div className="studio-project-card-meta">
                                    {entry.status !== "ok" && <Badge size="xs" color={entry.status === "missing" ? "orange" : "red"} tt="none">{describeAvailability(entry)}</Badge>}
                                    {entry.importedFromParSheetPath && <Badge size="xs" color="grape">PAR</Badge>}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
                <div className="studio-project-card-details">
                    <div className="studio-project-card-path">
                        <button
                            type="button"
                            className="studio-project-card-path-button"
                            title="Copy project path"
                            aria-label={`Copy location ${entry.location}`}
                            onClick={() => handleCopyLocation(entry)}
                        >
                            <Text className="project-registry-location" size="xs" c="dimmed" title={entry.location}>
                                {entry.location}
                            </Text>
                        </button>
                        <Button
                            className="studio-project-card-path-copy"
                            variant={copied ? "light" : "subtle"}
                            color={copied ? "teal" : "gray"}
                            size="compact-xs"
                            px={4}
                            aria-label="Copy path"
                            title={copied ? "Path copied" : "Copy path"}
                            onClick={() => handleCopyLocation(entry)}
                        >
                            {copied ? <IconCheck size={14} stroke={2} aria-hidden="true" /> : <IconCopy size={14} stroke={1.7} aria-hidden="true" />}
                        </Button>
                    </div>
                    <Text className="project-registry-date" size="xs" c="dimmed" title={`${formatTimestamp(entry.lastOpenedAt)} — ${entry.origin === "managed" ? "Created in Studio" : "Added from your computer"}`}>
                        {formatRegistryTimestamp(entry.lastOpenedAt)}
                    </Text>
                </div>
                <div className="studio-project-card-actions">
                    {openable && (
                        <Button
                            type="button"
                            id={`project-open:${entry.location}`}
                            data-pokie-project-location={entry.location}
                            variant="filled"
                            size="xs"
                            leftSection={<IconFolderOpen size={14} stroke={1.7} aria-hidden="true" />}
                            disabled={openingLocation !== undefined}
                            loading={openingLocation === entry.location}
                            onClick={() => handleOpen(entry)}
                        >
                            {entry.type === "wasm" && entry.wasmPresentation !== undefined ? entry.wasmPresentation.inspectActionLabel : "Open"}
                        </Button>
                    )}
                    {entry.status === "ok" && entry.type === "blueprint" && (
                        <Button
                            variant="default"
                            size="xs"
                            leftSection={<IconCopy size={14} stroke={1.7} aria-hidden="true" />}
                            disabled={duplicatingLocation !== undefined || openingLocation !== undefined}
                            loading={duplicatingLocation === entry.location}
                            onClick={() => handleDuplicate(entry)}
                        >
                            {duplicatingLocation === entry.location ? "Duplicating…" : "Duplicate"}
                        </Button>
                    )}
                    {entry.status === "ok" && entry.type === "parWorkbook" && (
                        <Button variant="default" size="xs" leftSection={<IconPencil size={14} stroke={1.7} aria-hidden="true" />} onClick={openParDesign}>
                            Edit full design
                        </Button>
                    )}
                    {entry.status === "missing" && (
                        <Button variant="default" size="xs" onClick={beginRelocate}>Relocate</Button>
                    )}
                    <Button
                        className="studio-project-card-delete"
                        variant="subtle"
                        color="red"
                        size="xs"
                        px={7}
                        aria-label="Remove"
                        title="Remove project"
                        onClick={() => handleRemove(entry)}
                    >
                        <IconTrash size={15} stroke={1.7} aria-hidden="true" />
                    </Button>
                </div>
            </article>
        );
    };

    const renderCreateCard = (): ReactNode => (
        <article className="studio-project-card studio-project-create-card" role="listitem" key="create-new-game">
            <button
                type="button"
                className="studio-project-create-button"
                data-pokie-create-new-game="true"
                onClick={() => navigate("/home/design", {state: {returnTo: "/home/projects", returnLabel: "Back to Projects"}})}
            >
                <span className="studio-project-create-icon" aria-hidden="true"><IconPlus size={24} stroke={1.9} /></span>
                <span className="studio-project-create-title">Create new game</span>
            </button>
        </article>
    );

    return (
        <div ref={controlsRegion} className="studio-projects">
            {listView.status === "loading" && (
                <div className="studio-projects-state">
                    <LoadingState label="Loading your projects…" />
                </div>
            )}
            {listView.status === "error" && (
                <div className="studio-projects-state">
                    <ErrorState message={listView.message} detail={listView.detail} />
                    <Button size="xs" leftSection={<IconRefresh size={14} stroke={1.7} aria-hidden="true" />} onClick={() => setRefreshVersion((version) => version + 1)}>
                        Try again
                    </Button>
                </div>
            )}
            {listView.status === "empty" && (
                <>
                    <div className="studio-project-grid" role="list">{renderCreateCard()}</div>
                    <div className="studio-projects-empty studio-projects-empty--filtered">
                        <span className="studio-projects-empty-icon" aria-hidden="true"><IconFolderOpen size={24} stroke={1.6} /></span>
                        <Text size="sm" c="dimmed">No projects yet. Add a game you already have.</Text>
                        <Button variant="default" size="xs" leftSection={<IconFileImport size={15} stroke={1.7} aria-hidden="true" />} onClick={openImport}>
                            Add project
                        </Button>
                    </div>
                </>
            )}
            {listView.status === "loaded" && (
                <>
                    {listView.openError && <ErrorState message={listView.openError.message} detail={listView.openError.detail} />}
                    {removeError !== undefined && <ErrorState message={removeError} />}
                    {duplicateError !== undefined && <ErrorState message={duplicateError} />}
                    {duplicateNotice !== undefined && (
                        <Alert className="studio-success-alert" color="green" variant="light" onClose={() => setDuplicateNotice(undefined)} withCloseButton>
                            {duplicateNotice}
                        </Alert>
                    )}

                    <div className="studio-projects-toolbar">
                        <TextInput
                            className="studio-filter-field studio-projects-search"
                            aria-label="Search projects"
                            leftSection={<IconSearch size={15} stroke={1.7} aria-hidden="true" />}
                            placeholder="Search projects"
                            value={search}
                            onChange={(event) => setFilters(event.currentTarget.value, typeFilter, statusFilter)}
                        />
                        <div className="studio-projects-filter">
                            <span className="studio-projects-filter-label" aria-hidden="true">Type</span>
                            <Select
                                className="studio-filter-field"
                                aria-label="Game type"
                                placeholder="All types"
                                data={[
                                    {value: "all", label: "All types"},
                                    ...Object.entries(PROJECT_TYPE_LABEL).map(([value, label]) => ({value, label})),
                                    ...entries.filter((entry) => entry.type === "wasm").slice(0, 1).map((entry) => ({value: entry.type, label: describeProjectType(entry.type, entry.wasmPresentation)})),
                                ]}
                                value={typeFilter}
                                onChange={(value) => setFilters(search, (value ?? "all") as ProjectTypeFilter, statusFilter)}
                            />
                        </div>
                        <div className="studio-projects-filter">
                            <span className="studio-projects-filter-label" aria-hidden="true">Status</span>
                            <Select
                                className="studio-filter-field"
                                aria-label="Availability"
                                data={[{value: "all", label: "Any status"}, {value: "ok", label: "Available"}, {value: "missing", label: "Missing"}, {value: "unavailable", label: "Unavailable"}]}
                                value={statusFilter}
                                onChange={(value) => setFilters(search, typeFilter, (value ?? "all") as ProjectStatusFilter)}
                            />
                        </div>
                        <div className="studio-projects-filter">
                            <span className="studio-projects-filter-label" aria-hidden="true">Sort</span>
                            <Select
                                className="studio-filter-field"
                                aria-label="Sort projects"
                                data={[{value: "recent", label: "Recently opened"}, {value: "name", label: "Name (A–Z)"}]}
                                value={sort}
                                onChange={(value) => {
                                    setSort(value === "name" ? "name" : "recent");
                                    setPage(1);
                                }}
                            />
                        </div>
                        <Button variant="default" leftSection={<IconFileImport size={15} stroke={1.7} aria-hidden="true" />} onClick={openImport}>
                            Add project
                        </Button>
                        {(search.length > 0 || typeFilter !== "all" || statusFilter !== "ok" || sort !== "recent") && (
                            <Button variant="subtle" onClick={() => {
                                setSort("recent");
                                setFilters("", "all", "ok");
                            }}>
                                Clear
                            </Button>
                        )}
                    </div>

                    {filteredEntries.length > 0 && (
                        <div className="studio-projects-bulkbar">
                            <Checkbox
                                aria-label={`Select all ${filteredEntries.length} project${filteredEntries.length === 1 ? "" : "s"} matching the filters`}
                                title="Selects every project matching the current filters."
                                checked={selectedFiltered.length === filteredEntries.length}
                                indeterminate={selectedFiltered.length > 0 && selectedFiltered.length < filteredEntries.length}
                                onChange={(event) => filteredEntries.forEach((entry) => toggleSelection(entry.location, event.currentTarget.checked))}
                            />
                            <Text size="sm" fw={600} c={selectedLocations.size > 0 ? undefined : "dimmed"}>
                                {selectedLocations.size > 0 ? `${selectedLocations.size} selected` : `${filteredEntries.length} project${filteredEntries.length === 1 ? "" : "s"}`}
                            </Text>
                            {selectedLocations.size > 0 && (
                                <>
                                    <Button
                                        color="red"
                                        variant="light"
                                        size="compact-sm"
                                        leftSection={<IconTrash size={14} stroke={1.7} aria-hidden="true" />}
                                        loading={removingSelected}
                                        disabled={removingAllMissing}
                                        onClick={handleBulkRemoveSelected}
                                    >
                                        Remove selected ({selectedLocations.size})
                                    </Button>
                                    <Button variant="subtle" size="compact-sm" onClick={() => setSelectedLocations(new Set())}>
                                        Clear
                                    </Button>
                                </>
                            )}
                            <span className="studio-projects-bulk-spacer" />
                            {(statusFilter === "missing" || statusFilter === "all") && missingEntries.length > 0 && (
                                <Button
                                    color="red"
                                    variant="subtle"
                                    size="compact-sm"
                                    leftSection={<IconTrash size={14} stroke={1.7} aria-hidden="true" />}
                                    disabled={removingSelected}
                                    loading={removingAllMissing}
                                    onClick={handleRemoveAllMissing}
                                >
                                    Remove all missing ({missingEntries.length})
                                </Button>
                            )}
                        </div>
                    )}

                    {missingEntries.length > 0 && statusFilter === "ok" && (
                        <div className="studio-projects-missing">
                            <IconAlertTriangle size={16} stroke={1.7} aria-hidden="true" />
                            <Text size="sm">
                                {missingEntries.length} project file{missingEntries.length === 1 ? "" : "s"} couldn't be found.
                            </Text>
                            <Button variant="subtle" size="compact-xs" onClick={() => setFilters("", "all", "missing")}>
                                Review unavailable projects ({missingEntries.length.toLocaleString()})
                            </Button>
                        </div>
                    )}

                    {bulkRemovalError && <ErrorState message={bulkRemovalError} />}
                    <div className="studio-project-grid" role="list">
                        {renderCreateCard()}
                        {pageEntries.map(renderProjectCard)}
                    </div>

                    {filteredEntries.length === 0 && (
                        <div className="studio-projects-empty studio-projects-empty--filtered">
                            <span className="studio-projects-empty-icon" aria-hidden="true"><IconSearch size={24} stroke={1.6} /></span>
                            <Text size="sm">No projects match these filters.</Text>
                            <Button variant="default" size="xs" onClick={() => {
                                setSort("recent");
                                setFilters("", "all", "ok");
                            }}>
                                Clear filters
                            </Button>
                        </div>
                    )}

                    {filteredEntries.length > 0 && (
                        <div className="studio-projects-pagination">
                            <Text size="xs" c="dimmed">
                                {(currentPage - 1) * PROJECTS_PER_PAGE + 1}–{Math.min(currentPage * PROJECTS_PER_PAGE, filteredEntries.length)} of {filteredEntries.length}
                            </Text>
                            <Group gap={4} align="center">
                                <Button variant="subtle" size="compact-sm" aria-label="Previous page" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}>
                                    <IconChevronLeft size={16} stroke={1.8} />
                                </Button>
                                <Text size="xs" c="dimmed">{currentPage} / {pageCount}</Text>
                                <Button variant="subtle" size="compact-sm" aria-label="Next page" disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}>
                                    <IconChevronRight size={16} stroke={1.8} />
                                </Button>
                            </Group>
                        </div>
                    )}

                    <div className="studio-project-legend" aria-label="Project type legend">
                        <span className="studio-project-legend-title">Project types</span>
                        {PROJECT_TYPE_LEGEND.map((item) => (
                            <span className="studio-project-legend-item" data-project-type={item.type} key={item.type}>
                                <span className="studio-project-legend-icon" aria-hidden="true">{projectTypeIcon(item.type)}</span>
                                {item.label}
                            </span>
                        ))}
                    </div>
                </>
            )}

            <Modal
                opened={relocatingEntry !== undefined}
                onClose={() => {
                    relocationLocationRef.current = "";
                    setRelocatingEntry(undefined);
                }}
                title="Relocate project"
                centered
            >
                    <div>
                        <Text size="sm" mt="sm" mb="xs">
                            Relocate &quot;{relocatingEntry?.name ?? "project"}&quot; without changing files on disk.
                        </Text>
                        <QuickActions>
                            <PathInput
                                className="studio-filter-field"
                                label="New location"
                                placeholder="/path/to/moved-project"
                                kind="any"
                                pathPurpose="destination"
                                browseTitle="Choose the moved project"
                                browseId="relocate-project-location"
                                value={relocationLocation}
                                onChange={(event) => {
                                    relocationLocationRef.current = event.currentTarget.value;
                                    setRelocationLocation(event.currentTarget.value);
                                }}
                                onPathSelected={(path) => {
                                    relocationLocationRef.current = path;
                                    setRelocationLocation(path);
                                }}
                            />
                            <Button onClick={handleRelocate}>Relocate</Button>
                            <Button
                                variant="default"
                                onClick={() => {
                                    relocationLocationRef.current = "";
                                    setRelocatingEntry(undefined);
                                }}
                            >
                                Cancel
                            </Button>
                        </QuickActions>
                        {relocationError && <ErrorState message={relocationError} />}
                    </div>
            </Modal>

            <Modal opened={importOpened} onClose={() => setImportOpened(false)} title="Add a game" size="lg" centered>
                <Text size="sm" c="dimmed" mb="sm">
                    Choose a game folder, saved game design, or PAR spreadsheet (.xlsx). Studio checks it first, so nothing is added until you confirm.
                </Text>
                <QuickActions>
                    <PathInput
                        id="project-import-location"
                        className="studio-filter-field"
                        label="Game location"
                        placeholder="./my-game"
                        kind="any"
                        browseTitle="Browse for a game to add"
                        browseId="import-project-location"
                        nativePicker={{
                            kind: "file",
                            label: "Browse PAR sheet…",
                            fileFilters: [{name: "PAR sheets", extensions: ["xlsx"]}],
                        }}
                        value={location}
                        onChange={(event) => handleLocationChange(event.currentTarget.value)}
                        onPathSelected={handleLocationChange}
                    />
                    <Button
                        id="project-import-check"
                        type="button"
                        leftSection={<IconSearch size={14} stroke={1.7} aria-hidden="true" />}
                        onClick={handleDetect}
                        loading={importView.status === "detecting"}
                        disabled={location.trim().length === 0}
                        aria-describedby="import-project-detect-help"
                    >
                        Check game
                    </Button>
                </QuickActions>
                {location.trim().length === 0 && (
                    <Text id="import-project-detect-help" size="sm" c="dimmed" mt="xs">
                        Enter a game location or use Browse to check it before adding it.
                    </Text>
                )}

                {importView.status === "detecting" && (
                    <Text role="status" size="sm" c="dimmed" mt="xs">
                        Checking this game…
                    </Text>
                )}

                {importView.status === "error" && <ErrorState message={importView.message} />}
                {importView.status === "unrecognized" && (
                    <ErrorState
                        message={/\.wasm$/i.test(importView.path.trim())
                            ? `Studio couldn't open "${importView.path}" as a playable WASM game. The artifact may be corrupt or missing its POKIE metadata; rebuild it and try again.`
                            : !/\.(?:json|xlsx)$/i.test(importView.path.trim())
                                ? `Studio couldn't open "${importView.path}" as a game. If this is a POKIE package folder, check that "package.json" has a non-empty "pokie.entry" and run "npm install && npm run build"; otherwise choose a game folder, saved game design, or PAR spreadsheet.`
                                : `Studio couldn't identify "${importView.path}" as a game it can open. Choose another game folder or game-design file, then try again.`}
                    />
                )}
                {importView.status === "registered" && (
                    <Text size="sm">Added &quot;{importView.name}&quot; to Your projects. Select Open to continue working on it.</Text>
                )}

                {(importView.status === "recognized" || importView.status === "registering") && (
                    <div>
                        <Text size="sm" mb="sm">
                            Found {importView.result.type === "wasm" ? describeProjectTypeWithArticle(importView.result.type, importView.result.wasmPresentation) : describeProjectTypeWithArticle(importView.result.type)} at{" "}
                            <strong style={{overflowWrap: "anywhere"}}>{importView.result.location}</strong>.
                        </Text>
                        {importView.result.type === "blueprint" && importDesignCheck?.status === "loading" && (
                            <Text role="status" size="sm" c="dimmed" mb="sm">Checking the design structure…</Text>
                        )}
                        {importView.result.type === "blueprint" && importDesignCheck?.status === "invalid" && (
                            <Alert color="red" variant="light" title={`This game design has ${importDesignCheck.errors.length} structural error${importDesignCheck.errors.length === 1 ? "" : "s"}`} mb="sm" data-pokie-import-design-errors="true">
                                <Text size="sm" mb={4}>Open will fail until these are fixed. Add it to repair it through Edit design, or fix it here without registering it.</Text>
                                {importDesignCheck.errors.slice(0, 3).map((issue, index) => (
                                    <Text key={`${index}-${issue.message}`} size="xs" c="red.9">{issue.message}</Text>
                                ))}
                                <Button
                                    variant="default"
                                    size="xs"
                                    mt="xs"
                                    onClick={() => {
                                        guardedDesignNavigation(() => {
                                            navigate("/home/design", {state: {
                                                initialBlueprintPath: importView.result.location,
                                                returnTo: "/home/projects",
                                                returnLabel: "Back to Projects",
                                            }});
                                            return Promise.resolve();
                                        }).catch(() => undefined);
                                    }}
                                >
                                    Fix in design editor
                                </Button>
                            </Alert>
                        )}
                        {importView.result.type === "blueprint" && importDesignCheck?.status === "ok" && importDesignCheck.warnings.length > 0 && (
                            <Alert color="yellow" variant="light" title={`This game design has ${importDesignCheck.warnings.length} warning${importDesignCheck.warnings.length === 1 ? "" : "s"}`} mb="sm">
                                {importDesignCheck.warnings.slice(0, 2).map((issue, index) => (
                                    <Text key={`${index}-${issue.message}`} size="xs">{issue.message}</Text>
                                ))}
                            </Alert>
                        )}
                        {importView.result.type === "blueprint" && importDesignCheck?.status === "error" && (
                            <Text size="xs" c="orange" mb="sm">Couldn't check the design structure: {importDesignCheck.message} You can still add it and use Edit design.</Text>
                        )}
                        {importView.result.existing !== undefined ? (
                            <>
                                <Text size="sm" mb="sm">
                                    This game is already in Your projects as <strong>{importView.result.existing.name}</strong>.
                                    Open it from the list above instead of adding a second copy.
                                </Text>
                                <QuickActions>
                                    <Button
                                        onClick={() => {
                                            const existing = importView.result.existing;
                                            if (existing !== undefined) handleOpen(existing);
                                        }}
                                    >
                                        Open
                                    </Button>
                                    {importView.result.type === "parWorkbook" && (
                                        <Button variant="default" onClick={() => handleGoToDesignGame(importView.result.location)}>
                                            Edit full design
                                        </Button>
                                    )}
                                </QuickActions>
                            </>
                        ) : (
                            <>
                                {importView.result.type === "parWorkbook" && (
                                    <Text size="sm" c="dimmed" mb="sm">
                                        Add it to open its export tools, or choose Edit full design to bring its PAR data into a game design.
                                    </Text>
                                )}
                                <TextInput
                                    label="Name"
                                    mb="sm"
                                    value={registerName}
                                    onChange={(event) => setRegisterName(event.currentTarget.value)}
                                    description="This is how the game will appear in Your projects."
                                />
                                <QuickActions>
                                    <Button id="project-import-add" leftSection={<IconFileImport size={14} stroke={1.7} aria-hidden="true" />} onClick={handleRegister} loading={importView.status === "registering"}>
                                        Add to projects
                                    </Button>
                                    {importView.result.type === "parWorkbook" && (
                                        <Button variant="default" onClick={() => handleGoToDesignGame(importView.result.location)}>
                                            Edit full design
                                        </Button>
                                    )}
                                </QuickActions>
                            </>
                        )}
                    </div>
                )}

            </Modal>
        </div>
    );
}

