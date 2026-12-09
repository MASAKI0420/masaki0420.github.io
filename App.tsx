import { useCallback, useEffect, useState } from 'react';
import { TopBar } from './components/TopBar';
import { ConfigPanel } from './components/ConfigPanel';
import { BuildSummaryPanel } from './components/BuildSummaryPanel';
import { LivePreviewPanel } from './components/LivePreviewPanel';
import { CodeInspectorPanel } from './components/CodeInspectorPanel';
import { WindowsGuidePanel } from './components/WindowsGuidePanel';
import type {
  ActiveTab,
  BuildConfig,
  PreviewFile,
  SiteInspectionResult,
} from './types';

const DEFAULT_URL = 'https://masaki0420.github.io/TJAplayer.html';
const RECENT_STORAGE_KEY = 'web2exe_recent_urls';

const INITIAL_CONFIG: BuildConfig = {
  targetUrl: DEFAULT_URL,
  appName: '太鼓さん次郎web',
  exeFileName: 'TJAplayer.exe',
  packageFormat: 'win-native-kit',
  runtimeMode: 'offline-embedded',
  windowPreset: '1280x720',
  lowLatencyCanvas: true,
  perfHud: false,
  touchUi: false,
  customQueryString: '',
  allowAutoplay: true,
  unlockFps: false,
  keepPopupsInApp: true,
};

