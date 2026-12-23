import { PDFArray, PDFBool, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream } from 'pdf-lib';
import { decodeStream, filtersOf, lookup, name, nameOf, numberOf } from './objects';

export interface ImageFacts {
  width: number;
  height: number;
  /** Colour channels, when this is a kind of image we can safely read. */
  channels: 1 | 3 | null;
  isJpeg: boolean;
  isStencil: boolean;
}

export function imageFacts(doc: PDFDocument, s: PDFRawStream): ImageFacts {
  const d = s.dict;
  const filters = filtersOf(doc, d);
  const isStencil = lookup(doc, d.get(name('ImageMask'))) === PDFBool.True;
  const facts: ImageFacts = {
    width: numberOf(doc, d, 'Width') ?? 0,
    height: numberOf(doc, d, 'Height') ?? 0,
    channels: null,
    isJpeg: filters.length === 1 && filters[0] === 'DCTDecode',
    isStencil,
  };
  if (isStencil || numberOf(doc, d, 'BitsPerComponent') !== 8 || d.get(name('Decode'))) return facts;
  if (!facts.isJpeg && !(filters.length === 1 && filters[0] === 'FlateDecode')) return facts;
  const cs = lookup(doc, d.get(name('ColorSpace')));
  if (cs instanceof PDFName) {
    const n = cs.decodeText();
    facts.channels = n === 'DeviceRGB' ? 3 : n === 'DeviceGray' ? 1 : null;
  } else if (cs instanceof PDFArray) {
    const kind = cs.lookup(0);
    const k = kind instanceof PDFName ? kind.decodeText() : '';
    if (k === 'CalRGB') facts.channels = 3;
    else if (k === 'CalGray') facts.channels = 1;
    else if (k === 'ICCBased') {
      const icc = cs.lookup(1);
      const n = icc instanceof PDFRawStream ? numberOf(doc, icc.dict, 'N') : undefined;
      facts.channels = n === 3 ? 3 : n === 1 ? 1 : null;
    }
  }
  return facts;
}

/** Undoes the PNG-style row filters that PDFs often apply before compression. */
function undoPredictor(data: Uint8Array, rowBytes: number, rows: number, bpp: number): Uint8Array | null {
  if (data.length < (rowBytes + 1) * rows) return null;
  const out = new Uint8Array(rowBytes * rows);
  for (let y = 0; y < rows; y++) {
    const type = data[y * (rowBytes + 1)];
    const src = y * (rowBytes + 1) + 1;
    const dst = y * rowBytes;
    for (let x = 0; x < rowBytes; x++) {
      const left = x >= bpp ? out[dst + x - bpp] : 0;
      const up = y ? out[dst + x - rowBytes] : 0;
      const corner = y && x >= bpp ? out[dst + x - rowBytes - bpp] : 0;
      let add = 0;
      if (type === 1) add = left;
      else if (type === 2) add = up;
      else if (type === 3) add = (left + up) >> 1;
      else if (type === 4) {
        const p = left + up - corner, a = Math.abs(p - left), b = Math.abs(p - up), c = Math.abs(p - corner);
        add = a <= b && a <= c ? left : b <= c ? up : corner;
      } else if (type !== 0) return null;
      out[dst + x] = data[src + x] + add;
    }
  }
  return out;
}

/** The picture as a bitmap, or null when it is a kind we should leave alone. */
export async function readImage(doc: PDFDocument, s: PDFRawStream, facts: ImageFacts, resizeTo?: { width: number; height: number }): Promise<ImageBitmap | null> {
  if (!facts.channels || !facts.width || !facts.height || typeof createImageBitmap === 'undefined') return null;
  const size: ImageBitmapOptions = resizeTo ? { resizeWidth: resizeTo.width, resizeHeight: resizeTo.height, resizeQuality: 'high' } : {};
  try {
    if (facts.isJpeg) {
      return await createImageBitmap(new Blob([s.getContents() as BlobPart], { type: 'image/jpeg' }), {
        ...size, imageOrientation: 'none', colorSpaceConversion: 'none',
      });
    }
    if (facts.width * facts.height > 40_000_000) return null;
    const rowBytes = facts.width * facts.channels;
    let raw: Uint8Array | null = decodeStream(s);
    const parms = lookup(doc, s.dict.get(name('DecodeParms')));
    const predictor = parms instanceof PDFDict ? numberOf(doc, parms, 'Predictor') ?? 1 : 1;
    if (predictor >= 10) raw = undoPredictor(raw, rowBytes, facts.height, facts.channels);
    else if (predictor !== 1) return null;
    if (!raw || raw.length < rowBytes * facts.height) return null;
    const rgba = new Uint8ClampedArray(facts.width * facts.height * 4);
    for (let i = 0, j = 0; j < rgba.length; j += 4, i += facts.channels) {
      rgba[j] = raw[i];
      rgba[j + 1] = raw[facts.channels === 3 ? i + 1 : i];
      rgba[j + 2] = raw[facts.channels === 3 ? i + 2 : i];
      rgba[j + 3] = 255;
    }
    return await createImageBitmap(new ImageData(rgba, facts.width, facts.height), size);
  } catch {
    return null;
  }
}

