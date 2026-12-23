import { openPdf } from '@/lib/pdf/objects';
import { shrinkPdf } from '@/lib/pdf/shrink';

export interface CompressOptions {
  level?: 'recommended' | 'extreme' | 'low' | 'custom';
  jpegQuality?: number;
  maxDpi?: number;
  stripMetadata?: boolean;
}

export type WorkerOptimizeMessage = { type: 'OPTIMIZE_PDF'; id: string; fileBuffer: ArrayBuffer; options?: CompressOptions };

const LEVELS = {
  low: { dpi: 220, quality: 0.85 },
  recommended: { dpi: 150, quality: 0.75 },
  extreme: { dpi: 100, quality: 0.55 },
};

self.addEventListener('message', async (e: MessageEvent<WorkerOptimizeMessage>) => {
  if (e.data?.type !== 'OPTIMIZE_PDF') return;
  const { id, fileBuffer, options = {} } = e.data;
  const post = (message: object, transfer: Transferable[] = []) => self.postMessage({ id, ...message }, { transfer });
  try {
    post({ type: 'PROGRESS', progress: 0.05, message: 'Finding the pictures...' });
    const level = options.level ?? 'recommended';
    const preset = level === 'custom' ? { dpi: options.maxDpi ?? 150, quality: options.jpegQuality ?? 0.75 } : LEVELS[level];
    const { bytes } = await shrinkPdf(
      await openPdf(fileBuffer),
      { ...preset, stripMetadata: options.stripMetadata !== false },
      (progress, message) => post({ type: 'PROGRESS', progress, message })
    );
    // Never hand back something bigger than what came in.
    const better = bytes.length < fileBuffer.byteLength;
    const data = better ? bytes : new Uint8Array(fileBuffer);
    post(
      { type: 'SUCCESS', data, originalSize: fileBuffer.byteLength, compressedSize: data.length, wasOptimized: better },
      [data.buffer as ArrayBuffer]
    );
  } catch (err) {
    post({ type: 'ERROR', error: err instanceof Error ? err.message : 'Could not optimize this PDF.' });
  }
});

export {};
