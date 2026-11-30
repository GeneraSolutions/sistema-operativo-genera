/** Solo navegador: reduce fotos (y PDFs de recibo) para enviarlas por el formulario. */
import { isPdfFile } from "@/lib/bill-pdf";

const MAX_CHARS = 330_000;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("No se pudo leer la imagen."));
    img.src = src;
  });
}

async function shrink(src: string): Promise<string> {
  const img = await loadImage(src);
  let max = 1100;
  let quality = 0.72;
  for (let i = 0; i < 4; i++) {
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("No se pudo procesar la imagen.");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const out = canvas.toDataURL("image/jpeg", quality);
    if (out.length <= MAX_CHARS) return out;
    max = Math.round(max * 0.8);
    quality = Math.max(0.5, quality - 0.08);
  }
  throw new Error("La foto es demasiado pesada. Prueba con otra.");
}

/** Devuelve data URLs JPEG listos para enviar (un PDF puede dar varias páginas). */
export async function prepareIntakePhotos(
  file: File,
  maxPages = 1
): Promise<string[]> {
  if (isPdfFile(file)) {
    const { renderBillPdf } = await import("@/lib/bill-pdf");
    const rendered = await renderBillPdf(file, maxPages);
    const out: string[] = [];
    for (const page of rendered.pages) out.push(await shrink(page.dataUrl));
    if (!out.length) throw new Error("No se pudo leer el PDF.");
    return out;
  }
  const url = URL.createObjectURL(file);
  try {
    return [await shrink(url)];
  } finally {
    URL.revokeObjectURL(url);
  }
}
