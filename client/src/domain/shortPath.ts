// Registry rows and metadata cards share a machine-specific path prefix. Show the last segments
// that actually distinguish one project from another; the complete value stays in the title and
// accessible label, and a Copy path action remains available.
export function shortPathTail(location: string, segments = 2): string {
    const parts = location.split(/[\\/]+/).filter((part) => part.length > 0);
    const drivePrefix = /^[A-Za-z]:$/.test(parts[0] ?? "");
    const pathSegments = parts.length - (drivePrefix ? 1 : 0);
    if (pathSegments <= segments) return location;
    return `…/${parts.slice(-segments).join("/")}`;
}
