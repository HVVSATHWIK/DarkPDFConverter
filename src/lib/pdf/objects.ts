import {
  PDFArray, PDFDict, PDFDocument, PDFName, PDFNumber, PDFObject, PDFPage, PDFRawStream, PDFRef, PDFStream, decodePDFRawStream,
} from 'pdf-lib';

export const name = (s: string) => PDFName.of(s);

export function lookup(doc: PDFDocument, o: PDFObject | undefined): PDFObject | undefined {
  return o instanceof PDFRef ? doc.context.lookup(o) : o;
}
export function numberOf(doc: PDFDocument, dict: PDFDict, key: string): number | undefined {
  const v = lookup(doc, dict.get(name(key)));
  return v instanceof PDFNumber ? v.asNumber() : undefined;
}
export function nameOf(doc: PDFDocument, dict: PDFDict, key: string): string | undefined {
  const v = lookup(doc, dict.get(name(key)));
  return v instanceof PDFName ? v.decodeText() : undefined;
}
export function filtersOf(doc: PDFDocument, dict: PDFDict): string[] {
  const f = lookup(doc, dict.get(name('Filter')));
  if (f instanceof PDFName) return [f.decodeText()];
  if (f instanceof PDFArray) return f.asArray().map((x) => lookup(doc, x)).map((x) => (x instanceof PDFName ? x.decodeText() : '?'));
  return [];
}

/** Bytes to a string with one character per byte, and back. */
export function latin(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return s;
}
export function bytesOf(s: string): Uint8Array {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

export function decodeStream(s: PDFStream): Uint8Array {
  if (s instanceof PDFRawStream) return decodePDFRawStream(s).decode();
  // Streams made in memory hand out compressed bytes unless asked for the plain ones.
  const made = s as PDFStream & { getUnencodedContents?: () => Uint8Array };
  return made.getUnencodedContents ? made.getUnencodedContents() : s.getContents();
}

/** All of a page's instructions as one string. */
export function pageContent(doc: PDFDocument, page: PDFPage): string {
  const c = lookup(doc, page.node.get(name('Contents')));
  const parts = c instanceof PDFArray ? c.asArray().map((x) => lookup(doc, x)) : [c];
  return parts.filter((p): p is PDFStream => p instanceof PDFStream).map((p) => latin(decodeStream(p))).join('\n');
}

/**
 * Pages may borrow their size, rotation and fonts from a parent. Moving such a page to
 * another document loses them, so give every page its own copy. Returns true if any needed it.
 */
export function ownInheritedSettings(doc: PDFDocument): boolean {
  let changed = false;
  for (const page of doc.getPages()) {
    for (const key of ['Resources', 'MediaBox', 'CropBox', 'Rotate']) {
      if (page.node.get(name(key))) continue;
      const value = page.node.getInheritableAttribute(name(key));
      if (value) {
        page.node.set(name(key), value);
        changed = true;
      }
    }
  }
  return changed;
}

export async function openPdf(bytes: ArrayBuffer | Uint8Array): Promise<PDFDocument> {
  try {
    return await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    if (/encrypt/i.test(message)) throw new Error('This PDF is password-protected. Remove the password first, then try again.');
    throw new Error('This file could not be read as a PDF. It may be damaged.');
  }
}
