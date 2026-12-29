import type { PdfFileError, PdfMode, UdfOutput } from "./convert-pdf.js";
import "./style.css";

const STRINGS = {
  tr: {
    stepLabel: (n: number) => `Adım ${n} / 3`,
    docType: "Belge türü",
    docTypeValue: "PDF, bir ya da daha fazla dosya. UDF, Word (.docx) ve JPG de seçebilirsiniz",
    docFile: "Evrak dosyası",
    dropTitle: "PDF dosyalarınızı buraya bırakın",
    dropHint: "veya tıklayıp bilgisayarınızdan seçin",
    accept: ".pdf,.docx,.udf,image/*",
    file: (n: number) => `Dosya ${n}`,
    remove: "Çıkar",
    removeLabel: (name: string) => `${name} dosyasını çıkar`,
    up: "Yukarı",
    upLabel: (name: string) => `${name} dosyasını yukarı taşı`,
    add: "PDF ekle",
    modeTitle: "UDF nasıl olsun?",
    modeImage: "Görünümü koru",
    modeImageHint: "Sayfalar görüntü olarak eklenir, yazı değiştirilemez. Taranmış PDF için bunu seçin.",
    modeText: "Düzenlenebilir metin",
    modeTextHint: "Yazılar UYAP Editör'de değiştirilebilir. Resim ve tablo çizgileri aktarılmaz.",
    merge: "Hepsini tek UDF dosyasında birleştir",
    downloadAll: "Hepsini indir (ZIP)",
    downloadOne: "İndir",
    checkText: "Metni ve satır düzenini UYAP Doküman Editörü'nde kontrol edin, gerekirse düzeltin.",
    skippedPages: (name: string, pages: string) => `${name}: ${pages}. sayfada yazı bulunamadı, bu sayfalar UDF'ye eklenmedi. Tamamı gerekiyorsa "Görünümü koru" seçeneğiyle çevirin.`,
    skippedFiles: (n: number) => `${n} dosya PDF olmadığı için eklenmedi.`,
    back: "Listeye dön",
    convert: "UDF'ye çevir",
    cancel: "Vazgeç",
    readyStatus: "Dönüşüm cihazınızda yapılır.",
    working: "Sayfalar işleniyor.",
    workingPage: (name: string, n: number, total: number) => `${name}: sayfa ${n} / ${total} işleniyor.`,
    doneTitle: "İşlem tamamlandı",
    doneSub: "Belgeniz UYAP Doküman Editörü ile uyumlu UDF formatında oluşturuldu.",
    outLabel: "Oluşan belge",
    download: "UDF dosyasını indir",
    newConversion: "Yeni dönüşüm",
    retry: "Tekrar dene",
    notPdf: "Seçilen dosya PDF değil. Lütfen .pdf uzantılı bir dosya seçin.",
    password: (name: string) => `${name} parola korumalı. Önce korumayı kaldırıp tekrar deneyin.`,
    noText: (name: string) => `${name} içinde yazı bulunamadı. Taranmış bir PDF olabilir, "Görünümü koru" seçeneğiyle çevirin.`,
    unreadable: (name: string) => `${name} açılamadı. Dosya bozuk olabilir.`,
    failed: "Dönüşüm başarısız oldu. Dosya bozuk olabilir, lütfen tekrar deneyin.",
  },
  en: {
    stepLabel: (n: number) => `Step ${n} / 3`,
    docType: "Document type",
    docTypeValue: "PDF (.pdf), one or more files",
    docFile: "Document file",
    dropTitle: "Drop your PDF files here",
    dropHint: "or click to choose from your computer",
    accept: "application/pdf,.pdf",
    file: (n: number) => `File ${n}`,
    remove: "Remove",
    removeLabel: (name: string) => `Remove ${name}`,
    up: "Up",
    upLabel: (name: string) => `Move ${name} up`,
    add: "Add PDF",
    modeTitle: "What kind of UDF?",
    modeImage: "Keep the look",
    modeImageHint: "Pages are added as images and the text cannot be changed. Choose this for scanned PDFs.",
    modeText: "Editable text",
    modeTextHint: "The text can be changed in the UYAP editor. Images and table lines are left out.",
    merge: "Merge all into one UDF file",
    downloadAll: "Download all (ZIP)",
    downloadOne: "Download",
    checkText: "Check the text and line layout in the UYAP Document Editor and correct it where needed.",
    skippedPages: (name: string, pages: string) => `${name}: no text was found on page ${pages}, so it is missing from the UDF. Use "Keep the look" if you need every page.`,
    skippedFiles: (n: number) => `${n} file(s) were not added because they are not PDFs.`,
    back: "Back to the list",
    convert: "Convert to UDF",
    cancel: "Cancel",
    readyStatus: "Conversion happens on your device.",
    working: "Processing pages.",
    workingPage: (name: string, n: number, total: number) => `${name}: processing page ${n} / ${total}.`,
    doneTitle: "Conversion complete",
    doneSub: "Your document was created in UDF format, compatible with the UYAP Document Editor.",
    outLabel: "Generated document",
    download: "Download UDF file",
    newConversion: "New conversion",
    retry: "Try again",
    notPdf: "The selected file is not a PDF. Please choose a .pdf file.",
    password: (name: string) => `${name} is password-protected. Remove the protection and try again.`,
    noText: (name: string) => `No text was found in ${name}. It may be a scan, use "Keep the look" instead.`,
    unreadable: (name: string) => `${name} could not be opened. The file may be corrupted.`,
    failed: "Conversion failed. The file may be corrupted, please try again.",
  },
};

