import { PDFDict, PDFDocument, PDFRawStream, PDFRef, PDFStream, PDFArray } from 'pdf-lib';
import { IDENTITY, multiply, readOps, type Matrix } from './content';
import { canvasToJpeg, imageFacts, isImage, makeCanvas, readImage, replaceImage } from './images';
import { decodeStream, filtersOf, latin, lookup, name, nameOf, pageContent } from './objects';

export interface ShrinkSettings {
  dpi: number;
  quality: number;
  stripMetadata: boolean;
}

/** The largest size, in inches, that each picture is shown at. */
function shownSizes(doc: PDFDocument): Map<PDFRawStream, { w: number; h: number }> {
  const sizes = new Map<PDFRawStream, { w: number; h: number }>();
  const walk = (src: string, resources: PDFDict | undefined, base: Matrix, depth: number) => {
    const xo = resources && lookup(doc, resources.get(name('XObject')));
    if (!(xo instanceof PDFDict)) return;
    let m = base;
    const stack: Matrix[] = [];
    for (const op of readOps(src)) {
      if (op.name === 'q') stack.push(m);
      else if (op.name === 'Q') m = stack.pop() ?? base;
      else if (op.name === 'cm' && op.args.length === 6) m = multiply(op.args.map(Number) as Matrix, m);
      else if (op.name === 'Do') {
        const x = lookup(doc, xo.get(name(op.args[0]?.slice(1) ?? '')));
        if (isImage(doc, x)) {
          const now = { w: Math.hypot(m[0], m[1]) / 72, h: Math.hypot(m[2], m[3]) / 72 };
          const old = sizes.get(x);
          sizes.set(x, { w: Math.max(now.w, old?.w ?? 0), h: Math.max(now.h, old?.h ?? 0) });
        } else if (x instanceof PDFStream && nameOf(doc, x.dict, 'Subtype') === 'Form' && depth < 6) {
          const r = lookup(doc, x.dict.get(name('Resources')));
          const fm = lookup(doc, x.dict.get(name('Matrix')));
          const f = fm instanceof PDFArray ? (fm.asArray().map((v) => Number(String(v))) as Matrix) : IDENTITY;
          walk(latin(decodeStream(x)), r instanceof PDFDict ? r : resources, multiply(f, m), depth + 1);
        }
      }
    }
  };
  for (const page of doc.getPages()) {
    try {
      walk(pageContent(doc, page), page.node.Resources(), IDENTITY, 0);
    } catch {
      // A page we cannot read keeps its pictures untouched.
    }
  }
  return sizes;
}

/**
 * Makes a PDF smaller by re-saving its pictures at a sensible resolution.
 * Text, fonts, links and drawings are not touched.
 */
export async function shrinkPdf(doc: PDFDocument, s: ShrinkSettings, onProgress?: (part: number, message: string) => void): Promise<{ bytes: Uint8Array; images: number }> {
  const sizes = shownSizes(doc);
  const refs = new Map<PDFRawStream, PDFRef>();
  for (const [ref, o] of doc.context.enumerateIndirectObjects()) if (sizes.has(o as PDFRawStream)) refs.set(o as PDFRawStream, ref);

  let done = 0, images = 0;
  for (const [img, shown] of sizes) {
    onProgress?.(0.1 + 0.75 * (done++ / sizes.size), `Shrinking picture ${done} of ${sizes.size}...`);
    const ref = refs.get(img);
    const facts = imageFacts(doc, img);
    const before = img.getContentsSize();
    if (!ref || !facts.channels || before < 12_000) continue;
    const scale = Math.min(1, Math.max((shown.w * s.dpi) / facts.width, (shown.h * s.dpi) / facts.height));
    const width = Math.max(1, Math.round(facts.width * scale)), height = Math.max(1, Math.round(facts.height * scale));
    const bmp = await readImage(doc, img, facts, scale < 1 ? { width, height } : undefined);
    if (!bmp) continue;
    const canvas = makeCanvas(width, height);
    const ctx = canvas.getContext('2d') as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null;
    if (!ctx) continue;
    ctx.drawImage(bmp, 0, 0, width, height);
    bmp.close();
    const jpeg = await canvasToJpeg(canvas, s.quality);
    // Only swap when it clearly helps; re-saving for nothing just loses detail.
    if (jpeg.length > before * 0.92) continue;
    doc.context.assign(ref, replaceImage(doc, img, jpeg, width, height));
    images++;
  }

  onProgress?.(0.88, 'Packing the document...');
  for (const [ref, o] of doc.context.enumerateIndirectObjects()) {
    if (o instanceof PDFRawStream && !filtersOf(doc, o.dict).length && o.getContentsSize() > 400) {
      const packed = doc.context.flateStream(o.getContents());
      if (packed.getContentsSize() >= o.getContentsSize()) continue;
      const dict = o.dict.clone(doc.context);
      dict.set(name('Filter'), name('FlateDecode'));
      doc.context.assign(ref, PDFRawStream.of(dict, packed.getContents()));
    }
  }
  if (s.stripMetadata) clearDetails(doc);
  return { bytes: await doc.save({ useObjectStreams: true }), images };
}

/** Removes the title, author, dates and software names stored about the document. */
export function clearDetails(doc: PDFDocument) {
  doc.context.trailerInfo.Info = undefined;
  doc.catalog.delete(name('Metadata'));
  for (const [, o] of doc.context.enumerateIndirectObjects()) {
    const d = o instanceof PDFDict ? o : o instanceof PDFStream ? o.dict : null;
    if (!d) continue;
    for (const k of ['Metadata', 'PieceInfo', 'LastModified']) d.delete(name(k));
  }
}
