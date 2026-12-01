// A duplicate's display name should track the fresh Game id Studio actually allocated, even when the
// first free sibling skips numbers because earlier copy directories already exist on disk. Deriving the
// suffix from the attempt counter instead produced a name like "... copy 2" for a project whose id was
// "...-copy-4".
export function duplicateProjectName(sourceName: string, sourceId: string, copyId: string): string {
    const prefix = `${sourceId}-copy`;
    if (!copyId.startsWith(prefix)) return `${sourceName} copy`;
    const suffix = copyId.slice(prefix.length).replace(/^-/, "");
    return suffix.length === 0 ? `${sourceName} copy` : `${sourceName} copy ${suffix}`;
}
