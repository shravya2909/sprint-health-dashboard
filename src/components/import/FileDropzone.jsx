import { useRef, useState } from 'react';
import { FileSpreadsheet, UploadCloud } from 'lucide-react';
import Notice from '../ui/Notice';

// Drop target / file picker for the CSV. The whole area is one big button, so
// it works with keyboard and click as well as drag and drop.
export default function FileDropzone({ onFile, error, parsing = false }) {
  const [dragDepth, setDragDepth] = useState(0);
  const inputRef = useRef(null);
  const dragging = dragDepth > 0;

  function take(fileList) {
    const file = fileList?.[0];
    if (file) onFile(file);
  }

  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        // Counted, because dragenter/leave fire for every child element crossed.
        onDragEnter={(e) => {
          e.preventDefault();
          setDragDepth((d) => d + 1);
        }}
        onDragLeave={() => setDragDepth((d) => Math.max(0, d - 1))}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          setDragDepth(0);
          take(e.dataTransfer.files);
        }}
        disabled={parsing}
        className={`group relative flex w-full flex-col items-center overflow-hidden rounded border border-dashed px-6 py-16 text-center transition-all duration-200 ${
          dragging ? 'scale-[1.01] border-white/50 bg-white/[0.04]' : 'border-white/15 bg-surface hover:border-white/30 hover:bg-surface-raised'
        }`}
      >
        <div
          className={`mb-4 flex h-12 w-12 items-center justify-center rounded border border-white/10 bg-gradient-to-b from-white/[0.08] to-transparent transition-transform duration-200 ${
            dragging ? '-translate-y-1' : 'group-hover:-translate-y-0.5'
          }`}
        >
          {dragging ? (
            <FileSpreadsheet className="h-5 w-5 text-white" strokeWidth={1.5} aria-hidden="true" />
          ) : (
            <UploadCloud className="h-5 w-5 text-zinc-400" strokeWidth={1.5} aria-hidden="true" />
          )}
        </div>
        <p className="text-[15px] font-semibold text-white">{dragging ? 'Drop to upload' : parsing ? 'Reading file…' : 'Drop a CSV export here'}</p>
        <p className="mt-1 text-sm text-zinc-500">
          or <span className="text-zinc-300 underline decoration-white/20 underline-offset-2">browse for a file</span> · Jira, Linear
          and similar exports, up to 20 MB
        </p>
      </button>
      <input ref={inputRef} type="file" accept=".csv,text/csv" hidden onChange={(e) => take(e.target.files)} />
      {error && <Notice tone="error">{error}</Notice>}
    </div>
  );
}
