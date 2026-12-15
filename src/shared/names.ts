/**
 * Cleans a display name read from Meet's page. Meet sometimes nests the
 * name twice (a visible label plus a copy for screen readers), so reading
 * the outer element gives "Mark ToddMark Todd". This undoes that.
 */
export function cleanName(raw: string | null | undefined): string {
  const name = (raw ?? '').replace(/\s+/g, ' ').trim();
  for (const sep of ['', ' ']) {
    const half = (name.length - sep.length) / 2;
    if (Number.isInteger(half) && half > 0) {
      const first = name.slice(0, half);
      if (name === first + sep + first) return first;
    }
  }
  return name;
}
