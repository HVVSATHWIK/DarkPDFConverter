import { useEffect, useState } from 'react';
import { openPdf } from '@/lib/pdf/objects';
import { applyDarkMode, type DarkModeOptions } from './useDarkMode';

/** The real dark PDF, rebuilt shortly after the settings change, so the preview is the result. */
export function useDarkPreview(file: File | undefined, options: DarkModeOptions) {
  const [state, setState] = useState<{ pdf: Blob | null; error: string | null }>({ pdf: null, error: null });
  const { theme, mode, imageDimming, pageRange } = options;
  useEffect(() => {
    if (!file) {
      setState({ pdf: null, error: null });
      return;
    }
    let live = true;
    const timer = setTimeout(async () => {
      try {
        const doc = await applyDarkMode(await openPdf(await file.arrayBuffer()), { theme, mode, imageDimming, pageRange });
        const bytes = await doc.save();
        if (live) setState({ pdf: new Blob([bytes as BlobPart], { type: 'application/pdf' }), error: null });
      } catch (e) {
        if (live) setState((s) => ({ pdf: s.pdf, error: e instanceof Error ? e.message : 'The preview could not be made.' }));
      }
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [file, theme, mode, imageDimming, pageRange]);
  return state;
}
