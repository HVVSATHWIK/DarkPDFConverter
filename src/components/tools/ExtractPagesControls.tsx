import { ExtractOptions } from '@/hooks/useExtractPages';
import { parsePageRange } from '@/lib/pdf/pageRange';
import { DocumentDuplicateIcon } from '@heroicons/react/24/outline';
import { useEffect, useState } from 'react';

interface ExtractPagesControlsProps {
  onSettingsChange: (settings: ExtractOptions | null) => void;
  currentOptions: ExtractOptions | null;
  totalPages?: number | null;
}

export default function ExtractPagesControls({ onSettingsChange, currentOptions, totalPages = null }: ExtractPagesControlsProps) {
  // The text belongs to the person typing: never rewrite it, or commas vanish mid-word.
  const [text, setText] = useState(currentOptions?.pageNumbers.join(', ') || '');
  const range = parsePageRange(text, totalPages);
  const key = range.pages?.join() ?? '';

  useEffect(() => {
    onSettingsChange(key ? { pageNumbers: key.split(',').map(Number) } : null);
  }, [key, onSettingsChange]);

  return (
    <div className="p-4 panel-surface space-y-4">
      <h3 className="text-slate-200 font-semibold flex items-center gap-2">
        <DocumentDuplicateIcon className="w-5 h-5 text-indigo-300" />
        Extract Pages
      </h3>
      <div className="space-y-2">
        <label htmlFor="extract-pages" className="text-xs text-gray-400 uppercase tracking-wider">Page Numbers</label>
        <input
          id="extract-pages" type="text" placeholder="e.g. 1, 3-5, 8" value={text} autoComplete="off"
          onChange={(e) => setText(e.target.value)} className="control-field"
        />
        {text.trim() && range.error ? (
          <p role="alert" className="text-xs text-rose-300">{range.error}</p>
        ) : (
          <p className="text-xs text-slate-400">
            {range.pages && totalPages
              ? `Taking ${range.pages.length} of ${totalPages} pages.`
              : 'Separate pages with commas, and use a hyphen for a range.'}
          </p>
        )}
      </div>
    </div>
  );
}
