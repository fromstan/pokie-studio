// The one place a raw timestamp (ISO string or epoch ms) becomes display text. Studio is a local
// authoring tool with an intentionally European-facing voice; keep the date unambiguous (day before
// month) and the time 24-hour instead of inheriting the browser's US/AM-PM default.
export function formatTimestamp(value: string | number): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "time unavailable";
    const pad = (part: number): string => String(part).padStart(2, "0");
    return `${pad(date.getDate())}.${pad(date.getMonth() + 1)}.${date.getFullYear()}, ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
