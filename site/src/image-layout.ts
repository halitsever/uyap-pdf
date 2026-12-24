import { RASTERIZE_DPI } from "./udf-build.js";

/** A4 in pixels at RASTERIZE_DPI, rounded the way convert-pdf.ts rounds a PDF page. */
export const A4_WIDTH_PX = Math.ceil((595.28 / 72) * RASTERIZE_DPI);
export const A4_HEIGHT_PX = Math.ceil((841.89 / 72) * RASTERIZE_DPI);

/** White border around the photo, about 1 cm. */
export const PAGE_BORDER_PX = Math.round((1 / 2.54) * RASTERIZE_DPI);

export interface Placement {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Fits an image inside the A4 border and centers it. Small images are not enlarged. */
export function placeOnA4(widthPx: number, heightPx: number): Placement {
  const maxWidth = A4_WIDTH_PX - 2 * PAGE_BORDER_PX;
  const maxHeight = A4_HEIGHT_PX - 2 * PAGE_BORDER_PX;
  const scale = Math.min(1, maxWidth / widthPx, maxHeight / heightPx);
  const width = Math.round(widthPx * scale);
  const height = Math.round(heightPx * scale);
  return {
    x: Math.round((A4_WIDTH_PX - width) / 2),
    y: Math.round((A4_HEIGHT_PX - height) / 2),
    width,
    height,
  };
}
