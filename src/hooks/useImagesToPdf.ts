import { PDFDocument, type PDFImage } from 'pdf-lib';

export interface ImageToPdfOptions {
  pageSize?: 'fit' | 'a4' | 'letter';
  margin?: number; // margin in points (0, 18, 36)
}

const MAX_CANVAS_DIMENSION = 4096;
const MAX_CANVAS_PIXELS = 12_000_000;

function getSafeCanvasDimensions(rawWidth: number, rawHeight: number): { width: number; height: number } {
  let width = rawWidth;
  let height = rawHeight;
  const totalPixels = width * height;

  if (width > MAX_CANVAS_DIMENSION || height > MAX_CANVAS_DIMENSION || totalPixels > MAX_CANVAS_PIXELS) {
    const scaleFactor = Math.min(
      MAX_CANVAS_DIMENSION / width,
      MAX_CANVAS_DIMENSION / height,
      Math.sqrt(MAX_CANVAS_PIXELS / totalPixels)
    );
    width = Math.max(1, Math.round(width * scaleFactor));
    height = Math.max(1, Math.round(height * scaleFactor));
  }

  return { width, height };
}

/** The "which way up" note that phones store in JPEGs. 1 means already upright. */
export function jpegOrientation(bytes: Uint8Array): number {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return 1;
  let i = 2;
  while (i + 10 < v.byteLength && v.getUint8(i) === 0xff && v.getUint8(i + 1) !== 0xda) {
    const size = v.getUint16(i + 2);
    if (v.getUint8(i + 1) === 0xe1 && v.getUint32(i + 4) === 0x45786966) {
      const t = i + 10;
      if (t + 8 > v.byteLength) return 1;
      const le = v.getUint16(t) === 0x4949;
      const dir = t + v.getUint32(t + 4, le);
      if (dir + 2 > v.byteLength) return 1;
      const count = v.getUint16(dir, le);
      for (let k = 0; k < count && dir + 12 * k + 12 <= v.byteLength; k++) {
        if (v.getUint16(dir + 2 + k * 12, le) === 0x0112) return v.getUint16(dir + 10 + k * 12, le);
      }
      return 1;
    }
    i += 2 + size;
  }
  return 1;
}

/** Redraws a picture the right way up, the way the browser shows it. */
async function redraw(file: File, asJpeg: boolean): Promise<Uint8Array> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((ok, no) => {
      img.onload = () => ok();
      img.onerror = () => no(new Error(`${file.name} could not be opened. Try saving it as a JPG or PNG first.`));
      img.src = url;
    });
    if (!img.naturalWidth || !img.naturalHeight) throw new Error(`${file.name} is an empty image.`);
    const { width, height } = getSafeCanvasDimensions(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('This browser could not prepare the image.');
    ctx.drawImage(img, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, asJpeg ? 'image/jpeg' : 'image/png', 0.92));
    if (!blob) throw new Error(`${file.name} could not be converted.`);
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function embedImage(doc: PDFDocument, file: File): Promise<PDFImage> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  // Go by what the file really is; names and types are often wrong.
  const isJpg = bytes[0] === 0xff && bytes[1] === 0xd8;
  const isPng = bytes[0] === 0x89 && bytes[1] === 0x50;
  try {
    if (isJpg && jpegOrientation(bytes) === 1) return await doc.embedJpg(bytes);
    if (isPng) return await doc.embedPng(bytes);
  } catch {
    // Unusual encoding: fall through and let the browser redraw it.
  }
  return isJpg ? doc.embedJpg(await redraw(file, true)) : doc.embedPng(await redraw(file, false));
}

export function useImagesToPdf() {
  const convertImagesToPdf = async (
    files: File[],
    options: ImageToPdfOptions = {},
    onProgress?: (progress: number, message: string) => void
  ): Promise<Uint8Array | null> => {
    if (!files || files.length === 0) throw new Error('No image files provided.');

    onProgress?.(0.05, 'Initializing in-browser PDF compiler...');
    const pdfDoc = await PDFDocument.create();

    const margin = options.margin ?? 0;
    const pageSize = options.pageSize ?? 'fit';

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      onProgress?.(
        0.1 + (i / files.length) * 0.8,
        `Compiling image ${i + 1} of ${files.length} (${file.name})...`
      );

      const embeddedImage = await embedImage(pdfDoc, file);

      const imgWidth = embeddedImage.width;
      const imgHeight = embeddedImage.height;

      let pageWidth: number;
      let pageHeight: number;
      let drawWidth: number;
      let drawHeight: number;
      let drawX: number;
      let drawY: number;

      if (pageSize === 'a4') {
        pageWidth = 595.28;
        pageHeight = 841.89;
        const availableW = pageWidth - margin * 2;
        const availableH = pageHeight - margin * 2;
        const scale = Math.min(availableW / imgWidth, availableH / imgHeight, 1.0);
        drawWidth = imgWidth * scale;
        drawHeight = imgHeight * scale;
        drawX = (pageWidth - drawWidth) / 2;
        drawY = (pageHeight - drawHeight) / 2;
      } else if (pageSize === 'letter') {
        pageWidth = 612.0;
        pageHeight = 792.0;
        const availableW = pageWidth - margin * 2;
        const availableH = pageHeight - margin * 2;
        const scale = Math.min(availableW / imgWidth, availableH / imgHeight, 1.0);
        drawWidth = imgWidth * scale;
        drawHeight = imgHeight * scale;
        drawX = (pageWidth - drawWidth) / 2;
        drawY = (pageHeight - drawHeight) / 2;
      } else {
        // 'fit' exact original resolution
        pageWidth = imgWidth + margin * 2;
        pageHeight = imgHeight + margin * 2;
        drawWidth = imgWidth;
        drawHeight = imgHeight;
        drawX = margin;
        drawY = margin;
      }

      const page = pdfDoc.addPage([pageWidth, pageHeight]);
      page.drawImage(embeddedImage, {
        x: drawX,
        y: drawY,
        width: drawWidth,
        height: drawHeight,
      });
    }

    onProgress?.(0.95, 'Finalizing PDF compilation...');
    const pdfBytes = await pdfDoc.save({ useObjectStreams: true });
    onProgress?.(1.0, 'Compilation complete!');

    return pdfBytes;
  };

  return { convertImagesToPdf };
}
