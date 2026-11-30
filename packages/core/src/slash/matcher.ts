import type { SlashCommand, SlashMatch } from "../types";

/**
 * Ranks slash commands for a query. Deterministic and allocation-light:
 * runs on every keystroke while the menu is open.
 *
 *   exact trigger  >  trigger prefix  >  title prefix  >  word prefix
 *   >  substring  >  keyword  >  fuzzy subsequence
 */
export function scoreSlashCommand(command: SlashCommand, rawQuery: string): number {
  const query = rawQuery.trim().toLowerCase();
  if (query === "") return 1;

  let best = 0;
  for (const trigger of command.triggers) {
    const t = trigger.toLowerCase().replace(/^\//, "");
    if (t === query) return 1000;
    if (t.startsWith(query)) best = Math.max(best, 800 - (t.length - query.length));
  }

  const title = command.title.toLowerCase();
  if (title.startsWith(query)) best = Math.max(best, 600);
  else if (title.split(/[\s-]+/).some((w) => w.startsWith(query))) best = Math.max(best, 500);
  else if (title.includes(query)) best = Math.max(best, 400);

  if (command.keywords?.some((k) => k.toLowerCase().startsWith(query))) best = Math.max(best, 300);

  if (best === 0) {
    const fuzzy = fuzzyScore(title, query);
    if (fuzzy > 0) best = 100 + fuzzy;
  }
  return best;
}

/** Subsequence match: rewards contiguous runs, penalizes gaps. 0 = no match. */
export function fuzzyScore(text: string, query: string): number {
  let ti = 0;
  let score = 0;
  let run = 0;
  for (const ch of query) {
    const found = text.indexOf(ch, ti);
    if (found < 0) return 0;
    run = found === ti ? run + 1 : 0;
    score += 1 + run * 2 - Math.min(found - ti, 5) * 0.5;
    ti = found + 1;
  }
  return Math.max(1, Math.round(score));
}

export function matchSlashCommands(commands: readonly SlashCommand[], query: string, limit?: number): SlashMatch[] {
  const matches: Array<SlashMatch & { index: number }> = [];
  commands.forEach((command, index) => {
    const score = scoreSlashCommand(command, query);
    if (score > 0) matches.push({ command, score, index });
  });
  // Relevance first; registration order breaks ties (so built-ins stay in their natural order).
  matches.sort((a, b) => b.score - a.score || a.index - b.index);
  // Keep groups contiguous: groups are ordered by their best match.
  const groupRank = new Map<string, number>();
  for (const m of matches) {
    const g = m.command.group ?? "";
    if (!groupRank.has(g)) groupRank.set(g, groupRank.size);
  }
  matches.sort(
    (a, b) =>
      groupRank.get(a.command.group ?? "")! - groupRank.get(b.command.group ?? "")! || b.score - a.score || a.index - b.index,
  );
  const max = limit ?? (query.trim() ? 12 : 60);
  return matches.slice(0, max).map(({ command, score }) => ({ command, score }));
}

/**
 * Detect an active slash query in the text before the caret.
 * Returns the query (without "/") or null. Requires "/" at line start or
 * after whitespace so URLs like "a/b" do not open the menu.
 */
export function detectSlashQuery(textBeforeCaret: string): string | null {
  const m = /(?:^|\s)\/([\p{L}\p{N}_-]{0,32})$/u.exec(textBeforeCaret);
  return m ? m[1]! : null;
}
