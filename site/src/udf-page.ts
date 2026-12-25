/** Drives the UDF to PDF and UDF viewer pages; the converter itself loads only once a file is chosen. */
import "./style.css";

type Mode = "convert" | "view";

const STRINGS = {
  tr: {
    stepLabel: (n: number) => `Adım ${n} / 3`,
    docType: "Belge türü",
    docTypeValue: "UYAP belgesi (.udf), bir ya da daha fazla dosya",
    docFile: "UDF dosyası",
    dropTitle: "UDF dosyanızı buraya bırakın",
    dropHint: "veya tıklayıp bilgisayarınızdan seçin",
    fileName: "Dosya adı",
    size: "Boyut",
    pages: "Sayfa sayısı",
    reading: "Belge okunuyor.",
    building: "PDF oluşturuluyor.",
    previewing: "Önizleme hazırlanıyor.",
    convertDoneTitle: "PDF hazır",
    convertDoneSub: "Aşağıda sayfaları görebilir, PDF dosyasını indirebilirsiniz.",
    viewDoneTitle: "Belge açıldı",
    viewDoneSub: "Sayfalar aşağıda. İsterseniz PDF olarak da indirebilirsiniz.",
    downloadConvert: "PDF dosyasını indir",
    downloadView: "PDF olarak indir",
    another: "Başka dosya aç",
    copyText: "Metni kopyala",
    copied: "Metin kopyalandı",
    copyFailed: "Kopyalanamadı",
    showFile: "Göster",
    shownFile: "Açık",
    fileList: "Seçtiğiniz dosyalar",
    retry: "Tekrar dene",
    signed: "Bu UDF e-imzalı. İmza PDF'ye taşınmaz ve PDF resmî bir suret değildir. UYAP işlemleri için asıl UDF dosyasını saklayın.",
    unknown: "Belgede tanınmayan bazı öğeler var. Metinleri gösterildi, görünümleri asıl belgeden farklı olabilir.",
    isPdf: "Bu bir PDF dosyası. PDF'yi UDF'ye çevirmek için",
    isPdfLink: "PDF UDF çevirme sayfasını kullanın.",
    notUdf: "Seçilen dosya bir UDF belgesi değil. Lütfen .udf uzantılı bir dosya seçin.",
    failed: "Belge açılamadı. Dosya bozuk olabilir, lütfen tekrar deneyin.",
    pageLabel: (n: number, total: number) => `Sayfa ${n} / ${total}`,
    batchStatus: (name: string, n: number, total: number) => `${name} çevriliyor (${n} / ${total}).`,
    batchTitle: (n: number) => `${n} PDF hazır`,
    batchSub: "Tek tek ya da hepsini birlikte indirebilirsiniz.",
    batchFailed: "Çevrilemedi. UDF belgesi değil ya da dosya bozuk.",
    batchSigned: "E-imzalı UDF'ler var. İmza PDF'ye taşınmaz, UYAP işlemleri için asıl UDF dosyalarını saklayın.",
    downloadAll: "Hepsini indir (ZIP)",
    downloadOne: "İndir",
    pdfHome: "/uyap-pdf/",
  },
  en: {
    stepLabel: (n: number) => `Step ${n} / 3`,
    docType: "Document type",
    docTypeValue: "UYAP document (.udf), one or more files",
    docFile: "UDF file",
    dropTitle: "Drop your UDF file here",
    dropHint: "or click to choose from your computer",
    fileName: "File name",
    size: "Size",
    pages: "Pages",
    reading: "Reading the document.",
    building: "Building the PDF.",
    previewing: "Preparing the preview.",
    convertDoneTitle: "PDF ready",
    convertDoneSub: "The pages are shown below. Download the PDF when you are ready.",
    viewDoneTitle: "Document opened",
    viewDoneSub: "The pages are shown below. You can also download them as a PDF.",
    downloadConvert: "Download PDF",
    downloadView: "Download as PDF",
    another: "Open another file",
    copyText: "Copy the text",
    copied: "Text copied",
    copyFailed: "Could not copy",
    showFile: "Show",
    shownFile: "Open",
    fileList: "Your files",
    retry: "Try again",
    signed: "This UDF is e-signed. The signature is not carried into the PDF and the PDF is not an official copy. Keep the original UDF for UYAP.",
    unknown: "The document has some elements this tool does not know. Their text is shown, but they may look different from the original.",
    isPdf: "This is a PDF file. To turn a PDF into UDF, use the",
    isPdfLink: "PDF to UDF converter.",
    notUdf: "The selected file is not a UDF document. Please choose a .udf file.",
    failed: "The document could not be opened. The file may be corrupted, please try again.",
    pageLabel: (n: number, total: number) => `Page ${n} / ${total}`,
    batchStatus: (name: string, n: number, total: number) => `Converting ${name} (${n} / ${total}).`,
    batchTitle: (n: number) => `${n} PDF files ready`,
    batchSub: "Download them one by one or all together.",
    batchFailed: "Could not be converted. It is not a UDF document or the file is corrupted.",
    batchSigned: "Some of these UDF files are e-signed. The signature is not carried into the PDF, keep the original UDF files for UYAP.",
    downloadAll: "Download all (ZIP)",
    downloadOne: "Download",
    pdfHome: "/uyap-pdf/en/",
  },
};

