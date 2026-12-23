export type PageRange = { pages: number[]; error: null } | { pages: null; error: string };

/**
 * Reads page lists the way people write them: "1, 3-5, 8".
 * Anything that cannot be right is reported instead of being quietly ignored.
 */
export function parsePageRange(text: string, total?: number | null): PageRange {
  const pages = new Set<number>();
  for (const raw of text.split(/[,;]/)) {
    const part = raw.trim();
    if (!part) continue;
    const m = /^(\d+)(?:\s*[-–]\s*(\d+))?$/.exec(part);
    if (!m) return { pages: null, error: `"${part}" is not a page number or a range like 3-5.` };
    const from = Number(m[1]);
    const to = m[2] ? Number(m[2]) : from;
    if (from < 1) return { pages: null, error: 'Page numbers start at 1.' };
    if (to < from) return { pages: null, error: `"${part}" runs backwards. Try ${to}-${from}.` };
    if (total && to > total) {
      return { pages: null, error: `This PDF has ${total} page${total === 1 ? '' : 's'}, so there is no page ${from > total ? from : to}.` };
    }
    if (to - from > 20000) return { pages: null, error: 'That range is too long.' };
    for (let p = from; p <= to; p++) pages.add(p);
  }
  if (!pages.size) return { pages: null, error: 'Enter at least one page.' };
  return { pages: [...pages].sort((a, b) => a - b), error: null };
}