type AnyCanvas = OffscreenCanvas | HTMLCanvasElement;
export function makeCanvas(width: number, height: number): AnyCanvas {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(width, height);
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
}
export async function canvasToJpeg(canvas: AnyCanvas, quality: number): Promise<Uint8Array> {
  const blob =
    'convertToBlob' in canvas
      ? await canvas.convertToBlob({ type: 'image/jpeg', quality })
      : await new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('Could not encode the image'))), 'image/jpeg', quality));
  return new Uint8Array(await blob.arrayBuffer());
}

/** True for charts, screenshots and pages of text: mostly white or very pale. */
export async function looksLikePaper(doc: PDFDocument, s: PDFRawStream, facts: ImageFacts): Promise<boolean> {
  const bmp = await readImage(doc, s, facts, { width: 48, height: 48 });
  if (!bmp) return false;
  const ctx = makeCanvas(48, 48).getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!ctx) return false;
  ctx.drawImage(bmp, 0, 0, 48, 48);
  bmp.close();
  const { data } = ctx.getImageData(0, 0, 48, 48);
  let pale = 0;
  for (let i = 0; i < data.length; i += 4) {
    const hi = Math.max(data[i], data[i + 1], data[i + 2]), lo = Math.min(data[i], data[i + 1], data[i + 2]);
    if (lo > 205 && hi - lo < 28) pale++;
  }
  return pale / (48 * 48) > 0.55;
}

/** Removes camera details such as GPS position from inside a JPEG, without touching the picture. */
export function stripJpegDetails(jpeg: Uint8Array): Uint8Array {
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) return jpeg;
  const keep: Uint8Array[] = [jpeg.subarray(0, 2)];
  let i = 2;
  let removed = false;
  while (i + 4 <= jpeg.length && jpeg[i] === 0xff && jpeg[i + 1] !== 0xda) {
    const marker = jpeg[i + 1];
    const end = i + 2 + ((jpeg[i + 2] << 8) | jpeg[i + 3]);
    // APP1 is EXIF/XMP, APP13 is Photoshop/IPTC, FE is a comment.
    if (marker === 0xe1 || marker === 0xed || marker === 0xfe) removed = true;
    else keep.push(jpeg.subarray(i, end));
    i = end;
  }
  if (!removed) return jpeg;
  keep.push(jpeg.subarray(i));
  const out = new Uint8Array(keep.reduce((t, k) => t + k.length, 0));
  let at = 0;
  for (const k of keep) {
    out.set(k, at);
    at += k.length;
  }
  return out;
}

export function replaceImage(doc: PDFDocument, s: PDFRawStream, jpeg: Uint8Array, width: number, height: number): PDFRawStream {
  const d = s.dict.clone(doc.context);
  d.set(name('Filter'), name('DCTDecode'));
  d.delete(name('DecodeParms'));
  d.set(name('Width'), PDFNumber.of(width));
  d.set(name('Height'), PDFNumber.of(height));
  d.set(name('BitsPerComponent'), PDFNumber.of(8));
  d.set(name('ColorSpace'), name('DeviceRGB'));
  return PDFRawStream.of(d, jpeg);
}

export const isImage = (doc: PDFDocument, o: unknown): o is PDFRawStream => o instanceof PDFRawStream && nameOf(doc, o.dict, 'Subtype') === 'Image';

/**
 * Re-saves a chart or coloured scan so its hues survive the light/dark flip: green bars stay green.
 * Returns null when the picture has no real colour, or cannot be read.
 */
export async function keepHues(doc: PDFDocument, s: PDFRawStream, facts: ImageFacts): Promise<PDFRawStream | null> {
  if (facts.channels !== 3 || facts.width * facts.height > 12_000_000) return null;
  const bmp = await readImage(doc, s, facts);
  if (!bmp) return null;
  const { width, height } = facts;
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
  if (!ctx) return null;
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  const image = ctx.getImageData(0, 0, width, height);
  const d = image.data;
  let vivid = 0;
  for (let i = 0; i < d.length; i += 4) {
    const hi = Math.max(d[i], d[i + 1], d[i + 2]), lo = Math.min(d[i], d[i + 1], d[i + 2]);
    if (hi - lo > 40) vivid++;
    d[i] = hi + lo - d[i];
    d[i + 1] = hi + lo - d[i + 1];
    d[i + 2] = hi + lo - d[i + 2];
  }
  if (vivid < (d.length / 4) * 0.002) return null;
  if (facts.isJpeg) {
    ctx.putImageData(image, 0, 0);
    return replaceImage(doc, s, await canvasToJpeg(canvas, 0.92), width, height);
  }
  const rgb = new Uint8Array(width * height * 3);
  for (let i = 0, j = 0; i < d.length; i += 4) {
    rgb[j++] = d[i];
    rgb[j++] = d[i + 1];
    rgb[j++] = d[i + 2];
  }
  const packed = doc.context.flateStream(rgb);
  const dict = s.dict.clone(doc.context);
  dict.delete(name('DecodeParms'));
  dict.set(name('Filter'), name('FlateDecode'));
  dict.set(name('ColorSpace'), name('DeviceRGB'));
  return PDFRawStream.of(dict, packed.getContents());
}