const lang = document.documentElement.lang === "en" ? "en" : "tr";
const t = STRINGS[lang];
const mode: Mode = document.body.dataset.udfMode === "view" ? "view" : "convert";

const panelState = document.getElementById("panel-state")!;
const stepLabel = document.getElementById("step-label")!;
const previewEl = document.getElementById("udf-preview")!;

let activeBlobUrl: string | null = null;
let batchUrls: string[] = [];
let activePreview: { destroy(): Promise<void> } | null = null;
let runId = 0;
/** Files picked together on the viewer page, so the reader can move between them. */
let viewFiles: File[] = [];

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
}

function formatSize(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return mb < 1 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${mb.toFixed(1)} MB`;
}

function setStep(n: number): void {
  stepLabel.textContent = t.stepLabel(n);
}

function detailTable(rows: [string, string][]): string {
  const body = rows.map(([k, v]) => `<tr><td>${k}</td><td>${escapeHtml(v)}</td></tr>`).join("");
  return `<table class="detail-table"><tbody>${body}</tbody></table>`;
}

async function reset(): Promise<void> {
  runId++;
  if (activePreview) await activePreview.destroy().catch(() => undefined);
  activePreview = null;
  if (activeBlobUrl) URL.revokeObjectURL(activeBlobUrl);
  activeBlobUrl = null;
  batchUrls.forEach((url) => URL.revokeObjectURL(url));
  batchUrls = [];
  previewEl.replaceChildren();
  previewEl.hidden = true;
}

function renderIdle(): void {
  void reset();
  viewFiles = [];
  setStep(1);
  panelState.innerHTML = `
    <div class="form-row">
      <span class="form-label">${t.docType} <span class="req" aria-hidden="true">*</span></span>
      <span class="form-value">${t.docTypeValue}</span>
    </div>
    <div class="form-row">
      <span class="form-label">${t.docFile} <span class="req" aria-hidden="true">*</span></span>
      <label class="dropzone" id="dropzone">
        <span class="pdf-icon" aria-hidden="true"><i></i><i></i><i></i><span class="tag">UDF</span></span>
        <span class="dropzone-title">${t.dropTitle}</span>
        <span class="dropzone-hint">${t.dropHint}</span>
        <input type="file" id="file-input" accept=".udf" aria-required="true" multiple hidden />
      </label>
    </div>`;
  wireDropzone();
}

function renderWorking(file: File, status: string): void {
  setStep(2);
  panelState.innerHTML = `
    ${detailTable([
      [t.fileName, file.name],
      [t.size, formatSize(file.size)],
    ])}
    <div class="actions"><span class="status-text" id="status-text" role="status">${escapeHtml(status)}</span></div>`;
}

function setStatus(text: string): void {
  const el = document.getElementById("status-text");
  if (el) el.textContent = text;
}

/** The switcher under an opened document; empty unless several files were picked. */
function fileList(current: File): string {
  if (viewFiles.length < 2) return "";
  const rows = viewFiles
    .map((f, i) => {
      const name = escapeHtml(f.name);
      const action = f === current ? `<strong>${t.shownFile}</strong>` : `<button class="btn-small" type="button" data-view="${i}" aria-label="${name}: ${t.showFile}">${t.showFile}</button>`;
      return `<tr><td colspan="2"><span class="image-row"><span class="image-name">${name}</span>${action}</span></td></tr>`;
    })
    .join("");
  return `<div class="view-files" id="view-files"><table class="detail-table" aria-label="${t.fileList}"><tbody>${rows}</tbody></table></div>`;
}

function wireFileList(): void {
  panelState.querySelectorAll<HTMLButtonElement>("[data-view]").forEach((button) => {
    button.addEventListener("click", () => void open(viewFiles[Number(button.dataset.view)]));
  });
}

function wireCopy(text: string): void {
  const button = document.getElementById("copy-text");
  button?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = t.copied;
    } catch {
      button.textContent = t.copyFailed;
    }
    setTimeout(() => (button.textContent = t.copyText), 2500);
  });
}

function renderError(html: string, file?: File): void {
  void reset();
  setStep(1);
  panelState.innerHTML = `
    <div class="notice error"><span class="notice-dot" aria-hidden="true">!</span><span>${html}</span></div>
    ${file ? fileList(file) : ""}
    <div class="actions"><button class="btn-primary" id="retry" type="button">${t.retry}</button></div>`;
  wireFileList();
  document.getElementById("retry")!.addEventListener("click", renderIdle);
}

function renderDone(file: File, pdfName: string, pageCount: number, signed: boolean, hasUnknown: boolean, text: string): void {
  setStep(3);
  const notes = [signed && t.signed, hasUnknown && t.unknown]
    .filter(Boolean)
    .map((text) => `<div class="notice"><span class="notice-dot" aria-hidden="true">i</span><span>${text}</span></div>`)
    .join("");
  panelState.innerHTML = `
    <div class="notice success">
      <span class="notice-dot" aria-hidden="true">✓</span>
      <span>
        <strong>${mode === "view" ? t.viewDoneTitle : t.convertDoneTitle}</strong>
        <span class="sub">${mode === "view" ? t.viewDoneSub : t.convertDoneSub}</span>
      </span>
    </div>
    ${notes}
    ${detailTable([
      [t.fileName, file.name],
      [t.pages, String(pageCount)],
    ])}
    ${fileList(file)}
    <div class="actions">
      <a class="${mode === "view" ? "btn-secondary" : "btn-download"}" id="download" href="${activeBlobUrl}" download="${escapeHtml(pdfName)}">${mode === "view" ? t.downloadView : t.downloadConvert}</a>
      ${mode === "view" && text ? `<button class="btn-secondary" id="copy-text" type="button">${t.copyText}</button>` : ""}
      <button class="btn-secondary" id="again" type="button">${t.another}</button>
    </div>`;
  document.getElementById("again")!.addEventListener("click", renderIdle);
  wireFileList();
  wireCopy(text);
}

async function open(file: File | undefined | null): Promise<void> {
  if (!file) return;
  await reset();
  const run = runId;
  if (/\.pdf$/i.test(file.name) || file.type === "application/pdf") {
    renderError(`${t.isPdf} <a href="${t.pdfHome}">${t.isPdfLink}</a>`, file);
    return;
  }
  renderWorking(file, t.reading);
  try {
    const [{ convertUdf, showPreview, plainText }, data] = await Promise.all([import("./udf/browser.js"), file.arrayBuffer()]);
    if (run !== runId) return;
    setStatus(t.building);
    const { doc, pdf } = await convertUdf(data);
    if (run !== runId) return;
    setStatus(t.previewing);
    activeBlobUrl = URL.createObjectURL(new Blob([pdf.slice().buffer], { type: "application/pdf" }));
    previewEl.hidden = false;
    const preview = await showPreview(pdf, previewEl, t.pageLabel);
    if (run !== runId) {
      await preview.destroy();
      return;
    }
    activePreview = preview;
    const pdfName = file.name.replace(/\.udf$/i, "") + ".pdf";
    renderDone(file, pdfName, preview.pageCount, doc.signed, doc.unknownElements.length > 0, plainText(doc));
  } catch (e) {
    if (run !== runId) return;
    console.error("[udf]", e);
    const code = (e as { code?: string }).code;
    renderError(code === "not-zip" || code === "no-content" ? t.notUdf : t.failed, file);
  }
}

/** Several files to convert: a list of downloads instead of a preview. One bad file does not stop the others. */
async function openAll(files: File[]): Promise<void> {
  if (mode === "view") {
    if (!files.length) return;
    viewFiles = files;
    return open(files[0]);
  }
  if (files.length < 2) return open(files[0]);
  await reset();
  const run = runId;
  const [{ convertUdf }, { zipFiles }] = await Promise.all([import("./udf/browser.js"), import("./zip.js")]);
  const results: { source: string; name: string; pdf: Uint8Array | null; signed: boolean }[] = [];
  const used = new Set<string>();
  for (const [i, file] of files.entries()) {
    renderWorking(file, t.batchStatus(file.name, i + 1, files.length));
    const base = file.name.replace(/\.udf$/i, "");
    let name = `${base}.pdf`;
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} (${n}).pdf`;
    try {
      const { doc, pdf } = await convertUdf(await file.arrayBuffer());
      used.add(name.toLowerCase());
      results.push({ source: file.name, name, pdf, signed: doc.signed });
    } catch (e) {
      console.error("[udf]", file.name, e);
      results.push({ source: file.name, name, pdf: null, signed: false });
    }
    if (run !== runId) return;
  }
  const ready = results.flatMap((r) => (r.pdf ? [{ name: r.name, data: r.pdf }] : []));
  if (!ready.length) {
    renderError(t.notUdf);
    return;
  }
  const zipUrl = URL.createObjectURL(await zipFiles(ready));
  batchUrls.push(zipUrl);
  setStep(3);
  const rows = results
    .map((r) => {
      if (!r.pdf) return `<tr><td>${escapeHtml(r.source)}</td><td>${t.batchFailed}</td></tr>`;
      const url = URL.createObjectURL(new Blob([r.pdf.slice().buffer], { type: "application/pdf" }));
      batchUrls.push(url);
      const name = escapeHtml(r.name);
      return `<tr><td>${escapeHtml(r.source)}</td><td><span class="image-row"><span class="image-name">${name} (${formatSize(r.pdf.byteLength)})</span><a class="btn-small" href="${url}" download="${name}" aria-label="${name}: ${t.downloadOne}">${t.downloadOne}</a></span></td></tr>`;
    })
    .join("");
  panelState.innerHTML = `
    <div class="notice success">
      <span class="notice-dot" aria-hidden="true">✓</span>
      <span><strong>${t.batchTitle(ready.length)}</strong><span class="sub">${t.batchSub}</span></span>
    </div>
    ${results.some((r) => r.signed) ? `<div class="notice"><span class="notice-dot" aria-hidden="true">i</span><span>${t.batchSigned}</span></div>` : ""}
    <table class="detail-table"><tbody>${rows}</tbody></table>
    <div class="actions">
      <a class="btn-download" id="download" href="${zipUrl}" download="pdf.zip">${t.downloadAll}</a>
      <button class="btn-secondary" id="again" type="button">${t.another}</button>
    </div>`;
  document.getElementById("again")!.addEventListener("click", renderIdle);
}

function wireDropzone(): void {
  const zone = document.getElementById("dropzone");
  const input = document.getElementById("file-input") as HTMLInputElement | null;
  if (!zone || !input) return;
  input.addEventListener("change", () => {
    const picked = [...(input.files ?? [])];
    input.value = "";
    void openAll(picked);
  });
  zone.addEventListener("dragover", (e) => {
    e.preventDefault();
    zone.classList.add("dragover");
  });
  zone.addEventListener("dragleave", () => zone.classList.remove("dragover"));
  zone.addEventListener("drop", (e) => {
    e.preventDefault();
    zone.classList.remove("dragover");
    void openAll([...(e.dataTransfer?.files ?? [])]);
  });
}

// The idle state ships in the static HTML; wire it up on load.
wireDropzone();
