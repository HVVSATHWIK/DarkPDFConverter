import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFRef, PDFStream } from 'pdf-lib';
import { IDENTITY, multiply, readOps, type Matrix } from './content';
import { imageFacts, isImage, keepHues, looksLikePaper } from './images';
import { bytesOf, decodeStream, latin, lookup, name, nameOf, numberOf, pageContent } from './objects';

export type RGB = { r: number; g: number; b: number };
export interface DarkSettings {
  background: RGB; // what white paper becomes
  foreground: RGB; // what black ink becomes
  /** smart: photos keep their colours, scans and charts go dark. keep: every image is left alone. all: everything goes dark. */
  images: 'smart' | 'keep' | 'all';
  /** 0 leaves photos as they are, 0.5 halves their brightness. */
  dimPhotos?: number;
  /** 1-based pages to keep. All when missing. */
  pages?: number[];
}

/**
 * Turns a PDF dark by editing the document itself, not by taking pictures of its pages,
 * so text stays sharp, searchable and selectable.
 *
 * Each page gets three see-through layers on top: one flips light and dark, and two map
 * the result onto the theme's colours. Two things are corrected beforehand so the flip lands well:
 * coloured ink is adjusted so red stays red, and photos are flipped once already, so the
 * layer on top turns them back to normal.
 */
export async function makeDark(doc: PDFDocument, s: DarkSettings, onProgress?: (done: number, total: number) => void): Promise<PDFDocument> {
  if (s.pages) {
    const keep = new Set(s.pages);
    for (let i = doc.getPageCount() - 1; i >= 0; i--) if (!keep.has(i + 1)) doc.removePage(i);
  }
  try {
    // Form boxes are drawn above the page, where the theme cannot reach them.
    const form = doc.getForm();
    if (form.getFields().length) form.flatten();
  } catch {
    // Not a form we can flatten. The rest of the page still converts.
  }

  const c = doc.context;
  const state = (extra: Record<string, string | number>) => c.register(c.obj({ Type: 'ExtGState', ...extra }));
  const states: Record<string, PDFRef> = {
    LDflip: state({ BM: 'Difference', ca: 1 }),
    LDink: state({ BM: 'Multiply', ca: 1 }),
    LDpaper: state({ BM: 'Screen', ca: 1 }),
    LDplain: state({ BM: 'Normal', ca: 1 }),
    LDdim: state({ BM: 'Normal', ca: Math.max(0, Math.min(0.8, s.dimPhotos ?? 0)) }),
  };
  const painter = new Painter(doc, s, states);

  const { background: bg, foreground: fg } = s;
  const ink = (['r', 'g', 'b'] as const).map((k) => Math.max(0, Math.min(1, (fg[k] - bg[k]) / (1 - bg[k]))).toFixed(4)).join(' ');
  const paper = `${bg.r.toFixed(4)} ${bg.g.toFixed(4)} ${bg.b.toFixed(4)}`;

  const pages = doc.getPages();
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    const { x, y, width, height } = page.getMediaBox();
    const sheet = `${x - 2} ${y - 2} ${width + 4} ${height + 4} re f`;
    page.node.normalizedEntries();
    const resources = page.node.Resources()!;
    let body: string;
    try {
      body = await painter.rewrite(pageContent(doc, page), resources, IDENTITY, width * height, 0);
    } catch {
      body = pageContent(doc, page);
    }
    painter.addStates(resources);
    const content =
      `q /LDplain gs 1 1 1 rg ${sheet} Q\nq\n${body}\nQ\n` +
      `q /LDflip gs 1 1 1 rg ${sheet} /LDink gs ${ink} rg ${sheet} /LDpaper gs ${paper} rg ${sheet} Q\n`;
    page.node.set(name('Contents'), c.register(c.flateStream(bytesOf(content))));
    page.node.set(name('Group'), c.obj({ Type: 'Group', S: 'Transparency', CS: 'DeviceRGB', I: true }));
    onProgress?.(i + 1, pages.length);
    if (i % 8 === 7) await new Promise((r) => setTimeout(r, 0)); // let the page breathe
  }
  return doc;
}

class Painter {
  private doc: PDFDocument;
  private s: DarkSettings;
  private states: Record<string, PDFRef>;
  private paperImages = new Map<PDFRawStream, boolean>();
  private doneForms = new Set<PDFStream>();
  private hueDone = new Set<PDFRawStream>();
  private stamps = 0;

