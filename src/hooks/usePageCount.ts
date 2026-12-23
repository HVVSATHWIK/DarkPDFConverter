import { useEffect, useState } from 'react';
import { openPdf } from '@/lib/pdf/objects';

/** How many pages the chosen PDF has, or null while unknown. */
export function usePageCount(file: File | undefined): number | null {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    setCount(null);
    if (!file || !/pdf$/i.test(file.type || file.name)) return;
    let live = true;
    (async () => {
      try {
        const doc = await openPdf(await file.arrayBuffer());
        if (live) setCount(doc.getPageCount());
      } catch {
        // The tool itself explains what is wrong when it runs.
      }
    })();
    return () => { live = false; };
  }, [file]);
  return count;
}
