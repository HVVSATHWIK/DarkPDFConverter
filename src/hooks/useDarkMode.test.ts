/// <reference types="vitest/globals" />
import { PDFDocument, StandardFonts, rgb, decodePDFRawStream, PDFRawStream, degrees } from 'pdf-lib';
import { applyDarkMode } from './useDarkMode';

async function sample(pages = 3) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= pages; i++) {
    const p = doc.addPage([300, 400]);
    p.drawText(`Page ${i}`, { x: 20, y: 350, size: 20, font });
    p.drawText('Warning', { x: 20, y: 300, size: 14, font, color: rgb(0.8, 0.1, 0.1) });
  }
  return PDFDocument.load(await doc.save());
}
const contentOf = (doc: PDFDocument, i = 0) =>
  new TextDecoder('latin1').decode(decodePDFRawStream(doc.getPages()[i].node.Contents() as unknown as PDFRawStream).decode());

describe('applyDarkMode', () => {
  it('keeps the text in the document instead of turning pages into pictures', async () => {
    const out = await applyDarkMode(await sample());
    expect(out.getPageCount()).toBe(3);
    expect(contentOf(out)).toContain('Tj');
    // Plain instructions only, with no stray compressed bytes.
    expect([...contentOf(out)].every((c) => c.charCodeAt(0) < 127)).toBe(true);
  });

  it('uses the colours of the chosen theme', async () => {
    const sepia = contentOf(await applyDarkMode(await sample(1), { theme: 'sepia' }));
    const midnight = contentOf(await applyDarkMode(await sample(1), { theme: 'midnight' }));
    expect(sepia).toContain('0.1800 0.1200 0.0700 rg');
    expect(midnight).toContain('0.0500 0.0900 0.1800 rg');
  });

  it('keeps red text red after the flip', async () => {
    // Stored as max + min - c, which the flip turns into the same hue, lighter.
    expect(contentOf(await applyDarkMode(await sample(1)))).toContain('0.1 0.8 0.8 rg');
  });

  it('keeps only the pages asked for', async () => {
    const out = await applyDarkMode(await sample(5), { pageRange: '2, 4-5' });
    expect(out.getPageCount()).toBe(3);
  });

  it('refuses a page range that is not in the document', async () => {
    await expect(applyDarkMode(await sample(3), { pageRange: '20-30' })).rejects.toThrow('This PDF has 3 pages');
  });

  it('leaves sideways pages the way they were', async () => {
    const doc = await sample(1);
    doc.getPages()[0].setRotation(degrees(90));
    const out = await applyDarkMode(doc);
    expect(out.getPages()[0].getRotation().angle).toBe(90);
    expect(out.getPages()[0].getSize()).toEqual({ width: 300, height: 400 });
  });
});
