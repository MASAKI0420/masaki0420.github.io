import { useState } from 'react';
import { ExternalLink, Maximize2, Minimize2, RotateCw, Shield } from 'lucide-react';
import type { BuildConfig, SiteInspectionResult } from '../types';

interface LivePreviewPanelProps {
  config: BuildConfig;
  siteInfo: SiteInspectionResult | null;
}

export function LivePreviewPanel({ config, siteInfo }: LivePreviewPanelProps) {
  const [reloadKey, setReloadKey] = useState(0);
  const [expanded, setExpanded] = useState(false);

  const buildPreviewUrl = () => {
    try {
      const raw = config.targetUrl.trim();
      const normalized = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(raw) ? raw : `https://${raw}`;
      const url = new URL(normalized);
      if (config.customQueryString.trim()) {
        const extra = new URLSearchParams(config.customQueryString.trim().replace(/^\?/, ''));
        extra.forEach((v, k) => url.searchParams.set(k, v));
      }
      if (config.lowLatencyCanvas && siteInfo?.detectedFlags.some((f) => f.flag === 'lowlat')) {
        url.searchParams.set('lowlat', '1');
      }
      if (config.perfHud && siteInfo?.detectedFlags.some((f) => f.flag === 'perf')) {
        url.searchParams.set('perf', '1');
      }
      if (config.touchUi && siteInfo?.detectedFlags.some((f) => f.flag === 'touch=1')) {
        url.searchParams.set('touch', '1');
      }
      return url.toString();
    } catch {
      return config.targetUrl;
    }
  };

  const previewUrl = buildPreviewUrl();
  const iconSrc = config.customIconPngBase64
    ? `data:image/png;base64,${config.customIconPngBase64}`
    : siteInfo?.iconDataUrl || '';
  const isBlocked = siteInfo?.iframeEmbeddable === false;

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 space-y-0.5">
          <h2 className="text-base font-semibold text-slate-900">
            デスクトップアプリ ウィンドウプレビュー
          </h2>
          <p className="text-xs font-mono text-slate-500 truncate max-w-[680px]">
            {previewUrl}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isBlocked && (
            <>
              <button
                type="button"
                onClick={() => setReloadKey((k) => k + 1)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>再読み込み</span>
              </button>

              <button
                type="button"
                onClick={() => setExpanded((prev) => !prev)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {expanded ? (
                  <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{expanded ? '標準サイズ' : '拡大表示'}</span>
              </button>
            </>
          )}

          <a
            href={previewUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            <span>別タブで開く</span>
          </a>
        </div>
      </div>

      {/* Simulated Windows App Window Frame */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-lg">
        <div className="h-9 px-3.5 bg-slate-950 border-b border-slate-800 flex items-center justify-between select-none">
          <div className="flex items-center gap-2.5 min-w-0">
            {iconSrc && (
              <img
                src={iconSrc}
                alt=""
                referrerPolicy="no-referrer"
                className="w-4 h-4 rounded-xs object-contain shrink-0"
              />
            )}
            <span className="text-xs font-medium text-slate-200 truncate">
              {config.appName || siteInfo?.title || 'Desktop Web App'}
            </span>
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-400 font-mono shrink-0">
            <span aria-hidden="true">—</span>
            <span aria-hidden="true">□</span>
            <span aria-hidden="true">×</span>
          </div>
        </div>

        {isBlocked ? (
          <div className="p-10 sm:p-16 bg-slate-900 text-slate-200 flex flex-col items-center justify-center text-center min-h-[420px] space-y-4">
            {iconSrc && (
              <img
                src={iconSrc}
                alt={config.appName}
                referrerPolicy="no-referrer"
                className="w-16 h-16 rounded-xl border border-slate-700 bg-slate-950 p-2 object-contain"
              />
            )}
            <div className="space-y-1.5 max-w-lg">
              <h3 className="text-base font-semibold text-white">
                {config.appName || siteInfo?.title}
              </h3>
              {siteInfo?.description && (
                <p className="text-xs text-slate-400 leading-relaxed">{siteInfo.description}</p>
              )}
            </div>

            <div className="flex items-start gap-2.5 text-left text-xs text-amber-200 bg-amber-950/50 border border-amber-800/60 rounded-lg px-4 py-3 max-w-lg">
              <Shield className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
              <span className="leading-relaxed">
                {siteInfo?.frameBlockReason ||
                  '対象サイトのセキュリティ設定によりブラウザ内のiframe埋め込みが禁止されています。生成した .exe アプリ（独立ウィンドウ）では正常に表示・操作できます。'}
              </span>
            </div>

            <a
              href={previewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-900 bg-white hover:bg-slate-100 rounded-lg transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              <span>新しいタブで対象サイトを開く</span>
            </a>
          </div>
        ) : (
          <div className={`w-full bg-black ${expanded ? 'h-[78vh]' : 'h-[620px]'}`}>
            <iframe
              key={`${previewUrl}-${reloadKey}`}
              src={previewUrl}
              title={config.appName || 'Web App Preview'}
              className="w-full h-full border-0"
              allow="autoplay; fullscreen; gamepad"
            />
          </div>
        )}
      </div>
    </div>
  );
}
