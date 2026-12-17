import {Alert, Button, Group, Menu, Stack, Text, TextInput, type TextInputProps} from "@mantine/core";
import {IconAlertCircle} from "@tabler/icons-react";
import {forwardRef, useEffect, useId, useRef, useState} from "react";
import {browseFilesystem, pickNativePath} from "../../api/apiClient";
import type {StudioFsBrowseErrorReason, StudioNativePickerFileFilter} from "../../api/types";
import {useStudioApi} from "../../context/StudioApiProvider";
import {resolvePathHintBase} from "../../domain/pathHint";
import {setRememberedBrowseLocation} from "../../domain/rememberedBrowseLocation";
import {resolveBrowseStartLocation} from "../../domain/resolveBrowseStartLocation";
import {canUploadFromBrowser, pickBrowserFiles, uploadBrowserFiles} from "../../domain/browserFileUpload";
import {errorMessage} from "../../domain/errorMessage";

export type PathBrowseKind = "directory" | "file" | "any";

type PathInputProps = TextInputProps & {
    kind?: PathBrowseKind;
    // Destination resolution does not require an existing target. This is only a path hint;
    // the submitting action still checks availability, permissions and publication safety.
    pathPurpose?: "existing" | "destination";
    browseTitle?: string;
    // Distinct from the ordinary Mantine form `onChange` this is spread alongside: Browse picks a value
    // programmatically (not by typing), which an *uncontrolled* Mantine form field (every Home form
    // uses `mode: "uncontrolled"`) can only reflect visually through `form.setFieldValue` -- the actual
    // DOM input never re-renders from `onChange` alone (see use-form's own `forceUpdate: false` on the
    // onChange it builds). Callers wire this straight to `form.setFieldValue(field, path)`.
    onPathSelected: (path: string) => void;
    // A stable id for this field's own use-case (e.g. "create-project-destination") -- unlocks the
    // "remembered type location" rung of resolveBrowseStartLocation's start-location precedence, and is
    // where a successful pick gets remembered back to. Omitted, that rung and the remembering are both
    // simply skipped.
    browseId?: string;
    // The currently open project's root, or any other directory the caller already knows is the most
    // relevant place for this field to start browsing from -- see resolveBrowseStartLocation.ts.
    relevantDirectory?: string;
    // Forwarded to the platform-default lookup's own `name` (Create Project's Documents/POKIE/<name>
    // suggestion) -- every other caller omits it.
    defaultLocationName?: string;
    fileFilters?: StudioNativePickerFileFilter[];
    // `kind: "any"` Browse asks which native dialog to open (file or folder) because an OS dialog
    // cannot choose both at once. A caller can still expose one focused native shortcut for the
    // file-shaped member of that union (Import Project uses this for PAR workbooks).
    nativePicker?: {
        kind: "file" | "directory";
        label: string;
        fileFilters?: StudioNativePickerFileFilter[];
        filePickerMode?: "open" | "save";
    };
    // File controls that create an artifact use the host's native Save dialog, including a filename
    // field and overwrite confirmation.  Existing-file controls retain the normal Open dialog.
    filePickerMode?: "open" | "save";
    // What a blank field actually resolves to once submitted as `undefined` -- e.g. Build's own
    // "<project root>/<info.id>" default output directory. Resolved the same way a typed value
    // would be (relative to `relevantDirectory`/Studio's root), so the blank-field hint shows the real
    // destination the action will use instead of just that root, which is merely where resolution
    // *starts*, not necessarily where the action writes. Omitted entirely (every caller whose blank
    // value genuinely does resolve to that root, e.g. Init Project's own "current directory" default),
    // the hint falls back to the root itself -- unchanged prior behavior.
    autoDestinationPath?: string;
};

type HintState =
    | {status: "idle"}
    | {status: "loading"}
    | {status: "ok"; text: string; auto: boolean}
    // "network" isn't a StudioFsBrowseErrorReason at all -- it's what this component reports itself when
    // the browse request never made it back with a structured result to begin with (the fetch rejected).
    | {status: "error"; reason: StudioFsBrowseErrorReason | "network"; path: string};

type PathIssue = {status: string; remediation: string};

// A native dialog completes outside the browser's ordinary input event sequence.  Keep its last
// accepted value rendered until a controlled owner has observed that selection and supplied a new
// value of its own.  This is deliberately a short bridge, not a second source of truth: once the
// owner changes `value`, the field goes straight back to that owner-controlled value.
type NativeSelection = {path: string; valueBeforeSelection: string};

