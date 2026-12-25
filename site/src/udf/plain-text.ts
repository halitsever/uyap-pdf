import type { Block, UdfDocument } from "./model.js";

function blockText(block: Block): string {
  if (block.type === "pageBreak") return "";
  if (block.type === "table") {
    return block.rows
      .map((row) => row.cells.map((cell) => cell.blocks.map(blockText).join(" ").replace(/\s+/g, " ").trim()).join("\t"))
      .join("\n");
  }
  const text = block.inlines.map((run) => (run.type === "text" ? run.text : run.type === "tab" ? "\t" : "")).join("");
  return block.list?.label ? `${block.list.label} ${text}` : text;
}

/** The body as text to paste elsewhere: one line per paragraph, table cells split by tabs. */
export function plainText(doc: UdfDocument): string {
  return doc.body
    .map(blockText)
    .join("\n")
    .replace(/[\u200b\ufffc]/g, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