  constructor(doc: PDFDocument, s: DarkSettings, states: Record<string, PDFRef>) {
    this.doc = doc;
    this.s = s;
    this.states = states;
  }

  private sub(resources: PDFDict, key: string): PDFDict {
    const found = lookup(this.doc, resources.get(name(key)));
    if (found instanceof PDFDict) return found;
    const made = this.doc.context.obj({});
    resources.set(name(key), made);
    return made;
  }

  addStates(resources: PDFDict) {
    const gs = this.sub(resources, 'ExtGState');
    for (const [k, ref] of Object.entries(this.states)) gs.set(name(k), ref);
  }

  /** How many colour channels a named colour space has, if it is plain RGB, grey or CMYK. */
  private channels(cs: string, resources: PDFDict): number {
    if (cs === 'DeviceRGB') return 3;
    if (cs === 'DeviceCMYK') return 4;
    const o = lookup(this.doc, this.sub(resources, 'ColorSpace').get(name(cs)));
    if (o instanceof PDFName) return o.decodeText() === 'DeviceRGB' ? 3 : 0;
    if (!(o instanceof PDFArray)) return 0;
    const kind = o.lookup(0);
    if (!(kind instanceof PDFName)) return 0;
    if (kind.decodeText() === 'CalRGB') return 3;
    if (kind.decodeText() !== 'ICCBased') return 0;
    const icc = o.lookup(1);
    return icc instanceof PDFRawStream && numberOf(this.doc, icc.dict, 'N') === 3 ? 3 : 0;
  }

  async rewrite(src: string, resources: PDFDict, base: Matrix, pageArea: number, depth: number): Promise<string> {
    const out: string[] = [];
    let at = 0;
    const put = (start: number, end: number, text: string) => {
      out.push(src.slice(at, start), text);
      at = end;
    };
    type S = { m: Matrix; fill: number; stroke: number };
    let g: S = { m: base, fill: 0, stroke: 0 };
    const stack: S[] = [];
    const xobjects = lookup(this.doc, resources.get(name('XObject')));

    for (const op of readOps(src)) {
      const nums = () => op.args.map(Number);
      switch (op.name) {
        case 'q': stack.push({ ...g }); break;
        case 'Q':
          // A stray Q would undo the wrapper around the page.
          if (stack.length) g = stack.pop()!;
          else put(op.start, op.end, '');
          break;
        case 'cm': {
          const v = nums();
          if (v.length === 6 && v.every(Number.isFinite)) g.m = multiply(v as Matrix, g.m);
          break;
        }
        case 'cs': g.fill = this.channels(op.args[0]?.slice(1) ?? '', resources); break;
        case 'CS': g.stroke = this.channels(op.args[0]?.slice(1) ?? '', resources); break;
        case 'rg': case 'RG': put(op.start, op.end, `${keepHue(nums())} ${op.name}`); break;
        case 'k': case 'K': {
          const [c, m, y, k] = nums();
          put(op.start, op.end, `${keepHue([c, m, y].map((v) => (1 - Math.min(1, v)) * (1 - k)))} ${op.name === 'k' ? 'rg' : 'RG'}`);
          break;
        }
        case 'sc': case 'scn': case 'SC': case 'SCN': {
          const n = op.name[0] === 's' ? g.fill : g.stroke;
          const v = nums();
          if (n === 3 && v.length === 3 && v.every(Number.isFinite)) put(op.start, op.end, `${keepHue(v)} ${op.name}`);
          break;
        }
        case 'Do': {
          const key = PDFName.of(op.args[0]?.slice(1) ?? '');
          const x = xobjects instanceof PDFDict ? lookup(this.doc, xobjects.get(key)) : undefined;
          if (isImage(this.doc, x)) {
            if (await this.keepColours(x, g.m, pageArea)) {
              put(op.start, op.end, `q ${op.args[0]} Do ${this.preFlip(x, xobjects as PDFDict)} Q`);
              this.addStates(resources);
            } else await this.fixHues(x, xobjects as PDFDict, key);
          } else if (x instanceof PDFStream && nameOf(this.doc, x.dict, 'Subtype') === 'Form' && depth < 8) {
            await this.rewriteForm(x, resources, g.m, pageArea, depth, xobjects as PDFDict, key);
          }
          break;
        }
      }
    }
    out.push(src.slice(at), '\nQ'.repeat(stack.length));
    return out.join('');
  }