type Lang = keyof typeof STRINGS;
const lang: Lang = document.documentElement.lang === "en" ? "en" : "tr";
const t = STRINGS[lang];

const panelState = document.getElementById("panel-state")!;
const stepLabel = document.getElementById("step-label")!;

let files: File[] = [];
let mode: PdfMode = "image";
let merge = false;
let blobUrls: string[] = [];

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
}

function formatSize(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb < 1) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${lang === "tr" ? mb.toFixed(1).replace(".", ",") : mb.toFixed(1)} MB`;
}

function setStep(n: number): void {
  stepLabel.textContent = t.stepLabel(n);
}

function setStatus(text: string): void {
  const el = document.getElementById("status-text");
  if (el) el.textContent = text;
}

function blobUrl(blob: Blob): string {
  const url = URL.createObjectURL(blob);
  blobUrls.push(url);
  return url;
}

function releaseBlobs(): void {
  blobUrls.forEach((url) => URL.revokeObjectURL(url));
  blobUrls = [];
}

function renderIdle(): void {
  files = [];
  merge = false;
  releaseBlobs();
  setStep(1);
  panelState.innerHTML = `
    <div class="form-row">
      <span class="form-label">${t.docType} <span class="req" aria-hidden="true">*</span></span>
      <span class="form-value">${t.docTypeValue}</span>
    </div>
    <div class="form-row">
      <span class="form-label">${t.docFile} <span class="req" aria-hidden="true">*</span></span>
      <label class="dropzone" id="dropzone">
        <span class="pdf-icon" aria-hidden="true">
          <i></i><i></i><i></i>
          <span class="tag">PDF</span>
        </span>
        <span class="dropzone-title">${t.dropTitle}</span>
        <span class="dropzone-hint">${t.dropHint}</span>
        <input type="file" id="file-input" accept="${t.accept}" aria-required="true" multiple hidden />
      </label>
    </div>`;
  wireInput();
}

function modeOption(value: PdfMode, title: string, hint: string, off: string): string {
  return `
    <label class="choice">
      <input type="radio" name="mode" value="${value}" ${mode === value ? "checked" : ""} ${off} />
      <span><strong>${title}</strong><span class="choice-hint">${hint}</span></span>
    </label>`;
}

function renderReady(status = t.readyStatus, working = false): void {
  setStep(2);
  const off = working ? "disabled" : "";
  const several = files.length > 1;
  const rows = files
    .map((file, i) => {
      const name = escapeHtml(file.name);
      const up = several
        ? `<button type="button" class="btn-small" data-up="${i}" ${off || (i === 0 ? "disabled" : "")} aria-label="${escapeHtml(t.upLabel(file.name))}">${t.up}</button>`
        : "";
      return `<tr>
        <td>${t.file(i + 1)}</td>
        <td><span class="image-row">
          <span class="image-name">${name} (${formatSize(file.size)})</span>
          <span class="image-tools">${up}
            <button type="button" class="btn-small" data-remove="${i}" ${off} aria-label="${escapeHtml(t.removeLabel(file.name))}">${t.remove}</button>
          </span>
        </span></td>
      </tr>`;
    })
    .join("");
  panelState.innerHTML = `
    <table class="detail-table"><tbody>${rows}</tbody></table>
    <fieldset class="choices">
      <legend>${t.modeTitle}</legend>
      ${modeOption("image", t.modeImage, t.modeImageHint, off)}
      ${modeOption("text", t.modeText, t.modeTextHint, off)}
      ${several ? `<label class="choice choice-check"><input type="checkbox" id="merge" ${merge ? "checked" : ""} ${off} /><span>${t.merge}</span></label>` : ""}
    </fieldset>
    <div class="actions">
      <button class="btn-primary" id="convert" type="button" ${off}>${t.convert}</button>
      <button class="btn-secondary" id="add" type="button" ${off}>${t.add}</button>
      <button class="btn-secondary" id="cancel" type="button" ${off}>${t.cancel}</button>
      <input type="file" id="file-input" accept="application/pdf,.pdf" multiple hidden />
      <span class="status-text" id="status-text" role="status">${escapeHtml(status)}</span>
    </div>`;
  if (working) return;

  document.getElementById("convert")!.addEventListener("click", () => void convert());
  document.getElementById("cancel")!.addEventListener("click", renderIdle);
  document.getElementById("add")!.addEventListener("click", () => document.getElementById("file-input")!.click());
  document.getElementById("merge")?.addEventListener("change", (e) => (merge = (e.target as HTMLInputElement).checked));
  for (const radio of panelState.querySelectorAll<HTMLInputElement>("[name=mode]")) {
    radio.addEventListener("change", () => (mode = radio.value as PdfMode));
  }
  for (const button of panelState.querySelectorAll<HTMLButtonElement>("[data-up]")) {
    button.addEventListener("click", () => {
      const i = Number(button.dataset.up);
      [files[i - 1], files[i]] = [files[i], files[i - 1]];
      renderReady();
    });
  }
  for (const button of panelState.querySelectorAll<HTMLButtonElement>("[data-remove]")) {
    button.addEventListener("click", () => {
      files.splice(Number(button.dataset.remove), 1);
      if (files.length) renderReady();
      else renderIdle();
    });
  }
  wireInput();
}

function renderDone(outputs: UdfOutput[], zip: Blob | null): void {
  setStep(3);
  const notes = outputs.flatMap((o) => o.skipped.map((s) => t.skippedPages(s.name, s.pages.join(", "))));
  if (mode === "text") notes.unshift(t.checkText);
  const links = outputs.map((o) => blobUrl(new Blob([o.udf.slice().buffer], { type: "application/octet-stream" })));
  const rows = outputs
    .map((o, i) => {
      const name = escapeHtml(o.name);
      const link = outputs.length > 1 ? `<a class="btn-small" href="${links[i]}" download="${name}" aria-label="${name}: ${t.downloadOne}">${t.downloadOne}</a>` : "";
      return `<tr><td>${t.outLabel}</td><td><span class="image-row"><span class="image-name">${name} (${formatSize(o.udf.byteLength)})</span>${link}</span></td></tr>`;
    })
    .join("");
  const main = zip
    ? `<a class="btn-download" id="download" href="${blobUrl(zip)}" download="udf.zip">${t.downloadAll}</a>`
    : `<a class="btn-download" id="download" href="${links[0]}" download="${escapeHtml(outputs[0].name)}">${t.download}</a>`;
  panelState.innerHTML = `
    <div class="notice success">
      <span class="notice-dot" aria-hidden="true">✓</span>
      <span>
        <strong>${t.doneTitle}</strong>
        <span class="sub">${t.doneSub}</span>
      </span>
    </div>
    ${notes.map((n) => `<div class="notice"><span class="notice-dot" aria-hidden="true">i</span><span>${escapeHtml(n)}</span></div>`).join("")}
    <table class="detail-table"><tbody>${rows}</tbody></table>
    <div class="actions">
      ${main}
      <button class="btn-secondary" id="again" type="button">${t.newConversion}</button>
    </div>`;
  document.getElementById("again")!.addEventListener("click", renderIdle);
}

function renderError(message: string): void {
  setStep(1);
  panelState.innerHTML = `
    <div class="notice error">
      <span class="notice-dot" aria-hidden="true">!</span>
      <span>${escapeHtml(message)}</span>
    </div>
    <div class="actions">
      <button class="btn-primary" id="retry" type="button">${files.length ? t.back : t.retry}</button>
    </div>`;
  document.getElementById("retry")!.addEventListener("click", () => (files.length ? renderReady() : renderIdle()));
}

function accept(list: FileList | null | undefined): void {
  const picked = [...(list ?? [])];
  if (!picked.length) return;
  const pdfs = picked.filter((file) => file.type === "application/pdf" || /\.pdf$/i.test(file.name));
  if (lang === "tr" && !files.length && pdfs.length < picked.length) {
    void import("./hub.js").then(({ openHub }) => openHub(picked, renderIdle));
    return;
  }
  if (!pdfs.length) {
    renderError(t.notPdf);
    return;
  }
  files.push(...pdfs);
  const skipped = picked.length - pdfs.length;
  renderReady(skipped ? t.skippedFiles(skipped) : undefined);
}

async function convert(): Promise<void> {
  renderReady(t.working, true);
  try {
    const { pdfsToUdf } = await import("./convert-pdf.js");
    const inputs = await Promise.all(files.map(async (file) => ({ name: file.name, data: await file.arrayBuffer() })));
    const outputs = await pdfsToUdf(inputs, mode, merge && files.length > 1, (name, n, total) =>
      setStatus(t.workingPage(name, n, total)),
    );
    const zip =
      outputs.length > 1
        ? await (await import("./zip.js")).zipFiles(outputs.map((o) => ({ name: o.name, data: o.udf })))
        : null;
    releaseBlobs();
    renderDone(outputs, zip);
  } catch (e) {
    console.error("[convert]", e);
    const { fileName, reason } = e as Partial<PdfFileError>;
    if (fileName && reason === "password") renderError(t.password(fileName));
    else if (fileName && reason === "no-text") renderError(t.noText(fileName));
    else if (fileName && reason === "unreadable") renderError(t.unreadable(fileName));
    else renderError(t.failed);
  }
}

function wireInput(): void {
  const input = document.getElementById("file-input") as HTMLInputElement | null;
  input?.addEventListener("change", () => accept(input.files));

  const zone = document.getElementById("dropzone");
  if (!zone) return;
  zone.addEventListener("dragover", (e) => {
    e.preventDefault();
    zone.classList.add("dragover");
  });
  zone.addEventListener("dragleave", () => zone.classList.remove("dragover"));
  zone.addEventListener("drop", (e) => {
    e.preventDefault();
    zone.classList.remove("dragover");
    accept(e.dataTransfer?.files);
  });
}

// The idle state ships in the static HTML; wire it up on load.
wireInput();
