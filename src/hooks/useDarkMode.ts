import type { PDFDocument } from 'pdf-lib';
import { makeDark } from '@/lib/pdf/dark';
import { parsePageRange } from '@/lib/pdf/pageRange';

export type ThemeName = 'dark' | 'darker' | 'darkest' | 'sepia' | 'midnight' | 'slate';
export type DarkModeRenderMode = 'text-focused' | 'image-preserve' | 'invert';

export interface DarkModeOptions {
  theme?: ThemeName;
  mode?: DarkModeRenderMode;
  /** Such as "1-5, 8". Every page when blank. */
  pageRange?: string;
  /** How much to darken photos, from 0 to 0.5. */
  imageDimming?: number;
}

export interface ThemeConfig {
  name: string;
  description: string;
  overlayColor: { r: number; g: number; b: number }; // text
  backgroundColor: { r: number; g: number; b: number }; // paper
}

export const THEME_CONFIGS: Record<ThemeName, ThemeConfig> = {
  dark: {
    name: 'Dark',
    description: 'Classic dark slate theme with balanced contrast',
    overlayColor: { r: 0.94, g: 0.96, b: 0.98 },
    backgroundColor: { r: 0.09, g: 0.11, b: 0.15 },
  },
  darker: {
    name: 'Darker',
    description: 'Deep charcoal modern theme',
    overlayColor: { r: 0.97, g: 0.98, b: 0.99 },
    backgroundColor: { r: 0.06, g: 0.06, b: 0.08 },
  },
  darkest: {
    name: 'Darkest',
    description: 'Pure OLED black for maximum contrast and battery saving',
    overlayColor: { r: 1.0, g: 1.0, b: 1.0 },
    backgroundColor: { r: 0.0, g: 0.0, b: 0.0 },
  },
  sepia: {
    name: 'Sepia',
    description: 'Warm amber and parchment tone for relaxed reading',
    overlayColor: { r: 0.96, g: 0.9, b: 0.78 },
    backgroundColor: { r: 0.18, g: 0.12, b: 0.07 },
  },
  midnight: {
    name: 'Midnight',
    description: 'Deep navy blue with moonlight accents for night reading',
    overlayColor: { r: 0.86, g: 0.92, b: 1.0 },
    backgroundColor: { r: 0.05, g: 0.09, b: 0.18 },
  },
  slate: {
    name: 'Slate',
    description: 'Cool graphite gray theme with gentle contrast',
    overlayColor: { r: 0.9, g: 0.92, b: 0.95 },
    backgroundColor: { r: 0.14, g: 0.16, b: 0.2 },
  },
};

const IMAGES = { 'text-focused': 'smart', 'image-preserve': 'keep', invert: 'all' } as const;

export async function applyDarkMode(
  pdfDoc: PDFDocument,
  options: DarkModeOptions = {},
  onProgress?: (progress: number, message?: string) => void
): Promise<PDFDocument> {
  const theme = THEME_CONFIGS[options.theme ?? 'dark'];
  let pages: number[] | undefined;
  if (options.pageRange?.trim()) {
    const range = parsePageRange(options.pageRange, pdfDoc.getPageCount());
    if (range.error !== null) throw new Error(range.error);
    pages = range.pages;
  }
  return makeDark(
    pdfDoc,
    {
      background: theme.backgroundColor,
      foreground: theme.overlayColor,
      images: IMAGES[options.mode ?? 'text-focused'],
      dimPhotos: options.imageDimming,
      pages,
    },
    (done, total) => onProgress?.(done / total, `Processing page ${done} of ${total}...`)
  );
}

export function useDarkMode() {
  return { applyDarkMode, THEME_CONFIGS };
}
