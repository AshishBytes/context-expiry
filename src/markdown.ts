/** A deliberately conservative Markdown subset; offsets refer to original text. */
export interface VisibleLine { text: string; line: number; offset: number }

/** Ranges of single-line inline code spans, honouring backslash-escaped openers. */
function codeRanges(text: string): {start: number; end: number}[] {
  const runs = [...text.matchAll(/`+/g)];
  const next: number[] = [];
  const nearest = new Map<number, number>();
  for (let i = runs.length - 1; i >= 0; i--) {
    next[i] = nearest.get(runs[i][0].length) ?? -1;
    nearest.set(runs[i][0].length, i);
  }
  const ranges: {start: number; end: number}[] = [];
  for (let i = 0; i < runs.length; i++) {
    const at = runs[i].index!;
    let before = at - 1;
    while (before >= 0 && text[before] === '\\') before--;
    if ((at - before - 1) % 2 || next[i] < 0) continue;
    const close = runs[next[i]];
    ranges.push({start: at, end: close.index! + close[0].length});
    i = next[i];
  }
  return ranges;
}

/**
 * Replace HTML comment text with spaces (length-preserving), carrying an open
 * comment across lines. `<!--` inside inline code is literal text, not a comment.
 */
function maskComments(text: string, state: {inComment: boolean}): string {
  const ranges = state.inComment ? [] : codeRanges(text);
  const chars = text.split('');
  const blank = (from: number, to: number) => { for (let k = from; k < to; k++) chars[k] = ' '; };
  let at = 0;
  while (at < text.length) {
    if (state.inComment) {
      const end = text.indexOf('-->', at);
      if (end < 0) { blank(at, text.length); break; }
      blank(at, end + 3);
      at = end + 3;
      state.inComment = false;
    } else {
      let start = text.indexOf('<!--', at);
      for (const range of ranges) {
        if (start >= 0 && start >= range.start && start < range.end) start = text.indexOf('<!--', range.end);
      }
      if (start < 0) break;
      at = start;
      state.inComment = true;
    }
  }
  return chars.join('');
}

/**
 * Index (0-based) of the line closing a leading YAML frontmatter block, or -1.
 * Cursor rule files (.mdc) start with `---` / description / globs / `---`; that
 * metadata is not an instruction and must not be linted as one.
 */
export function frontmatterEnd(content: string): number {
  const lines = content.split('\n', 202);
  if (lines[0].replace(/^\uFEFF/, '').replace(/\r$/, '') !== '---') return -1;
  for (let i = 1; i < lines.length && i <= 200; i++) {
    const text = lines[i].replace(/\r$/, '').trim();
    if (text === '---' || text === '...') return i;
  }
  return -1;
}

export function visibleLines(content: string): VisibleLine[] {
  let offset = 0;
  let fence: { marker: string; size: number } | undefined;
  const comments = {inComment: false};
  const output: VisibleLine[] = [];
  const metadataEnd = frontmatterEnd(content);
  content.split('\n').forEach((raw, i) => {
    let text = raw.replace(/\r$/, '');
    let lineOffset = offset;
    offset += raw.length + 1;
    if (i <= metadataEnd) return;
    // A leading UTF-8 BOM must not hide a fence on line 1; offsets stay source-relative.
    if (i === 0 && text.startsWith('\uFEFF')) { text = text.slice(1); lineOffset += 1; }
    const marker = text.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (fence) {
      if (marker && marker[1][0] === fence.marker && marker[1].length >= fence.size && !marker[2].trim()) fence = undefined;
      return;
    }
    // Comment syntax inside fenced or indented code is example text, never a comment.
    if (!comments.inComment && marker) { fence = {marker: marker[1][0], size: marker[1].length}; return; }
    if (!comments.inComment && /^(?: {4}|\t|\s*>)/.test(text)) return;
    const visible = maskComments(text, comments);
    if (visible.trim()) output.push({text: visible, line: i + 1, offset: lineOffset});
  });
  return output;
}
export interface InlineSpan { value: string; start: number; line: number }
export function inlineSpans(content: string): InlineSpan[] {
  return visibleLines(content).flatMap(({text, line, offset}) => {
    const spans: InlineSpan[] = [];
    const runs = [...text.matchAll(/`+/g)];
    // Precompute the next delimiter of each length to avoid quadratic scans.
    const next: number[] = [];
    const nearest = new Map<number, number>();
    for (let i = runs.length - 1; i >= 0; i--) {
      const length = runs[i][0].length;
      next[i] = nearest.get(length) ?? -1;
      nearest.set(length, i);
    }
    for (let i = 0; i < runs.length; i++) {
      const open = runs[i];
      const at = open.index!;
      let preceding = at - 1;
      while (preceding >= 0 && text[preceding] === '\\') preceding--;
      if ((at - preceding - 1) % 2) continue;
      const closeIndex = next[i];
      if (closeIndex < 0) continue;
      const close = runs[closeIndex];
      const start = at + open[0].length;
      const value = text.slice(start, close.index);
      if (open[0].length === 1 && value && !value.includes('`')) {
        spans.push({value, start: offset + start, line});
      }
      i = closeIndex;
    }
    return spans;
  });
}
