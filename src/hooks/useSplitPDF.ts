import { PDFDocument } from 'pdf-lib';
import { openPdf } from '@/lib/pdf/objects';
import { makeZip } from '@/lib/zip';

export interface SplitOptions {
  startPage: number;
  endPage: number;
  /** range: one PDF with those pages. files: separate PDFs of `every` pages each, in a zip. */
  mode?: 'range' | 'files';
  every?: number;
}

export function useSplitPDF() {
  const splitPdf = async (
    file: File,
    options: SplitOptions,
    onProgress?: (progress: number, message: string) => void
  ): Promise<Uint8Array | null> => {
    if (!file) throw new Error('No file provided.');
    if (!options || options.startPage === undefined || options.endPage === undefined) {
      throw new Error('Page range not specified.');
    }
    const first = Math.max(1, options.startPage);
    if (first > options.endPage) throw new Error('Start page cannot be greater than end page.');

    onProgress?.(0.05, 'Loading PDF...');
    const pdfDoc = await openPdf(await file.arrayBuffer());
    const total = pdfDoc.getPageCount();
    if (first > total) throw new Error(`Start page is out of bounds. PDF has ${total} pages.`);
    const last = Math.min(options.endPage, total);

    onProgress?.(0.3, `Copying ${last - first + 1} pages...`);
    const out = await PDFDocument.create();
    const copied = await out.copyPages(pdfDoc, Array.from({ length: last - first + 1 }, (_, i) => first - 1 + i));
    copied.forEach((page) => out.addPage(page));
    const bytes = await out.save();
    onProgress?.(1, 'Split PDF saved.');
    return bytes;
  };

  /** Cuts the whole PDF into pieces and packs them into one zip. */
  const splitIntoFiles = async (
    file: File,
    every: number,
    onProgress?: (progress: number, message: string) => void
  ): Promise<{ zip: Uint8Array; count: number }> => {
    const source = await openPdf(await file.arrayBuffer());
    const total = source.getPageCount();
    const step = Math.max(1, Math.floor(every));
    const count = Math.ceil(total / step);
    if (count < 2) throw new Error(`This PDF has ${total} page${total === 1 ? '' : 's'}, so there is nothing to split at ${step} per file.`);
    const base = file.name.replace(/\.pdf$/i, '');
    const digits = String(total).length;
    const files: { name: string; data: Uint8Array }[] = [];
    for (let i = 0; i < count; i++) {
      const from = i * step, to = Math.min(total, from + step);
      onProgress?.(i / count, `Writing file ${i + 1} of ${count}...`);
      const part = await PDFDocument.create();
      (await part.copyPages(source, Array.from({ length: to - from }, (_, k) => from + k))).forEach((p) => part.addPage(p));
      const pad = (n: number) => String(n).padStart(digits, '0');
      files.push({ name: `${base}_${pad(from + 1)}${to - from > 1 ? `-${pad(to)}` : ''}.pdf`, data: await part.save() });
    }
    return { zip: makeZip(files), count };
  };

  return { splitPdf, splitIntoFiles };
}
