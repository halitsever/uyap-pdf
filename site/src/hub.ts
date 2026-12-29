/** Takes any supported file, and each one picks its own target. Used by the "UDF dönüştürücü" page and, for files that are not PDFs, by the Turkish home page. */
import "./style.css";

type Kind = "pdf" | "word" | "image" | "udf";
type Target = "udf-image" | "udf-text" | "udf" | "pdf" | "docx";

const TARGETS: Record<Kind, [Target, string][]> = {
  pdf: [
    ["udf-image", "UDF, görünümü koru"],
    ["udf-text", "UDF, düzenlenebilir metin"],
  ],
  word: [["udf", "UDF"]],
  image: [["udf", "UDF"]],
  udf: [
    ["pdf", "PDF"],
    ["docx", "Word (.docx)"],
  ],
};

const MIME: Record<Target, string> = {
  "udf-image": "application/octet-stream",
  "udf-text": "application/octet-stream",
  udf: "application/octet-stream",
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};

interface Item {
  file: File;
  kind: Kind;
  target: Target;
}

interface Result {
  source: string;
  name: string;
  data: Uint8Array | null;
  type: string;
  note: string;
}

const panelState = document.getElementById("panel-state")!;
const stepLabel = document.getElementById("step-label")!;
const idleHtml = panelState.innerHTML;

let items: Item[] = [];
let urls: string[] = [];
/** Set when another page handed its files over: starting again goes back to that page's own form. */
let leave: (() => void) | null = null;

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
}

function formatSize(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return mb < 1 ? `${Math.max(1, Math.round(bytes / 1024))}\u00a0KB` : `${mb.toFixed(1).replace(".", ",")}\u00a0MB`;
}

function setStep(n: number): void {
  stepLabel.textContent = `Adım ${n} / 3`;
}

function setStatus(text: string): void {
  const el = document.getElementById("status-text");
  if (el) el.textContent = text;
}

function kindOf(file: File): Kind | null {
  if (/\.udf$/i.test(file.name)) return "udf";
  if (/\.pdf$/i.test(file.name) || file.type === "application/pdf") return "pdf";
  if (/\.(docx|docm|doc|rtf)$/i.test(file.name)) return "word";
  if (/\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(file.name) || file.type.startsWith("image/")) return "image";
  return null;
}

function renderIdle(): void {
  items = [];
  urls.forEach((url) => URL.revokeObjectURL(url));
  urls = [];
  if (leave) {
    leave();
    return;
  }
  setStep(1);
  panelState.innerHTML = idleHtml;
  wireInput();
}

function renderReady(status = "Dönüşüm cihazınızda yapılır.", working = false): void {
  setStep(2);
  const off = working ? "disabled" : "";
  const rows = items
    .map(({ file, kind, target }, i) => {
      const name = escapeHtml(file.name);
      const options = TARGETS[kind].map(([value, label]) => `<option value="${value}" ${value === target ? "selected" : ""}>${label}</option>`).join("");
      return `<tr>
        <td>${name} (${formatSize(file.size)})</td>
        <td>
          <span class="image-row">
            <select class="target-select" data-target="${i}" ${off} aria-label="${name} neye çevrilsin?">${options}</select>
            <button type="button" class="btn-small" data-remove="${i}" ${off} aria-label="${name} dosyasını çıkar">Çıkar</button>
          </span>
        </td>
      </tr>`;
    })
    .join("");
  panelState.innerHTML = `
    <table class="detail-table targets"><tbody>${rows}</tbody></table>
    <div class="actions">
      <button class="btn-primary" id="convert" type="button" ${off}>Dönüştür</button>
      <button class="btn-secondary" id="add" type="button" ${off}>Dosya ekle</button>
      <button class="btn-secondary" id="cancel" type="button" ${off}>Vazgeç</button>
      <input type="file" id="file-input" accept=".pdf,.docx,.udf,image/*" multiple hidden />
      <span class="status-text" id="status-text" role="status">${escapeHtml(status)}</span>
    </div>`;
  if (working) return;

  document.getElementById("convert")!.addEventListener("click", () => void convertAll());
  document.getElementById("cancel")!.addEventListener("click", renderIdle);
  document.getElementById("add")!.addEventListener("click", () => document.getElementById("file-input")!.click());
  for (const select of panelState.querySelectorAll<HTMLSelectElement>("[data-target]")) {
    select.addEventListener("change", () => (items[Number(select.dataset.target)].target = select.value as Target));
  }
  for (const button of panelState.querySelectorAll<HTMLButtonElement>("[data-remove]")) {
    button.addEventListener("click", () => {
      items.splice(Number(button.dataset.remove), 1);
      if (items.length) renderReady();
      else renderIdle();
    });
  }
  wireInput();
}

