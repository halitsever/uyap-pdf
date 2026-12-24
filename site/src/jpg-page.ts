import "./style.css";

const panelState = document.getElementById("panel-state")!;
const stepLabel = document.getElementById("step-label")!;
const idleHtml = panelState.innerHTML;

let files: File[] = [];
let activeBlobUrl: string | null = null;

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
}

function formatSize(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return mb < 1 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${mb.toFixed(1).replace(".", ",")} MB`;
}

function setStep(n: number): void {
  stepLabel.textContent = `Adım ${n} / 3`;
}

function setStatus(text: string): void {
  const el = document.getElementById("status-text");
  if (el) el.textContent = text;
}

function isImage(file: File): boolean {
  return file.type.startsWith("image/") || /\.(jpe?g|png|webp|gif|bmp|heic|heif)$/i.test(file.name);
}

function renderIdle(): void {
  files = [];
  setStep(1);
  panelState.innerHTML = idleHtml;
  wireInput();
}

function renderReady(status = "Dönüşüm cihazınızda yapılır.", working = false): void {
  setStep(2);
  const off = working ? "disabled" : "";
  const rows = files
    .map(
      (file, i) => `<tr>
        <td>Sayfa ${i + 1}</td>
        <td>
          <span class="image-row">
            <span class="image-name">${escapeHtml(file.name)} (${formatSize(file.size)})</span>
            <span class="image-tools">
              <button type="button" class="btn-small" data-up="${i}" ${off || (i === 0 ? "disabled" : "")} aria-label="${escapeHtml(file.name)} dosyasını yukarı taşı">Yukarı</button>
              <button type="button" class="btn-small" data-remove="${i}" ${off} aria-label="${escapeHtml(file.name)} dosyasını çıkar">Çıkar</button>
            </span>
          </span>
        </td>
      </tr>`,
    )
    .join("");
  panelState.innerHTML = `
    <table class="detail-table"><tbody>${rows}</tbody></table>
    <div class="actions">
      <button class="btn-primary" id="convert" type="button" ${off}>UDF'ye çevir</button>
      <button class="btn-secondary" id="add" type="button" ${off}>Fotoğraf ekle</button>
      <button class="btn-secondary" id="cancel" type="button" ${off}>Vazgeç</button>
      <input type="file" id="file-input" accept="image/*" multiple hidden />
      <span class="status-text" id="status-text">${escapeHtml(status)}</span>
    </div>`;
  if (working) return;

  document.getElementById("convert")!.addEventListener("click", () => void convert());
  document.getElementById("cancel")!.addEventListener("click", renderIdle);
  document.getElementById("add")!.addEventListener("click", () => document.getElementById("file-input")!.click());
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

function renderDone(udfName: string, blobUrl: string, size: number): void {
  setStep(3);
  panelState.innerHTML = `
    <div class="notice success">
      <span class="notice-dot" aria-hidden="true">✓</span>
      <span>
        <strong>İşlem tamamlandı</strong>
        <span class="sub">Göndermeden önce dosyayı UYAP Doküman Editörü'nde açıp kontrol edin.</span>
      </span>
    </div>
    <table class="detail-table"><tbody>
      <tr><td>Oluşan belge</td><td>${escapeHtml(udfName)} (${formatSize(size)})</td></tr>
      <tr><td>Sayfa sayısı</td><td>${files.length}</td></tr>
    </tbody></table>
    <div class="actions">
      <a class="btn-download" id="download" href="${blobUrl}" download="${escapeHtml(udfName)}">UDF dosyasını indir</a>
      <button class="btn-secondary" id="again" type="button">Yeni dönüşüm</button>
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
      <button class="btn-primary" id="retry" type="button">${files.length ? "Listeye dön" : "Tekrar dene"}</button>
    </div>`;
  document.getElementById("retry")!.addEventListener("click", () => (files.length ? renderReady() : renderIdle()));
}

function accept(list: FileList | null | undefined): void {
  const picked = [...(list ?? [])];
  if (!picked.length) return;
  const images = picked.filter(isImage);
  if (!images.length) {
    renderError("Seçilen dosya bir resim değil. JPG, PNG ya da WEBP dosyası seçin.");
    return;
  }
  files.push(...images);
  const skipped = picked.length - images.length;
  renderReady(skipped ? `${skipped} dosya resim olmadığı için eklenmedi.` : undefined);
}

async function convert(): Promise<void> {
  renderReady("Fotoğraflar işleniyor.", true);
  try {
    const { imagesToUdf } = await import("./convert-images.js");
    const udf = await imagesToUdf(files, (n, total) => setStatus(`Fotoğraf ${n} / ${total} işleniyor.`));
    if (activeBlobUrl) URL.revokeObjectURL(activeBlobUrl);
    activeBlobUrl = URL.createObjectURL(new Blob([udf.slice().buffer], { type: "application/octet-stream" }));
    renderDone(files[0].name.replace(/\.[^.]+$/, "") + ".udf", activeBlobUrl, udf.byteLength);
  } catch (e) {
    console.error("[convert]", e);
    const unreadable = e instanceof Error && e.name === "UnreadableImageError";
    renderError(
      unreadable
        ? `${(e as Error & { fileName: string }).fileName} açılamadı. Dosya bozuk olabilir ya da tarayıcınız bu biçimi (örneğin HEIC) desteklemiyor. JPG olarak kaydedip tekrar deneyin.`
        : "Dönüşüm başarısız oldu. Daha az fotoğrafla tekrar deneyin.",
    );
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

wireInput();
