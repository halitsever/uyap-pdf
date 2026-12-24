/** Rebuilds paragraphs from the loose text items of a PDF page, so the UDF can hold editable text. */
import type { Alignment, Block, Inline, Paragraph, RunStyle, UdfDocument } from "./udf/model.js";

export interface TextItem {
  text: string;
  /** Left edge and baseline in points, measured from the top left corner. */
  x: number;
  y: number;
  width: number;
  size: number;
  fontName: string;
}

export interface TextPage {
  width: number;
  height: number;
  items: TextItem[];
}

interface Line {
  y: number;
  left: number;
  right: number;
  size: number;
  runs: Inline[];
  text: string;
  bold: boolean;
}

const LIST_START = /^(?:[-–•▪●*]|\d{1,3}[.)]|[a-zçğıöşü][.)])\s/i;
const PAGE_NUMBER = /^(?:[-–]\s*)?(?:sayfa\s*)?\d{1,4}(?:\s*[/-]\s*\d{1,4})?(?:\s*[-–])?$/i;

export function styleFor(fontName: string, size: number): RunStyle {
  const name = fontName.replace(/^[A-Z]{6}\+/, "");
  const font = /courier|mono|consol/i.test(name)
    ? "Courier New"
    : /arial|helvet|calibri|carlito|verdana|tahoma|segoe|roboto|sans/i.test(name)
      ? "Arial"
      : "Times New Roman";
  return {
    font,
    size: Math.round(size * 2) / 2,
    bold: /bold|black|heavy|demi/i.test(name),
    italic: /italic|oblique/i.test(name),
    underline: false,
    strike: false,
    superscript: false,
    subscript: false,
    color: null,
    background: null,
  };
}

const sameStyle = (a: RunStyle, b: RunStyle) =>
  a.font === b.font && a.size === b.size && a.bold === b.bold && a.italic === b.italic;

function pushText(runs: Inline[], text: string, style: RunStyle): void {
  const last = runs.at(-1);
  if (last?.type === "text" && sameStyle(last.style, style)) last.text += text;
  else runs.push({ type: "text", text, style });
}

function buildLine(items: TextItem[]): Line {
  items.sort((a, b) => a.x - b.x);
  const runs: Inline[] = [];
  let text = "";
  let end = items[0].x;
  for (const item of items) {
    const style = styleFor(item.fontName, item.size);
    const gap = item.x - end;
    if (text && gap > item.size * 2.5) {
      runs.push({ type: "tab", style });
      text += "\t";
    } else if (text && gap > item.size * 0.2 && !/\s$/.test(text) && !/^\s/.test(item.text)) {
      pushText(runs, " ", style);
      text += " ";
    }
    pushText(runs, item.text, style);
    text += item.text;
    end = item.x + item.width;
  }
  const chars = runs.filter((r) => r.type === "text");
  return {
    y: items[0].y,
    left: items[0].x,
    right: end,
    size: Math.max(...items.map((i) => i.size)),
    runs,
    text: text.trim(),
    bold: chars.every((r) => r.type === "text" && (r.style.bold || !r.text.trim())),
  };
}

export function toLines(page: TextPage): Line[] {
  const items = page.items.filter((i) => i.text.trim() && i.size > 0).sort((a, b) => a.y - b.y || a.x - b.x);
  const groups: TextItem[][] = [];
  for (const item of items) {
    const group = groups.at(-1);
    if (group && Math.abs(group[0].y - item.y) < Math.max(group[0].size, item.size) * 0.4) group.push(item);
    else groups.push([item]);
  }
  const lines = groups.map(buildLine);
  // Page numbers would end up in the middle of the text once the pages flow together.
  const atEdge = (line: Line) => line.y < page.height * 0.07 || line.y > page.height * 0.92;
  return lines.filter((line) => !(atEdge(line) && PAGE_NUMBER.test(line.text)));
}

function alignOf(line: Line, left: number, right: number): Alignment {
  const width = right - left;
  const before = line.left - left;
  const after = right - line.right;
  if (before > width * 0.06 && Math.abs(before - after) < width * 0.04) return "center";
  if (before > width * 0.4 && after < width * 0.03) return "right";
  return "left";
}

function joinLine(paragraph: Paragraph, line: Line): void {
  const last = paragraph.inlines.at(-1);
  const first = line.runs[0];
  const hyphen = last?.type === "text" && /\p{L}{2,}-$/u.test(last.text) && first.type === "text" && /^\p{Ll}/u.test(first.text);
  if (hyphen && last.type === "text") last.text = last.text.slice(0, -1);
  else if (last?.type === "text") last.text = `${last.text.trimEnd()} `;
  for (const run of line.runs) {
    if (run.type === "text") pushText(paragraph.inlines, run.text, run.style);
    else paragraph.inlines.push(run);
  }
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
}

/** Tabbed lines are table rows or side by side signatures, which must stay on lines of their own. */
const isTabbed = (line: Line) => line.runs.some((r) => r.type === "tab");