function deriveExeFileName(site: SiteInspectionResult): string {
  try {
    const parsed = new URL(site.url);
    const segments = parsed.pathname.split('/').filter(Boolean);
    const lastSegment = segments[segments.length - 1] || '';
    const htmlMatch = lastSegment.match(/^([a-zA-Z0-9_-]+)\.html?$/i);
    if (htmlMatch && htmlMatch[1].toLowerCase() !== 'index') {
      return `${htmlMatch[1]}.exe`;
    }
    const cleanHost = parsed.hostname
      .replace(/^www\./i, '')
      .split('.')[0]
      .replace(/[^a-zA-Z0-9_-]/g, '');
    return `${cleanHost || 'WebApp'}.exe`;
  } catch {
    return 'WebApp.exe';
  }
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('builder');
  const [config, setConfig] = useState<BuildConfig>(INITIAL_CONFIG);

  const [siteInfo, setSiteInfo] = useState<SiteInspectionResult | null>(null);
  const [isInspecting, setIsInspecting] = useState(false);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [recentUrls, setRecentUrls] = useState<Array<{ url: string; label: string }>>(() => {
    try {
      const saved = localStorage.getItem(RECENT_STORAGE_KEY);
      return saved ? (JSON.parse(saved) as Array<{ url: string; label: string }>) : [];
    } catch {
      return [];
    }
  });

  const [previewFiles, setPreviewFiles] = useState<PreviewFile[]>([]);
  const [isLoadingCode, setIsLoadingCode] = useState(false);

  const [isBuilding, setIsBuilding] = useState(false);
  const [buildError, setBuildError] = useState<string | null>(null);
  const [lastBuiltFilename, setLastBuiltFilename] = useState<string | null>(null);

  const saveRecentUrl = useCallback((url: string, label: string) => {
    setRecentUrls((prev) => {
      const next = [{ url, label: label.slice(0, 24) }, ...prev.filter((r) => r.url !== url)].slice(
        0,
        5
      );
      try {
        localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }, []);

  const inspectUrl = useCallback(
    async (urlToInspect: string, force = false) => {
      const trimmed = urlToInspect.trim();
      if (!trimmed) {
        setInspectError('URLを入力してください。');
        return;
      }

      setIsInspecting(true);
      setInspectError(null);
      setBuildError(null);
      setLastBuiltFilename(null);

      try {
        const qs = new URLSearchParams({ url: trimmed });
        if (force) qs.set('refresh', '1');
        const res = await fetch(`/api/inspect?${qs.toString()}`);
        const data = await res.json();
        if (!res.ok) {
          throw new Error(data.error || 'サイト情報の取得に失敗しました。');
        }
        const result = data as SiteInspectionResult;
        setSiteInfo(result);
        saveRecentUrl(result.url, result.title || result.hostname);

        setConfig((prev) => {
          const hasLowlat = result.detectedFlags.some((f) => f.flag === 'lowlat');
          const hasPerf = result.detectedFlags.some((f) => f.flag === 'perf');
          const hasTouch = result.detectedFlags.some((f) => f.flag === 'touch=1');
          return {
            ...prev,
            targetUrl: result.url,
            appName: result.title || result.hostname,
            exeFileName: deriveExeFileName(result),
            runtimeMode: force ? prev.runtimeMode : result.recommendedMode,
            lowLatencyCanvas: hasLowlat,
            perfHud: hasPerf ? prev.perfHud : false,
            touchUi: hasTouch ? prev.touchUi : false,
            customIconPngBase64: force ? prev.customIconPngBase64 : undefined,
          };
        });
      } catch (err) {
        setInspectError(
          err instanceof Error ? err.message : 'サイト情報の取得中にエラーが発生しました。'
        );
      } finally {
        setIsInspecting(false);
      }
    },
    [saveRecentUrl]
  );

  useEffect(() => {
    inspectUrl(DEFAULT_URL, false);
  }, [inspectUrl]);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      setIsLoadingCode(true);
      try {
        const res = await fetch('/api/preview-code', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(config),
        });
        if (!res.ok) return;
        const data = (await res.json()) as { files: PreviewFile[] };
        if (!cancelled) {
          setPreviewFiles(data.files);
        }
      } catch {
        // Ignore transient preview sync errors
      } finally {
        if (!cancelled) setIsLoadingCode(false);
      }
    }, 150);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [config]);

  const handleBuildZip = async () => {
    setIsBuilding(true);
    setBuildError(null);
    setLastBuiltFilename(null);
    try {
      const res = await fetch('/api/build-package', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || 'ビルドキットの生成に失敗しました。');
      }

      const disposition = res.headers.get('Content-Disposition') || '';
      const utf8Match = disposition.match(/filename\*=UTF-8''([^;]+)/i);
      const fallbackMatch = disposition.match(/filename="([^"]+)"/i);
      const downloadName = utf8Match
        ? decodeURIComponent(utf8Match[1])
        : fallbackMatch
        ? fallbackMatch[1]
        : 'WebApp_WindowsEXE_Kit.zip';

      const blob = await res.blob();
      triggerBlobDownload(blob, downloadName);
      setLastBuiltFilename(downloadName);
    } catch (err) {
      setBuildError(
        err instanceof Error ? err.message : 'ダウンロード中にエラーが発生しました。'
      );
    } finally {
      setIsBuilding(false);
    }
  };

  const handleDownloadIco = async () => {
    setBuildError(null);
    try {
      const res = await fetch('/api/download-ico', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetUrl: config.targetUrl,
          customIconPngBase64: config.customIconPngBase64,
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || '.ico の生成に失敗しました。');
      }
      const blob = await res.blob();
      triggerBlobDownload(blob, 'app.ico');
    } catch (err) {
      setBuildError(
        err instanceof Error ? err.message : '.ico ファイルの保存に失敗しました。'
      );
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onDownload={handleBuildZip}
        isBuilding={isBuilding}
      />

      <main className="flex-1 max-w-[1280px] w-full mx-auto px-6 py-8 space-y-6">
        <div className="space-y-2 max-w-3xl">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 [text-wrap:balance]">
            あらゆるWebサイトを Windows用 .exe アプリに変換
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            任意のURLからタイトル・ファビコン・構成を自動解析し、オンラインWebサービスから単一HTMLゲームまで最適な形式で Windows 用 .exe ビルドキットを生成します。
          </p>
        </div>

        {activeTab === 'builder' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7">
              <ConfigPanel
                config={config}
                onChange={setConfig}
                siteInfo={siteInfo}
                isInspecting={isInspecting}
                inspectError={inspectError}
                recentUrls={recentUrls}
                onInspectUrl={inspectUrl}
              />
            </div>
            <div className="lg:col-span-5">
              <BuildSummaryPanel
                config={config}
                siteInfo={siteInfo}
                isBuilding={isBuilding}
                buildError={buildError}
                lastBuiltFilename={lastBuiltFilename}
                onBuildZip={handleBuildZip}
                onDownloadIco={handleDownloadIco}
                onOpenPreview={() => setActiveTab('preview')}
                onOpenCode={() => setActiveTab('code')}
              />
            </div>
          </div>
        )}

        {activeTab === 'preview' && (
          <LivePreviewPanel config={config} siteInfo={siteInfo} />
        )}

        {activeTab === 'code' && (
          <CodeInspectorPanel files={previewFiles} isLoading={isLoadingCode} />
        )}

        {activeTab === 'guide' && (
          <WindowsGuidePanel config={config} onDownload={handleBuildZip} />
        )}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-[1280px] mx-auto px-6 py-4 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>Web2EXE Studio · 任意URL対応 Windowsデスクトップアプリ変換ツール</span>
          <span className="font-mono truncate max-w-md">Target: {config.targetUrl}</span>
        </div>
      </footer>
    </div>
  );
}
