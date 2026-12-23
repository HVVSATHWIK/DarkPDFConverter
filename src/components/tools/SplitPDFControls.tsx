import React, { useEffect, useRef, useState } from 'react';
import { SplitOptions } from '@/hooks/useSplitPDF';

interface SplitPDFControlsProps {
  onSettingsChange: (options: SplitOptions | null) => void; // null while the numbers do not make sense
  currentOptions: SplitOptions | null;
  totalPages?: number | null;
}

const choice = (active: boolean) =>
  `rounded-lg border px-3 py-2 text-left text-sm transition-colors cursor-pointer ${
    active ? 'border-cyan-400/80 bg-cyan-500/10 text-cyan-200 font-semibold' : 'border-slate-700 bg-slate-900/60 text-slate-300 hover:border-slate-500'
  }`;

const SplitPDFControls: React.FC<SplitPDFControlsProps> = ({ onSettingsChange, currentOptions, totalPages = null }) => {
  // The boxes belong to the person typing. They are only filled in from outside once, at the start.
  const [mode, setMode] = useState<'range' | 'files'>(currentOptions?.mode ?? 'range');
  const [startPage, setStartPage] = useState(currentOptions?.startPage.toString() ?? '1');
  const [endPage, setEndPage] = useState(currentOptions?.endPage.toString() ?? '');
  const [every, setEvery] = useState('1');
  const touched = useRef(false);

  useEffect(() => {
    if (totalPages && !touched.current) setEndPage(String(totalPages));
  }, [totalPages]);

  const start = Number(startPage);
  const end = Number(endPage);
  const size = Number(every);
  let error = '';
  if (mode === 'range') {
    if (!Number.isInteger(start) || start < 1) error = 'Start page must be a number greater than 0.';
    else if (endPage !== '' && (!Number.isInteger(end) || end < start)) error = 'End page must be a number greater than or equal to start page.';
    else if (totalPages && start > totalPages) error = `This PDF has only ${totalPages} pages.`;
    else if (totalPages && end > totalPages) error = `This PDF ends at page ${totalPages}.`;
  } else if (!Number.isInteger(size) || size < 1) error = 'Use 1 or more pages per file.';
  else if (totalPages && size >= totalPages) error = `This PDF has ${totalPages} pages, so choose a smaller number.`;
  const ready = !error && (mode === 'files' || endPage !== '');

  useEffect(() => {
    if (!ready) onSettingsChange(null);
    else if (mode === 'files') onSettingsChange({ startPage: 1, endPage: totalPages ?? 1, mode, every: size });
    else onSettingsChange({ startPage: start, endPage: end });
  }, [ready, mode, start, end, size, totalPages, onSettingsChange]);

  return (
    <div className="p-4 space-y-4 panel-surface">
      <h3 className="text-lg font-semibold text-white">Split PDF Settings</h3>

      <div className="grid grid-cols-2 gap-2" role="group" aria-label="How to split">
        <button type="button" aria-pressed={mode === 'range'} className={choice(mode === 'range')} onClick={() => setMode('range')}>
          Take out a range
        </button>
        <button type="button" aria-pressed={mode === 'files'} className={choice(mode === 'files')} onClick={() => setMode('files')}>
          Separate files
        </button>
      </div>

      {mode === 'range' ? (
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label htmlFor="startPage" className="block text-sm font-medium text-gray-300">Start Page</label>
            <input
              type="number" name="startPage" id="startPage" min="1" max={totalPages ?? undefined} value={startPage}
              onChange={(e) => { touched.current = true; setStartPage(e.target.value); }}
              className="mt-1 block control-field" placeholder="e.g., 1"
            />
          </div>
          <div>
            <label htmlFor="endPage" className="block text-sm font-medium text-gray-300">End Page</label>
            <input
              type="number" name="endPage" id="endPage" min={startPage || '1'} max={totalPages ?? undefined} value={endPage}
              onChange={(e) => { touched.current = true; setEndPage(e.target.value); }}
              className="mt-1 block control-field" placeholder="e.g., 5"
            />
          </div>
        </div>
      ) : (
        <div>
          <label htmlFor="everyPages" className="block text-sm font-medium text-gray-300">Pages in each file</label>
          <input type="number" id="everyPages" min="1" value={every} onChange={(e) => setEvery(e.target.value)} className="mt-1 block control-field" />
        </div>
      )}

      {error && <p role="alert" className="text-sm text-rose-300">{error}</p>}
      <p className="text-xs text-slate-300/70">
        {mode === 'range'
          ? `Saves these pages, first and last included, as one new PDF.${totalPages ? ` Your file has ${totalPages} pages.` : ''}`
          : totalPages && !error
          ? `You get ${Math.ceil(totalPages / size)} PDFs in one zip file.`
          : 'You get all the PDFs in one zip file.'}
      </p>
    </div>
  );
};

export default SplitPDFControls;
