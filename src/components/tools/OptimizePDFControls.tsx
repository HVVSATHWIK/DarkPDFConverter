import React from 'react';
import { CompressOptions, CompressionLevel } from '@/hooks/useCompressPDF';

interface OptimizePDFControlsProps {
  onSettingsChange: (options: CompressOptions) => void;
  currentOptions?: CompressOptions;
}

const LEVELS: { id: CompressionLevel; label: string; hint: string }[] = [
  { id: 'low', label: 'Light', hint: 'Pictures stay print quality' },
  { id: 'recommended', label: 'Balanced', hint: 'Good for email and screens' },
  { id: 'extreme', label: 'Smallest', hint: 'Pictures lose some detail' },
  { id: 'custom', label: 'Custom', hint: 'Set the numbers yourself' },
];

export const OptimizePDFControls: React.FC<OptimizePDFControlsProps> = ({ onSettingsChange, currentOptions = {} }) => {
  const level = currentOptions.level ?? 'recommended';
  const dpi = currentOptions.maxDpi ?? 150;
  const quality = currentOptions.jpegQuality ?? 0.75;
  const set = (change: Partial<CompressOptions>) => onSettingsChange({ ...currentOptions, level, ...change });

  return (
    <div className="p-4 panel-surface space-y-4">
      <h3 className="text-slate-200 font-semibold">How small should it be?</h3>
      <div className="grid grid-cols-2 gap-2">
        {LEVELS.map((l) => (
          <button
            key={l.id}
            type="button"
            aria-pressed={level === l.id}
            onClick={() => set({ level: l.id })}
            className={`rounded-lg border p-2.5 text-left transition-colors cursor-pointer ${
              level === l.id ? 'border-cyan-400/80 bg-cyan-500/10 text-cyan-200' : 'border-slate-700 bg-slate-900/60 text-slate-300 hover:border-slate-500'
            }`}
          >
            <span className="block text-sm font-semibold">{l.label}</span>
            <span className="block text-xs text-slate-400">{l.hint}</span>
          </button>
        ))}
      </div>

      {level === 'custom' && (
        <div className="space-y-3 border-t border-slate-800 pt-3">
          <label className="block text-sm text-slate-300">
            <span className="flex justify-between"><span>Picture resolution</span><span className="text-cyan-300">{dpi} dots per inch</span></span>
            <input type="range" min="72" max="300" step="6" value={dpi} onChange={(e) => set({ maxDpi: Number(e.target.value) })} className="mt-1 w-full accent-cyan-400" />
          </label>
          <label className="block text-sm text-slate-300">
            <span className="flex justify-between"><span>Picture quality</span><span className="text-cyan-300">{Math.round(quality * 100)}%</span></span>
            <input type="range" min="0.3" max="0.95" step="0.05" value={quality} onChange={(e) => set({ jpegQuality: Number(e.target.value) })} className="mt-1 w-full accent-cyan-400" />
          </label>
        </div>
      )}
      <p className="text-xs text-slate-400">Only pictures are made smaller. Text, links and drawings stay exactly as they are.</p>
    </div>
  );
};

export default OptimizePDFControls;
