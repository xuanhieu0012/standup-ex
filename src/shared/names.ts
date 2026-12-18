/**
 * Meet sometimes puts a participant's name in its markup twice (a visible
 * label and a copy for tooltips or screen readers), so reading the element's
 * text gives "Mark ToddMark Todd". Undo that.
 */
export function undoubleName(name: string): string {
  const trimmed = name.replace(/\s+/g, ' ').trim();
  for (const glue of ['', ' ']) {
    const half = (trimmed.length - glue.length) / 2;
    if (!Number.isInteger(half) || half < 1) continue;
    const a = trimmed.slice(0, half);
    if (trimmed === a + glue + a) return a;
  }
  return trimmed;
}

/**
 * Whether a name shown in Meet is the user's own, as set in Settings ("Hieu"
 * matches "Hieu Nguyen"). Meet doesn't always mark your own tile.
 */
export function isOwnName(shown: string, userName: string): boolean {
  const a = undoubleName(shown).toLowerCase();
  const b = userName.replace(/\s+/g, ' ').trim().toLowerCase();
  if (b === '' || a === '') return false;
  return a === b || a.startsWith(`${b} `) || b.startsWith(`${a} `);
}
