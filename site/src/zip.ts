import JSZip from "jszip";

/** Packs finished files for a single download. They are already compressed, so they are only stored. */
export async function zipFiles(files: { name: string; data: Uint8Array }[]): Promise<Blob> {
  const zip = new JSZip();
  for (const file of files) zip.file(file.name, file.data);
  return zip.generateAsync({ type: "blob", compression: "STORE" });
}
