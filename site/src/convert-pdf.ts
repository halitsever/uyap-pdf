import * as pdfjs from "pdfjs-dist";
import type { TextItem as PdfTextItem } from "pdfjs-dist/types/src/display/api.js";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { mergeDocuments, pagesToDocument, type TextItem, type TextPage, type TextUdf } from "./pdf-text.js";
import { RASTERIZE_DPI, pagesToUdf, type PageImage } from "./udf-build.js";
import { writeUdf } from "./udf/udf-write.js";

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

/** Copied out of pdfjs-dist by the pdfjs-assets plugin in vite.config.ts. */
const PDFJS_ASSETS = `${import.meta.env.BASE_URL}pdfjs/`;

export type PdfMode = "image" | "text";

export interface PdfInput {
  name: string;
  data: ArrayBuffer;
}

export interface UdfOutput {
  name: string;
  udf: Uint8Array;
  /** Pages without text that text mode had to leave out, per source file. */
  skipped: { name: string; pages: number[] }[];
}

type OnPage = (file: string, n: number, total: number) => void;

/** Names the file a problem belongs to, since several can be converted at once. */
export class PdfFileError extends Error {
  readonly fileName: string;
  readonly reason: "password" | "no-text" | "unreadable";
  constructor(fileName: string, reason: PdfFileError["reason"], cause?: unknown) {
    super(`${reason}: ${fileName}`, { cause });
    this.name = "PdfFileError";
    this.fileName = fileName;
    this.reason = reason;
  }
}

/** JPEG is far smaller for scans, while PNG keeps typed text sharper and usually as small. */
function encodePage(canvas: HTMLCanvasElement): string {
  const png = canvas.toDataURL("image/png");
  const jpeg = canvas.toDataURL("image/jpeg", 0.9);
  return jpeg.length < png.length * 0.6 ? jpeg : png;
}

async function pageImage(page: pdfjs.PDFPageProxy): Promise<PageImage> {
  const viewport = page.getViewport({ scale: RASTERIZE_DPI / 72 });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  // pdf.js would pick an opaque context, on which Chrome draws text with colored subpixel fringes.
  const canvasContext = canvas.getContext("2d")!;
  await page.render({ canvas: null, canvasContext, viewport, background: "#ffffff" }).promise;
  return { dataUri: encodePage(canvas), widthPx: canvas.width, heightPx: canvas.height };
}

async function pageText(page: pdfjs.PDFPageProxy): Promise<TextPage> {
  const viewport = page.getViewport({ scale: 1 });
  // Font names, which tell bold from regular, are only known once the operators are loaded.
  await page.getOperatorList();
  const content = await page.getTextContent();
  const items: TextItem[] = [];
  for (const item of content.items as PdfTextItem[]) {
    if (!item.str) continue;
    const [a, b, , , x, y] = pdfjs.Util.transform(viewport.transform, item.transform) as number[];
    // Rotated text is a stamp or a margin note and would scramble the lines.
    if (Math.abs(b) > Math.abs(a) * 0.05) continue;
    const font = page.commonObjs.has(item.fontName) ? (page.commonObjs.get(item.fontName) as { name?: string }) : null;
    items.push({
      text: item.str,
      x,
      y,
      width: item.width,
      size: Math.hypot(item.transform[2], item.transform[3]),
      fontName: font?.name ?? "",
    });
  }
  return { width: viewport.width, height: viewport.height, items };
}

async function readPages<T>(
  input: PdfInput,
  read: (page: pdfjs.PDFPageProxy) => Promise<T>,
  onPage: OnPage,
): Promise<T[]> {
  // The worker fetches these itself only when all of them are set, and CMYK color management needs that.
  const loadingTask = pdfjs.getDocument({
    data: input.data,
    cMapUrl: `${PDFJS_ASSETS}cmaps/`,
    iccUrl: `${PDFJS_ASSETS}iccs/`,
    standardFontDataUrl: `${PDFJS_ASSETS}standard_fonts/`,
    wasmUrl: `${PDFJS_ASSETS}wasm/`,
    // Without this pdf.js keeps font names to itself, and text mode reads bold and italic from them.
    fontExtraProperties: true,
  });
  try {
    const doc = await loadingTask.promise;
    const pages: T[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      onPage(input.name, n, doc.numPages);
      const page = await doc.getPage(n);
      pages.push(await read(page));
      page.cleanup();
    }
    return pages;
  } catch (e) {
    throw new PdfFileError(input.name, (e as Error).name === "PasswordException" ? "password" : "unreadable", e);
  } finally {
    await loadingTask.destroy();
  }
}

const udfName = (pdfName: string) => `${pdfName.replace(/\.pdf$/i, "")}.udf`;

function uniqueNames(outputs: UdfOutput[]): UdfOutput[] {
  const seen = new Map<string, number>();
  return outputs.map((o) => {
    const count = (seen.get(o.name.toLowerCase()) ?? 0) + 1;
    seen.set(o.name.toLowerCase(), count);
    return count === 1 ? o : { ...o, name: o.name.replace(/\.udf$/, ` (${count}).udf`) };
  });
}

/** One UDF per PDF, or a single UDF holding them all in order. Loaded lazily from main.ts. */
export async function pdfsToUdf(inputs: PdfInput[], mode: PdfMode, merge: boolean, onPage: OnPage): Promise<UdfOutput[]> {
  if (mode === "image") {
    if (merge) {
      const pages: PageImage[] = [];
      for (const input of inputs) pages.push(...(await readPages(input, pageImage, onPage)));
      return [{ name: udfName(inputs[0].name), udf: await pagesToUdf(pages), skipped: [] }];
    }
    const outputs: UdfOutput[] = [];
    for (const input of inputs) {
      const udf = await pagesToUdf(await readPages(input, pageImage, onPage));
      outputs.push({ name: udfName(input.name), udf, skipped: [] });
    }
    return uniqueNames(outputs);
  }

  const results: (TextUdf & { name: string })[] = [];
  for (const input of inputs) {
    const result = pagesToDocument(await readPages(input, pageText, onPage));
    if (!result) throw new PdfFileError(input.name, "no-text");
    results.push({ ...result, name: input.name });
  }
  const skipped = results.filter((r) => r.emptyPages.length).map((r) => ({ name: r.name, pages: r.emptyPages }));
  if (merge) return [{ name: udfName(inputs[0].name), udf: await writeUdf(mergeDocuments(results.map((r) => r.doc))), skipped }];
  const outputs = await Promise.all(
    results.map(async (r) => ({ name: udfName(r.name), udf: await writeUdf(r.doc), skipped: skipped.filter((s) => s.name === r.name) })),
  );
  return uniqueNames(outputs);
}
