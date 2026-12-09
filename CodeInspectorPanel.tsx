import { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { PreviewFile } from '../types';

interface CodeInspectorPanelProps {
  files: PreviewFile[];
  isLoading: boolean;
}

export function CodeInspectorPanel({ files, isLoading }: CodeInspectorPanelProps) {
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (selectedIndex >= files.length) {
      setSelectedIndex(0);
    }
  }, [files.length, selectedIndex]);

  const activeFile = files[selectedIndex] || files[0];

  const handleCopy = async () => {
    if (!activeFile) return;
    try {
      await navigator.clipboard.writeText(activeFile.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {files.map((file, idx) => {
            const active = idx === selectedIndex;
            return (
              <button
                key={file.filename}
                type="button"
                onClick={() => {
                  setSelectedIndex(idx);
                  setCopied(false);
                }}
                className={`px-3 py-1.5 text-xs font-mono font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                {file.filename}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={handleCopy}
          disabled={!activeFile}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
        >
          {copied ? (
            <Check className="w-3.5 h-3.5 text-emerald-600" aria-hidden="true" />
          ) : (
            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          <span>{copied ? 'コピーしました' : 'コードをコピー'}</span>
        </button>
      </div>

      {isLoading && files.length === 0 ? (
        <div className="p-8 text-sm text-slate-500">生成コードを読み込んでいます...</div>
      ) : activeFile ? (
        <pre className="p-5 bg-slate-950 text-slate-100 text-xs font-mono leading-relaxed overflow-x-auto max-h-[640px] overflow-y-auto">
          <code>{activeFile.content}</code>
        </pre>
      ) : (
        <div className="p-8 text-sm text-slate-500">プレビュー可能なファイルがありません。</div>
      )}
    </div>
  );
}