export function toParagraphs(page: TextPage): Paragraph[] {
  const lines = toLines(page);
  if (!lines.length) return [];
  const left = Math.min(...lines.map((l) => l.left));
  const right = Math.max(...lines.map((l) => l.right));
  const width = right - left;
  const pitch = median(lines.slice(1).map((l, i) => (l.y - lines[i].y) / l.size).filter((r) => r < 2.2)) || 1.2;

  const out: Paragraph[] = [];
  let members: Line[] = [];
  const finish = () => {
    const paragraph = out.at(-1);
    if (paragraph && members.length > 1 && paragraph.align === "left") {
      const full = members.slice(0, -1).every((l) => right - l.right < width * 0.015);
      if (full) paragraph.align = "justify";
    }
  };

  lines.forEach((line, i) => {
    const previous = lines[i - 1];
    const align = alignOf(line, left, right);
    const gap = previous ? line.y - previous.y : 0;
    const current = out.at(-1);
    const indented = members.length > 0 && line.left - Math.min(...members.map((m) => m.left)) > line.size * 0.8;
    const continues =
      previous &&
      current &&
      gap < line.size * pitch * 1.35 &&
      Math.abs(line.size - previous.size) < 0.6 &&
      line.bold === previous.bold &&
      !isTabbed(line) &&
      !isTabbed(previous) &&
      !LIST_START.test(line.text) &&
      (align === "center"
        ? current.align === "center" && previous.right - previous.left > width * 0.6
        : current.align === "left" && !indented && right - previous.right < width * 0.15);
    if (continues) {
      joinLine(current, line);
      members.push(line);
      return;
    }
    finish();
    const extra = previous ? gap - line.size * pitch : 0;
    const offset = line.left - left;
    const next = lines[i + 1];
    // A first line further right than the next one is a paragraph indent, not a block indent.
    const firstLineOnly = align === "left" && next && !isTabbed(line) && offset > 8 && line.left - next.left > 8 && right - line.right < width * 0.15;
    out.push({
      type: "paragraph",
      align,
      leftIndent: align === "left" && !firstLineOnly && offset > 4 ? Math.round(offset) : 0,
      rightIndent: 0,
      firstLineIndent: firstLineOnly ? Math.round(offset) : 0,
      lineSpacing: 0,
      spaceAbove: extra > line.size * 0.3 ? Math.min(48, Math.round(extra)) : 0,
      spaceBelow: 0,
      tabStops: null,
      list: null,
      inlines: line.runs.map((run) => ({ ...run })),
      markStyle: styleFor("", line.size),
    });
    members = [line];
  });
  finish();
  return out;
}

const plainText = (p: Paragraph) => p.inlines.map((i) => (i.type === "text" ? i.text : " ")).join("");

/** Joins a sentence that runs over a page break back into one paragraph. */
function flow(pages: Paragraph[][]): Block[] {
  const blocks: Paragraph[] = [];
  for (const page of pages) {
    const last = blocks.at(-1);
    const [first, ...rest] = page;
    if (!first) continue;
    const open = last && (last.align === "left" || last.align === "justify") && !/[.!?:;]\s*$/.test(plainText(last));
    if (last && open && /^\p{Ll}/u.test(plainText(first)) && !LIST_START.test(plainText(first))) {
      const tail = last.inlines.at(-1);
      if (tail?.type === "text") tail.text = `${tail.text.trimEnd()} `;
      last.inlines.push(...first.inlines);
      blocks.push(...rest);
    } else blocks.push(first, ...rest);
  }
  return blocks;
}

const clamp = (value: number, min: number, max: number) => Math.round(Math.min(max, Math.max(min, value)));

export interface TextUdf {
  doc: UdfDocument;
  /** 1-based pages that hold no text, such as scans. */
  emptyPages: number[];
}

/** Null when no page has any text at all. */
export function pagesToDocument(pages: TextPage[]): TextUdf | null {
  const built = pages.map(toParagraphs);
  if (built.every((p) => p.length === 0)) return null;
  const { width, height } = pages[0];
  const lines = pages.flatMap(toLines);
  const left = Math.min(...lines.map((l) => l.left));
  const right = Math.max(...lines.map((l) => l.right));
  return {
    doc: {
      formatId: "1.8",
      page: {
        mediaSizeName: "1",
        width: Math.min(width, height),
        height: Math.max(width, height),
        landscape: width > height,
        marginLeft: clamp(left, 28, 85),
        marginRight: clamp(width - right, 28, 85),
        marginTop: 56,
        marginBottom: 56,
        headerOffset: 20,
        footerOffset: 20,
      },
      header: null,
      footer: null,
      body: flow(built),
      background: null,
      text: "",
      extraFiles: [],
      signed: false,
      unknownElements: [],
    },
    emptyPages: built.flatMap((p, i) => (p.length ? [] : [i + 1])),
  };
}

/** Puts several documents after each other, each starting on a new page. */
export function mergeDocuments(docs: UdfDocument[]): UdfDocument {
  return { ...docs[0], body: docs.flatMap((d, i): Block[] => (i ? [{ type: "pageBreak" }, ...d.body] : d.body)) };
}
