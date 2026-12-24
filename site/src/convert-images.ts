import { A4_HEIGHT_PX, A4_WIDTH_PX, placeOnA4 } from "./image-layout.js";
import { pagesToUdf, type PageImage } from "./udf-build.js";

const JPEG_QUALITY = 0.88;

/** Thrown when the browser cannot decode a file, for example HEIC outside Safari. */
export class UnreadableImageError extends Error {
  readonly fileName: string;
  constructor(fileName: string) {
    super(`cannot decode ${fileName}`);
    this.name = "UnreadableImageError";
    this.fileName = fileName;
  }
}

async function imageToPage(file: File): Promise<PageImage> {
  let bitmap: ImageBitmap;
  try {
    // Phones store the rotation in EXIF, without this a portrait photo can land sideways.
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new UnreadableImageError(file.name);
  }
  const canvas = document.createElement("canvas");
  canvas.width = A4_WIDTH_PX;
  canvas.height = A4_HEIGHT_PX;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = "high";
  const { x, y, width, height } = placeOnA4(bitmap.width, bitmap.height);
  context.drawImage(bitmap, x, y, width, height);
  bitmap.close();
  return { dataUri: canvas.toDataURL("image/jpeg", JPEG_QUALITY), widthPx: canvas.width, heightPx: canvas.height };
}

/** One A4 page per image, in the given order. Loaded lazily from jpg-page.ts. */
export async function imagesToUdf(
  files: File[],
  onImage: (n: number, total: number) => void,
): Promise<Uint8Array> {
  const pages: PageImage[] = [];
  for (const [i, file] of files.entries()) {
    onImage(i + 1, files.length);
    pages.push(await imageToPage(file));
  }
  return pagesToUdf(pages);
}