function renderError(message: string): void {
  setStep(1);
  panelState.innerHTML = `
    <div class="notice error"><span class="notice-dot" aria-hidden="true">!</span><span>${escapeHtml(message)}</span></div>
    <div class="actions"><button class="btn-primary" id="retry" type="button">Tekrar dene</button></div>`;
  document.getElementById("retry")!.addEventListener("click", renderIdle);
}

/** What went wrong with one file, in the words of the page that converts only that type. */
function failure(e: unknown): string {
  const error = e as { code?: string; reason?: string; name?: string };
  if (error.reason === "password" || error.code === "encrypted") return "Parola korumalı. Korumayı kaldırıp tekrar deneyin.";
  if (error.reason === "no-text") return "Yazı bulunamadı, taranmış olabilir. \"UDF, görünümü koru\" ile çevirin.";
  if (error.code === "doc-binary" || error.code === "rtf") return "Eski biçim. Word'de açıp .docx olarak kaydedin, sonra çevirin.";
  if (error.name === "UnreadableImageError") return "Açılamadı. Tarayıcınız bu resim biçimini desteklemiyor olabilir, JPG olarak kaydedin.";
  return "Çevrilemedi. Dosya bozuk olabilir.";
}

async function convertOne({ file, kind, target }: Item): Promise<{ data: Uint8Array; note: string }> {
  if (kind === "image") {
    const { imagesToUdf } = await import("./convert-images.js");
    return { data: await imagesToUdf([file], () => undefined), note: "" };
  }
  const data = await file.arrayBuffer();
  if (kind === "pdf") {
    const { pdfsToUdf } = await import("./convert-pdf.js");
    const [out] = await pdfsToUdf([{ name: file.name, data }], target === "udf-text" ? "text" : "image", false, (name, n, total) =>
      setStatus(`${name}: sayfa ${n} / ${total} işleniyor.`),
    );
    const pages = out.skipped.flatMap((s) => s.pages);
    return { data: out.udf, note: pages.length ? `${pages.join(", ")}. sayfada yazı bulunamadı, eklenmedi.` : "" };
  }
  if (kind === "word") {
    const { wordToUdf } = await import("./udf/word-browser.js");
    const { udf, notes } = await wordToUdf(data);
    return { data: udf, note: notes.length ? "Belgedeki bazı öğeler aktarılamadı, sonucu kontrol edin." : "" };
  }
  const signedNote = (signed: boolean) => (signed ? "Bu UDF e-imzalı, imza yeni dosyaya taşınmaz." : "");
  if (target === "docx") {
    const { udfToWord } = await import("./udf/word-browser.js");
    const { doc, docx, imagesOnly } = await udfToWord(data);
    return { data: docx, note: [signedNote(doc.signed), imagesOnly && "Sayfalar görüntü olduğu için Word'de de görüntü olarak kalır."].filter(Boolean).join(" ") };
  }
  const { convertUdf } = await import("./udf/browser.js");
  const { doc, pdf } = await convertUdf(data);
  return { data: pdf, note: signedNote(doc.signed) };
}