  private async rewriteForm(x: PDFStream, parent: PDFDict, m: Matrix, pageArea: number, depth: number, owner: PDFDict, key: PDFName) {
    if (this.doneForms.has(x)) return;
    let resources = lookup(this.doc, x.dict.get(name('Resources')));
    if (!(resources instanceof PDFDict)) resources = parent;
    const own = lookup(this.doc, x.dict.get(name('Matrix')));
    const fm = own instanceof PDFArray ? own.asArray().map((v) => Number(String(v))) : IDENTITY;
    let body: string;
    try {
      body = await this.rewrite(latin(decodeStream(x)), resources as PDFDict, multiply(fm as Matrix, m), pageArea, depth + 1);
    } catch {
      return;
    }
    const dict = x.dict.clone(this.doc.context);
    dict.set(name('Resources'), resources);
    dict.delete(name('DecodeParms'));
    const fresh = this.doc.context.flateStream(bytesOf(body));
    dict.set(name('Filter'), fresh.dict.get(name('Filter'))!);
    const made = PDFRawStream.of(dict, fresh.getContents());
    const ref = owner.get(key);
    // Replace it where it lives, so every page that uses it gets the new one.
    if (ref instanceof PDFRef) this.doc.context.assign(ref, made);
    else owner.set(key, this.doc.context.register(made));
    this.doneForms.add(made);
  }

  private async keepColours(x: PDFRawStream, m: Matrix, pageArea: number): Promise<boolean> {
    if (this.s.images === 'all') return false;
    const facts = imageFacts(this.doc, x);
    if (facts.isStencil) return false; // shapes painted in ink, like text
    if (lookup(this.doc, x.dict.get(name('Mask'))) instanceof PDFArray) return false; // see-through by colour
    if (this.s.images === 'keep') return true;
    const area = Math.abs(m[0] * m[3] - m[1] * m[2]);
    let paper = this.paperImages.get(x);
    if (paper === undefined) {
      paper = await looksLikePaper(this.doc, x, facts);
      this.paperImages.set(x, paper);
    }
    if (paper) return false;
    // A page-sized picture we cannot read is almost always a scan.
    return !(area > pageArea * 0.7 && !facts.channels);
  }

  /** Charts go dark with the page, but their colours should still match their labels. */
  private async fixHues(x: PDFRawStream, owner: PDFDict, key: PDFName) {
    if (this.hueDone.has(x) || this.s.images !== 'smart' || !this.paperImages.get(x)) return;
    const made = await keepHues(this.doc, x, imageFacts(this.doc, x));
    this.paperImages.set(made ?? x, true);
    const ref = owner.get(key);
    if (made && ref instanceof PDFRef) this.doc.context.assign(ref, made);
    this.hueDone.add(made ?? x);
  }

  /** Flips the picture just drawn, exactly where it is solid. */
  private preFlip(x: PDFRawStream, xobjects: PDFDict): string {
    const dim = (this.s.dimPhotos ?? 0) > 0;
    const mask = x.dict.get(name('SMask')) ?? x.dict.get(name('Mask'));
    if (!mask) return `/LDflip gs 1 1 1 rg 0 0 1 1 re f${dim ? ' /LDdim gs 1 1 1 rg 0 0 1 1 re f' : ''}`;
    // Partly see-through: flip with a white picture that has the same see-through parts.
    const c = this.doc.context;
    const dict = c.obj({ Type: 'XObject', Subtype: 'Image', Width: 1, Height: 1, BitsPerComponent: 8, ColorSpace: 'DeviceGray' });
    dict.set(x.dict.get(name('SMask')) ? name('SMask') : name('Mask'), mask);
    const key = `LDstamp${++this.stamps}`;
    xobjects.set(name(key), c.register(PDFRawStream.of(dict, new Uint8Array([255]))));
    return `/LDflip gs /${key} Do${dim ? ` /LDdim gs /${key} Do` : ''}`;
  }
}

/**
 * The colour which, once light and dark are flipped, has the same hue it started with.
 * Greys come out unchanged, so black text still turns white.
 */
function keepHue(v: number[]): string {
  const c = v.map((x) => Math.max(0, Math.min(1, x || 0)));
  const sum = Math.max(...c) + Math.min(...c);
  return c.map((x) => +(sum - x).toFixed(4)).join(' ');
}