// Subject-specific status/remediation copy for each resolver outcome -- deliberately never forwards the
// backend's own `error` string (an ENOENT/EACCES/JSON message meant for logs, not this field's own user),
// so every state the resolver can report reads as an actionable, POKIE-authored sentence instead. `path`
// is the resolver's own `resolvedPath` (safe, already-structured data -- the same value an "ok" hint shows)
// -- never the raw message.
// `type` is the one reason whose copy depends on which kind of control raised it -- a directory control
// handed a file, and a file control handed a directory, are both `reason: "type"` (see
// StudioFsBrowseService.browse's own doc comment), so only the caller's own `kind` can tell the two
// mismatches apart and word the remediation for the control actually on screen.
const PATH_ISSUE_COPY: Record<StudioFsBrowseErrorReason, (path: string, kind: PathBrowseKind) => PathIssue> = {
    absent: (path) => ({status: `"${path}" doesn't exist.`, remediation: "Check the path, or use Browse to pick an existing location."}),
    type: (path, kind) =>
        kind === "file"
            ? {status: `"${path}" is a folder, not a file.`, remediation: "Point this at a file instead, or use Browse to pick one."}
            : {status: `"${path}" is a file, not a folder.`, remediation: "Point this at a folder instead, or use Browse to pick one."},
    permission: (path) => ({status: `POKIE doesn't have permission to read "${path}".`, remediation: "Choose a location you have access to."}),
    unresolved: (path) => ({status: `"${path}" is a broken link and can't be resolved.`, remediation: "Point this at a different location."}),
    "symlink-escape": (path) => ({status: `"${path}" leads outside the project through a linked folder.`, remediation: "Choose a location inside the project."}),
    other: (path) => ({status: `"${path}" can't be used.`, remediation: "Choose a different location, or use Browse to pick one."}),
};

const NETWORK_PATH_ISSUE: PathIssue = {status: "Couldn't check this location.", remediation: "Confirm POKIE Studio's server is reachable, then try again."};

const DEFAULT_BROWSE_TITLE: Record<PathBrowseKind, string> = {
    file: "Browse for a file",
    any: "Browse for a file or folder",
    directory: "Browse for a directory",
};

function describePathIssue(reason: StudioFsBrowseErrorReason | "network", path: string, kind: PathBrowseKind): PathIssue {
    return reason === "network" ? NETWORK_PATH_ISSUE : PATH_ISSUE_COPY[reason](path, kind);
}

