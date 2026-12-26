/** `sound-sculpture-2026-12-19-1743.png`, in the viewer's local time. */
export function exportFilename(extension: string, date: Date = new Date()): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  const stamp = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`;
  return `sound-sculpture-${stamp}.${extension.replace(/^\./, '')}`;
}
