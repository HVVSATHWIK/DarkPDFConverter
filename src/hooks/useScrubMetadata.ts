import { PDFDocument, PDFRawStream } from 'pdf-lib';
import { openPdf } from '@/lib/pdf/objects';
import { imageFacts, isImage, stripJpegDetails } from '@/lib/pdf/images';
import { clearDetails } from '@/lib/pdf/shrink';

export function useScrubMetadata() {
  const scrubMetadata = async (
    file: File,
    onProgress?: (progress: number, message: string) => void
  ): Promise<Uint8Array | null> => {
    if (!file) throw new Error('No file provided for metadata cleansing.');
    onProgress?.(0.2, 'Reading the document...');
    const source = await openPdf(await file.arrayBuffer());

    // Copying only the pages leaves attachments, scripts and edit history behind.
    onProgress?.(0.5, 'Copying the pages into a clean document...');
    const clean = await PDFDocument.create({ updateMetadata: false });
    (await clean.copyPages(source, source.getPageIndices())).forEach((p) => clean.addPage(p));

    onProgress?.(0.8, 'Removing author, dates and photo details...');
    clearDetails(clean);
    for (const [ref, o] of clean.context.enumerateIndirectObjects()) {
      if (!isImage(clean, o) || !imageFacts(clean, o).isJpeg) continue;
      const before = o.getContents();
      const after = stripJpegDetails(before);
      if (after !== before) clean.context.assign(ref, PDFRawStream.of(o.dict, after));
    }
    const bytes = await clean.save({ useObjectStreams: true });
    onProgress?.(1.0, 'Done');
    return bytes;
  };

  return { scrubMetadata };
}
