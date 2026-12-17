import {uploadFilesystemBatch, type FetchLike} from "../api/apiClient";
import type {StudioUploadFileInput, StudioUploadResultView} from "../api/types";

const CHUNK_RAW_BYTES = 4 * 1_048_576;
const BATCH_RAW_BYTES = 6 * 1_048_576;

export type BrowserUploadResult =
    | {status: "selected"; path: string}
    | {status: "cancelled"}
    | {status: "error"; message: string};

export type BrowserFileKind = "file" | "directory";

/**
 * Whether a browser-selected upload can stand in for a server-native picker. It returns an existing
 * server path for an import/load field; a destination field (a file to save or a folder to build
 * into) asks for a path on the server instead, which browser bytes cannot supply.
 */
export function canUploadFromBrowser(kind: BrowserFileKind | "any", mode: "open" | "save" | undefined, pathPurpose: "existing" | "destination" | undefined): boolean {
    return pathPurpose !== "destination" && mode !== "save" && (kind === "file" || kind === "directory" || kind === "any");
}

/** Opens the browser's own native file/folder picker (the OS dialog on the client machine). */
export function pickBrowserFiles(kind: BrowserFileKind, extensions?: readonly string[]): Promise<File[] | undefined> {
    if (typeof document === "undefined") return Promise.resolve(undefined);
    return new Promise((resolve) => {
        const input = document.createElement("input");
        input.type = "file";
        input.style.display = "none";
        if (kind === "directory") {
            input.multiple = true;
            input.setAttribute("webkitdirectory", "");
            input.setAttribute("directory", "");
        } else if (extensions !== undefined && extensions.length > 0) {
            input.accept = extensions.map((extension) => `.${extension.replace(/^\./, "")}`).join(",");
        }
        let settled = false;
        const finish = (files: File[] | undefined): void => {
            if (settled) return;
            settled = true;
            input.remove();
            resolve(files !== undefined && files.length > 0 ? files : undefined);
        };
        input.addEventListener("cancel", () => finish(undefined), {once: true});
        input.addEventListener("change", () => finish(Array.from(input.files ?? [])), {once: true});
        document.body.appendChild(input);
        input.click();
    });
}

function newUploadId(): string {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
    return `up-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function readAsBase64(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(reader.error ?? new Error("Could not read the selected file."));
        reader.onload = () => {
            const result = typeof reader.result === "string" ? reader.result : "";
            const comma = result.indexOf(",");
            resolve(comma >= 0 ? result.slice(comma + 1) : "");
        };
        reader.readAsDataURL(blob);
    });
}

function topDirectoryName(files: readonly File[]): string {
    const first = files[0];
    const relative = first?.webkitRelativePath ?? "";
    const firstSegment = relative.split("/").filter((segment) => segment.length > 0)[0];
    return firstSegment ?? "uploaded-folder";
}

function relativeFilePath(file: File, kind: BrowserFileKind): string {
    if (kind === "file") return file.name;
    const relative = file.webkitRelativePath || file.name;
    const segments = relative.split("/").filter((segment) => segment.length > 0);
    return segments.length > 1 ? segments.slice(1).join("/") : segments[0] ?? file.name;
}

/**
 * Streams browser-selected files to Studio's temporary uploads root in bounded JSON batches (each
 * chunk stays comfortably below the server's 16 MB JSON body limit), so a remote or headless Studio
 * can import files chosen with the client machine's real OS dialog without ever exposing a local path
 * to the browser. The final request returns the server-side temporary path.
 */
export async function uploadBrowserFiles(fetchImpl: FetchLike, kind: BrowserFileKind, files: readonly File[]): Promise<BrowserUploadResult> {
    if (files.length === 0) return {status: "cancelled"};
    const uploadId = newUploadId();
    const directoryName = kind === "directory" ? topDirectoryName(files) : undefined;
    let batch: StudioUploadFileInput[] = [];
    let batchBytes = 0;

    const send = async (done: boolean): Promise<StudioUploadResultView> => {
        const payload = batch;
        batch = [];
        batchBytes = 0;
        const result = await uploadFilesystemBatch(fetchImpl, {
            uploadId,
            kind,
            ...(directoryName === undefined ? {} : {directoryName}),
            done,
            files: payload,
        });
        return result;
    };

    const pushItem = async (item: StudioUploadFileInput, rawBytes: number): Promise<BrowserUploadResult | undefined> => {
        if (batch.length > 0 && batchBytes + rawBytes > BATCH_RAW_BYTES) {
            const pending = await send(false);
            if (pending.status === "error") return pending;
            if (pending.status !== "pending") return {status: "error", message: "Unexpected upload response."};
        }
        batch.push(item);
        batchBytes += rawBytes;
        return undefined;
    };

    try {
        for (const file of files) {
            const path = relativeFilePath(file, kind);
            if (file.size === 0) {
                const stop = await pushItem({path, dataBase64: ""}, 0);
                if (stop !== undefined) return stop;
                continue;
            }
            for (let offset = 0; offset < file.size; offset += CHUNK_RAW_BYTES) {
                const chunk = file.slice(offset, Math.min(file.size, offset + CHUNK_RAW_BYTES));
                const dataBase64 = await readAsBase64(chunk);
                const stop = await pushItem({path, dataBase64, ...(offset > 0 ? {append: true} : {})}, chunk.size);
                if (stop !== undefined) return stop;
            }
        }
        const final = await send(true);
        if (final.status === "error") return final;
        if (final.status === "selected") return {status: "selected", path: final.path};
        return {status: "error", message: "Upload did not return a path."};
    } catch (error) {
        return {status: "error", message: error instanceof Error ? error.message : String(error)};
    }
}