// A plain path TextInput plus a "Browse" action and a resolved-path hint fetched on focus -- so a bare
// "." (or any relative path) always has a concrete, current location shown alongside it instead of being
// opaque. Browse first asks Studio's server for the real, system-native OS dialog (StudioNativePickerService).
// When the server is headless or remote and cannot show one, import/load fields use the browser's own
// native file or folder picker and upload the selected bytes to Studio's temporary uploads root, which
// yields the server-side path this field needs. Studio never grows its own HTML file tree; destination
// fields still need a path on the server, and a Cancel leaves the field untouched. `kind: "any"` asks
// which kind of dialog to open (file or folder) because neither OS dialog offers both at once.
export const PathInput = forwardRef<HTMLInputElement, PathInputProps>(({
    kind = "directory",
    pathPurpose = "existing",
    browseTitle,
    onPathSelected,
    browseId,
    relevantDirectory,
    defaultLocationName,
    fileFilters,
    nativePicker,
    filePickerMode = "open",
    autoDestinationPath,
    value,
    defaultValue,
    onFocus,
    onChange,
    className,
    ...rest
}: PathInputProps, ref) => {
    const fetchImpl = useStudioApi();
    const issueId = useId();
    const [hint, setHint] = useState<HintState>({status: "idle"});
    const [browsing, setBrowsing] = useState(false);
    const [nativeSelection, setNativeSelection] = useState<NativeSelection | undefined>(undefined);
    // A native dialog is the only file browser this field has. When the host cannot show one, say so
    // here and keep the typed path usable instead of silently switching to an in-app HTML file tree.
    const [pickerError, setPickerError] = useState<{title: string; detail: string; hint?: string} | undefined>(undefined);
    const [browseMenuOpened, setBrowseMenuOpened] = useState(false);
    // Bumped on every resolveHint/rememberAndSelect call so a response for an earlier value -- one that
    // arrives after the field has since moved on to a newer value -- can recognize itself as stale (its
    // captured id no longer matches the latest) and skip setHint instead of clobbering the current hint.
    const resolveRequestIdRef = useRef(0);

    const currentValue = nativeSelection?.path ?? String(value ?? defaultValue ?? "");

    // A controlled caller normally updates `value` in the same React batch as onPathSelected.  If it
    // does, remove the bridge without changing what is shown.  If it has not updated yet, retain the
    // accepted native result instead of briefly restoring the stale value that launched the dialog.
    useEffect(() => {
        if (nativeSelection !== undefined && value !== undefined && String(value) !== nativeSelection.valueBeforeSelection) {
            setNativeSelection(undefined);
        }
    }, [nativeSelection, value]);

    // A blank field has nothing of the user's own to "resolve" -- what it shows is wherever an omitted/
    // default value would actually land (e.g. Build's own "use the project's default output directory"),
    // so the hint is worded as "Auto resolved destination" rather than "Resolves to", which would wrongly
    // imply the empty string itself was resolved. Every other value (a relative path, a bare ".", an
    // already-absolute path) really is the user's own input being resolved, hence "Resolves to". A blank
    // field with a caller-supplied `autoDestinationPath` resolves *that* instead of the blank string
    // itself -- see its own doc comment for why (the root a blank string resolves to isn't necessarily
    // where the action actually writes). A blank file field without such a destination has no file to
    // resolve at all: resolving it against Studio's working directory would incorrectly report that
    // directory as a folder-not-file error before Browse can select a saved design.
    const resolveHint = (path: string): void => {
        const auto = path.trim().length === 0;
        const hasAutoDestination = autoDestinationPath !== undefined && autoDestinationPath.trim().length > 0;
        if (auto && kind === "file" && !hasAutoDestination) {
            resolveRequestIdRef.current += 1;
            setHint({status: "idle"});
            return;
        }
        const target = auto && hasAutoDestination ? autoDestinationPath : path;
        const requestId = ++resolveRequestIdRef.current;
        setHint({status: "loading"});
        browseFilesystem(fetchImpl, target, resolvePathHintBase(pathPurpose, relevantDirectory), kind)
            .then((result) => {
                if (requestId !== resolveRequestIdRef.current) {
                    return;
                }
                const resolved = result.status === "ok" || (pathPurpose === "destination" && result.reason === "absent");
                setHint(resolved ? {status: "ok", text: result.resolvedPath, auto} : {status: "error", reason: result.reason, path: result.resolvedPath});
            })
            .catch(() => {
                if (requestId !== resolveRequestIdRef.current) {
                    return;
                }
                setHint({status: "error", reason: "network", path: target});
            });
    };

    const rememberAndSelect = (path: string): void => {
        setNativeSelection({path, valueBeforeSelection: String(value ?? defaultValue ?? "")});
        onPathSelected(path);
        resolveRequestIdRef.current += 1;
        setHint({status: "ok", text: path, auto: false});
        if (browseId) {
            setRememberedBrowseLocation(browseId, path);
        }
    };

    const pickWithNativeDialog = async (
        pickKind: "file" | "directory",
        mode?: "open" | "save",
        filters: StudioNativePickerFileFilter[] | undefined = fileFilters,
    ): Promise<void> => {
        setBrowsing(true);
        setPickerError(undefined);
        try {
            const startLocation = await resolveBrowseStartLocation({
                fetchImpl,
                currentValue,
                browseId,
                relevantDirectory,
                defaultLocationName,
                kind: pickKind,
            });
            const result = await pickNativePath(fetchImpl, {
                kind: pickKind,
                mode: pickKind === "file" ? mode ?? "open" : undefined,
                startPath: startLocation,
                fileFilters: filters,
            });
            if (result.status === "selected") {
                rememberAndSelect(result.path);
                return;
            }
            if (result.status === "cancelled") return;
            // The server cannot pop an OS dialog (headless/remote host). For an import/load field the
            // browser's own native dialog can pick the file or folder and upload it to Studio's
            // temporary uploads root, which yields the server-side path this field needs.
            if (canUploadFromBrowser(pickKind, pickKind === "file" ? mode ?? "open" : undefined, pathPurpose)) {
                const files = await pickBrowserFiles(pickKind, filters?.flatMap((filter) => filter.extensions));
                if (files === undefined) return;
                const uploaded = await uploadBrowserFiles(fetchImpl, pickKind, files);
                if (uploaded.status === "selected") {
                    rememberAndSelect(uploaded.path);
                    return;
                }
                if (uploaded.status === "error") {
                    setPickerError({
                        title: "Couldn't upload the selected files",
                        detail: uploaded.message,
                        hint: "Try a smaller file or folder, or type the path instead.",
                    });
                }
                return;
            }
            if (result.status === "unavailable") {
                const needsServerPath = pathPurpose === "destination" || mode === "save";
                setPickerError({
                    title: needsServerPath ? "Server path required" : "Server file dialog unavailable",
                    detail: result.reason,
                    hint: needsServerPath
                        ? "This field is a destination on the machine running Studio. Type its path, or leave it blank for the default."
                        : "Type the path instead, or start Studio on a machine with a desktop.",
                });
                return;
            }
            if (result.status === "error") {
                setPickerError({title: "Couldn't open the system file dialog", detail: result.message});
            }
        } catch (failure: unknown) {
            setPickerError({title: "Couldn't open the system file dialog", detail: errorMessage(failure)});
        } finally {
            setBrowsing(false);
        }
    };

    const handleBrowseClick = (): void => {
        if (kind === "any") {
            setBrowseMenuOpened(true);
            return;
        }
        void pickWithNativeDialog(kind, kind === "file" ? filePickerMode : undefined);
    };

    const handleNativePickerClick = (): void => {
        if (nativePicker === undefined) return;
        void pickWithNativeDialog(
            nativePicker.kind,
            nativePicker.filePickerMode ?? (nativePicker.kind === "file" ? "open" : undefined),
            nativePicker.fileFilters,
        );
    };

    const issue = hint.status === "error" ? describePathIssue(hint.reason, hint.path, kind) : undefined;
    return (
        <Stack className={className} gap={4} data-pokie-path-input="true">
            <Group align="flex-end" gap="xs" wrap="wrap">
                <TextInput
                    ref={ref}
                    style={{flex: "1 1 12rem", minWidth: 0}}
                    onFocus={(event) => {
                        onFocus?.(event);
                        resolveHint(currentValue);
                    }}
                    onChange={(event) => {
                        setNativeSelection(undefined);
                        setPickerError(undefined);
                        onChange?.(event);
                        resolveHint(event.currentTarget.value);
                    }}
                    {...rest}
                    error={rest.error || issue !== undefined}
                    aria-errormessage={issue === undefined ? rest["aria-errormessage"] : issueId}
                    value={nativeSelection?.path ?? value}
                    defaultValue={defaultValue}
                />
                {kind === "any" ? (
                    <Menu opened={browseMenuOpened} onChange={setBrowseMenuOpened} position="bottom-end" withinPortal>
                        <Menu.Target>
                            <Button
                                variant="default"
                                loading={browsing}
                                title={browseTitle ?? DEFAULT_BROWSE_TITLE[kind]}
                                onClick={handleBrowseClick}
                            >
                                Browse…
                            </Button>
                        </Menu.Target>
                        <Menu.Dropdown>
                            <Menu.Item onClick={() => void pickWithNativeDialog("file", filePickerMode)}>Choose a file…</Menu.Item>
                            <Menu.Item onClick={() => void pickWithNativeDialog("directory")}>Choose a folder…</Menu.Item>
                        </Menu.Dropdown>
                    </Menu>
                ) : (
                    <Button
                        variant="default"
                        onClick={handleBrowseClick}
                        loading={browsing}
                        title={browseTitle ?? DEFAULT_BROWSE_TITLE[kind]}
                    >
                        Browse…
                    </Button>
                )}
                {nativePicker !== undefined && (
                    <Button variant="default" onClick={handleNativePickerClick} loading={browsing}>
                        {nativePicker.label}
                    </Button>
                )}
            </Group>
            {hint.status === "loading" && (
                <Text size="xs" c="dimmed">
                    Resolving…
                </Text>
            )}
            {hint.status === "ok" && (
                <Text size="xs" c="dimmed">
                    {hint.auto ? "Auto resolved destination" : "Resolves to"}: {hint.text}
                </Text>
            )}
            {issue !== undefined && (
                <Alert id={issueId} className="studio-path-issue" color="red" variant="light" role="alert"
                    title="Location needs attention" icon={<IconAlertCircle size={20} />}>
                    <Text size="sm" fw={600}>{issue.status}</Text>
                    <Text size="sm">{issue.remediation}</Text>
                </Alert>
            )}
            {pickerError !== undefined && (
                <Alert color="red" variant="light" role="alert" title={pickerError.title}>
                    <Text size="sm">{pickerError.detail}</Text>
                    <Text size="xs" c="dimmed">
                        {pickerError.hint ?? "Type the path instead, or make a native file dialog available on the machine running Studio."}
                    </Text>
                </Alert>
            )}
        </Stack>
    );
});

PathInput.displayName = "PathInput";