function outputName(source: string, target: Target, used: Set<string>): string {
  const ext = target === "pdf" || target === "docx" ? target : "udf";
  const base = source.replace(/\.[^.]+$/, "");
  let name = `${base}.${ext}`;
  for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base} (${n}).${ext}`;
  used.add(name.toLowerCase());
  return name;
}

/** One bad file does not stop the others. */
async function convertAll(): Promise<void> {
  const results: Result[] = [];
  const used = new Set<string>();
  renderReady("Dosyalar okunuyor.", true);
  // JSZip checks for Buffer once, when it loads. A Word file converted first would leave images and PDFs without it.
  await import("./buffer-shim.js");
  for (const [i, item] of items.entries()) {
    setStatus(`${item.file.name} çevriliyor (${i + 1} / ${items.length}).`);
    const type = MIME[item.target];
    try {
      const { data, note } = await convertOne(item);
      results.push({ source: item.file.name, name: outputName(item.file.name, item.target, used), data, type, note });
    } catch (e) {
      console.error("[hub]", item.file.name, e);
      results.push({ source: item.file.name, name: "", data: null, type, note: failure(e) });
    }
  }
  await renderDone(results);
}

async function renderDone(results: Result[]): Promise<void> {
  const ready = results.flatMap((r) => (r.data ? [{ name: r.name, data: r.data }] : []));
  setStep(ready.length ? 3 : 2);
  const link = (blob: Blob) => {
    const url = URL.createObjectURL(blob);
    urls.push(url);
    return url;
  };
  const rows = results
    .map((r) => {
      const note = r.note ? `<span class="result-note">${escapeHtml(r.note)}</span>` : "";
      if (!r.data) return `<tr><td>${escapeHtml(r.source)}</td><td>${note}</td></tr>`;
      const name = escapeHtml(r.name);
      const url = link(new Blob([r.data.slice().buffer], { type: r.type }));
      return `<tr><td>${escapeHtml(r.source)}</td><td><span class="image-row"><span class="image-name">${name} (${formatSize(r.data.byteLength)})</span><a class="btn-small" data-download href="${url}" download="${name}" aria-label="${name} dosyasını indir">İndir</a></span>${note}</td></tr>`;
    })
    .join("");
  let zip = "";
  if (ready.length > 1) {
    const { zipFiles } = await import("./zip.js");
    zip = `<a class="btn-download" id="download-all" href="${link(await zipFiles(ready))}" download="udf-donusturucu.zip">Hepsini indir (ZIP)</a>`;
  }
  const failed = results.length - ready.length;
  panelState.innerHTML = `
    <div class="notice ${ready.length ? "success" : "error"}">
      <span class="notice-dot" aria-hidden="true">${ready.length ? "✓" : "!"}</span>
      <span>
        <strong>${ready.length ? `${ready.length} dosya hazır` : "Dosya çevrilemedi"}</strong>
        <span class="sub">${ready.length && failed ? `${failed} dosya çevrilemedi, nedeni aşağıda.` : ready.length ? "UDF'leri göndermeden önce UYAP Doküman Editörü'nde açıp kontrol edin." : "Nedeni aşağıda yazıyor."}</span>
      </span>
    </div>
    <table class="detail-table"><tbody>${rows}</tbody></table>
    <div class="actions">
      ${zip}
      ${failed ? `<button class="btn-secondary" id="back" type="button">Listeye dön</button>` : ""}
      <button class="btn-secondary" id="again" type="button">Yeni dönüşüm</button>
    </div>`;
  document.getElementById("back")?.addEventListener("click", () => renderReady());
  document.getElementById("again")!.addEventListener("click", renderIdle);
}

function accept(list: Iterable<File> | null | undefined): void {
  const picked = [...(list ?? [])];
  if (!picked.length) return;
  let skipped = 0;
  for (const file of picked) {
    const kind = kindOf(file);
    if (kind) items.push({ file, kind, target: TARGETS[kind][0][0] });
    else skipped++;
  }
  if (!items.length) {
    renderError("Bu dosya türü desteklenmiyor. PDF, Word (.docx), UDF ya da JPG, PNG seçin.");
    return;
  }
  renderReady(skipped ? `${skipped} dosyanın türü desteklenmediği için eklenmedi.` : undefined);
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

/** The idle state ships in the static HTML; wire it up on load. */
export function startHub(): void {
  wireInput();
}

export function openHub(files: File[], onLeave: () => void): void {
  leave = onLeave;
  accept(files);
}
