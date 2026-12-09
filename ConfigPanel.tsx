import { useRef, useState } from 'react';
import { RefreshCw, Upload, RotateCcw, AlertCircle, ArrowRight } from 'lucide-react';
import type {
  BuildConfig,
  PackageFormat,
  RuntimeMode,
  SiteInspectionResult,
  WindowPreset,
} from '../types';

interface ConfigPanelProps {
  config: BuildConfig;
  onChange: (next: BuildConfig) => void;
  siteInfo: SiteInspectionResult | null;
  isInspecting: boolean;
  inspectError: string | null;
  recentUrls: Array<{ url: string; label: string }>;
  onInspectUrl: (url: string, force?: boolean) => void;
}

const PRESET_URLS: Array<{ label: string; url: string }> = [
  { label: '太鼓さん次郎web', url: 'https://masaki0420.github.io/TJAplayer.html' },
  { label: 'YouTube', url: 'https://www.youtube.com/' },
  { label: 'Wikipedia', url: 'https://ja.wikipedia.org/' },
  { label: 'GitHub', url: 'https://github.com/' },
];

const FORMAT_OPTIONS: Array<{
  id: PackageFormat;
  title: string;
  subtitle: string;
}> = [
  {
    id: 'win-native-kit',
    title: 'Windows標準 .exe 生成キット',
    subtitle: 'Node.js不要・Windows 10/11標準コンパイラで単体 .exe を数秒生成（推奨）',
  },
  {
    id: 'electron-kit',
    title: 'Electron ポータブル .exe プロジェクト',
    subtitle: 'Chromium同梱の完全独立 .exe を出力（F11フルスクリーン対応・要Node.js）',
  },
  {
    id: 'shortcut-kit',
    title: '即時アプリ起動ショートカット (.lnk)',
    subtitle: 'コンパイル不要・デスクトップにEdge/Chromeアプリ起動アイコンを即作成',
  },
];

const WINDOW_PRESETS: Array<{ id: WindowPreset; label: string }> = [
  { id: '1280x720', label: '1280 × 720' },
  { id: '1600x900', label: '1600 × 900' },
  { id: '1920x1080', label: '1920 × 1080' },
  { id: 'fullscreen', label: 'フルスクリーン起動' },
];

export function ConfigPanel({
  config,
  onChange,
  siteInfo,
  isInspecting,
  inspectError,
  recentUrls,
  onInspectUrl,
}: ConfigPanelProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [iconError, setIconError] = useState<string | null>(null);

  const update = <K extends keyof BuildConfig>(key: K, value: BuildConfig[K]) => {
    onChange({ ...config, [key]: value });
  };

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onInspectUrl(config.targetUrl, false);
  };

  const handleSelectQuickUrl = (url: string) => {
    update('targetUrl', url);
    onInspectUrl(url, false);
  };

  const handleIconUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIconError(null);

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 256;
          canvas.height = 256;
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('Canvas context unavailable');
          ctx.clearRect(0, 0, 256, 256);

          const scale = Math.min(256 / img.width, 256 / img.height);
          const drawW = img.width * scale;
          const drawH = img.height * scale;
          const dx = (256 - drawW) / 2;
          const dy = (256 - drawH) / 2;
          ctx.drawImage(img, dx, dy, drawW, drawH);

          const dataUrl = canvas.toDataURL('image/png');
          const base64 = dataUrl.replace(/^data:image\/png;base64,/, '');
          update('customIconPngBase64', base64);
        } catch {
          setIconError('画像の変換に失敗しました。別のPNG/JPEG画像をお試しください。');
        }
      };
      img.onerror = () => {
        setIconError('画像を読み込めませんでした。');
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const activeIconSrc = config.customIconPngBase64
    ? `data:image/png;base64,${config.customIconPngBase64}`
    : siteInfo?.iconDataUrl || '';

  const formattedSize = siteInfo
    ? siteInfo.htmlBytes >= 1024 * 1024
      ? `${(siteInfo.htmlBytes / (1024 * 1024)).toFixed(2)} MB`
      : `${Math.max(1, Math.round(siteInfo.htmlBytes / 1024))} KB`
    : '---';

  const hasFlag = (flagName: string) =>
    Boolean(siteInfo?.detectedFlags.some((f) => f.flag === flagName));

  const showOfflineMismatchWarning =
    config.packageFormat !== 'shortcut-kit' &&
    config.runtimeMode === 'offline-embedded' &&
    siteInfo?.recommendedMode === 'online-live';

  const mergedQuickLinks = [
    ...PRESET_URLS,
    ...recentUrls.filter((r) => !PRESET_URLS.some((p) => p.url === r.url)),
  ].slice(0, 7);

  return (
    <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
      {/* 1. Target URL & Site Inspection */}
      <section className="p-6 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-slate-900">1. 対象Webサイトの指定</h2>
          <button
            type="button"
            onClick={() => onInspectUrl(config.targetUrl, true)}
            disabled={isInspecting}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${isInspecting ? 'animate-spin' : ''}`}
              aria-hidden="true"
            />
            <span>再解析</span>
          </button>
        </div>

        <form onSubmit={handleUrlSubmit} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            inputMode="url"
            value={config.targetUrl}
            onChange={(e) => update('targetUrl', e.target.value)}
            placeholder="https://example.com"
            aria-label="対象WebサイトのURL"
            className="flex-1 min-w-0 px-3.5 py-2.5 text-sm font-mono bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-red-600 focus:bg-white transition-colors"
          />
          <button
            type="submit"
            disabled={isInspecting}
            className="px-4 py-2.5 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            {isInspecting ? '解析中...' : 'サイト情報を取得'}
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-slate-500 mr-1">よく使うURL:</span>
          {mergedQuickLinks.map((preset) => {
            const active = config.targetUrl === preset.url;
            return (
              <button
                key={preset.url}
                type="button"
                onClick={() => handleSelectQuickUrl(preset.url)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {inspectError && (
          <div className="flex items-start gap-2 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{inspectError}</span>
          </div>
        )}

        {siteInfo && !inspectError && (
          <div className="flex items-center gap-3.5 pt-1 text-xs text-slate-600">
            {siteInfo.iconDataUrl && (
              <img
                src={siteInfo.iconDataUrl}
                alt={siteInfo.title}
                referrerPolicy="no-referrer"
                className="w-8 h-8 rounded-md border border-slate-200 shrink-0 object-contain bg-slate-900"
              />
            )}
            <div className="min-w-0 flex-1 flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="font-semibold text-slate-900 truncate max-w-[240px]">
                {siteInfo.title}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-slate-500 truncate max-w-[180px]">
                {siteInfo.hostname}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{formattedSize}</span>
              <span aria-hidden="true">·</span>
              <span>
                {siteInfo.recommendedMode === 'offline-embedded'
                  ? '単一HTML型（オフライン内蔵可）'
                  : 'Webサービス型（オンライン起動推奨）'}
              </span>
            </div>
          </div>
        )}
      </section>

      {/* 2. Output Format */}
      <section className="p-6 space-y-3.5">
        <h2 className="text-base font-semibold text-slate-900">2. .exe パッケージ方式</h2>
        <div className="space-y-2.5" role="radiogroup" aria-label=".exeパッケージ方式">
          {FORMAT_OPTIONS.map((opt) => {
            const selected = config.packageFormat === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => update('packageFormat', opt.id)}
                className={`w-full text-left px-4 py-3.5 rounded-lg border transition-colors duration-150 cursor-pointer flex items-start gap-3 ${
                  selected
                    ? 'border-red-600 bg-red-50/40'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`mt-1 w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                    selected ? 'border-red-600' : 'border-slate-300'
                  }`}
                >
                  {selected && <span className="w-2 h-2 rounded-full bg-red-600" />}
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-slate-900">{opt.title}</span>
                  <span className="block text-xs text-slate-600 mt-0.5 leading-relaxed">
                    {opt.subtitle}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 3. Application Metadata & Runtime Mode */}
      <section className="p-6 space-y-5">
        <h2 className="text-base font-semibold text-slate-900">3. アプリ名・動作モード設定</h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <label className="block space-y-1.5">
            <span className="block text-xs font-medium text-slate-700">アプリ表示タイトル</span>
            <input
              type="text"
              value={config.appName}
              onChange={(e) => update('appName', e.target.value)}
              placeholder="Web App"
              className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-red-600"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="block text-xs font-medium text-slate-700">生成される .exe ファイル名</span>
            <input
              type="text"
              value={config.exeFileName}
              onChange={(e) => update('exeFileName', e.target.value)}
              placeholder="WebApp.exe"
              className="w-full px-3.5 py-2 text-sm font-mono bg-white border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-red-600"
            />
          </label>
        </div>

        {config.packageFormat !== 'shortcut-kit' && (
          <div className="space-y-2">
            <span className="block text-xs font-medium text-slate-700">動作モード</span>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  {
                    id: 'online-live',
                    label: 'オンライン常時最新 (URL参照)',
                  },
                  {
                    id: 'offline-embedded',
                    label: 'オフライン内蔵 (.exe内包)',
                  },
                ] as Array<{ id: RuntimeMode; label: string }>
              ).map((mode) => {
                const active = config.runtimeMode === mode.id;
                return (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => update('runtimeMode', mode.id)}
                    className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap truncate cursor-pointer ${
                      active
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {mode.label}
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              {config.runtimeMode === 'offline-embedded'
                ? '単一ファイル構成のHTMLアプリを .exe 内部に結合し、オフライン環境でも起動できるようにします。'
                : '起動時に指定URLへ直接アクセスするため、動画サイト・ログインが必要なWebサービス・SPAアプリ全般で正常に動作します。'}
            </p>

            {showOfflineMismatchWarning && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5">
                <span>
                  このサイトは外部スクリプトや動的APIを使用しているため、「オンライン常時最新」モードが推奨されます。
                </span>
                <button
                  type="button"
                  onClick={() => update('runtimeMode', 'online-live')}
                  className="inline-flex items-center gap-1 font-semibold text-amber-950 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>推奨に切り替え</span>
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        )}

        <div className="space-y-2">
          <span className="block text-xs font-medium text-slate-700">起動時のウィンドウサイズ</span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-slate-100 rounded-lg">
            {WINDOW_PRESETS.map((preset) => {
              const active = config.windowPreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => update('windowPreset', preset.id)}
                  className={`px-2.5 py-2 text-xs font-medium tabular-nums rounded-md transition-colors whitespace-nowrap truncate cursor-pointer ${
                    active
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4. Launch & Optimization Options */}
      <section className="p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-900">
          4. 起動・パフォーマンス最適化オプション
        </h2>

        <div className="space-y-2.5">
          <label className="flex items-start gap-3 py-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={config.allowAutoplay}
              onChange={(e) => update('allowAutoplay', e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-red-600 rounded border-slate-300 cursor-pointer shrink-0"
            />
            <span className="min-w-0">
              <span className="block text-sm font-medium text-slate-900">
                音声・動画の自動再生を許可
              </span>
              <span className="block text-xs text-slate-500 mt-0.5">
                Web Audio API や動画プレイヤーの初回ブロックを防ぎ、起動直後から再生できるようにします。
              </span>
            </span>
          </label>

          <label className="flex items-start gap-3 py-1.5 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={config.unlockFps}
              onChange={(e) => update('unlockFps', e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-red-600 rounded border-slate-300 cursor-pointer shrink-0"
            />
            <span className="min-w-0">
              <span className="block text-sm font-medium text-slate-900">
                フレームレート上限解除 (120Hz / 144Hz以上)
              </span>
              <span className="block text-xs text-slate-500 mt-0.5">
                高リフレッシュレートモニターでの描画制限を解除します（ゲーム・アニメーション向け）。
              </span>
            </span>
          </label>

          {config.packageFormat === 'electron-kit' && (
            <label className="flex items-start gap-3 py-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={config.keepPopupsInApp}
                onChange={(e) => update('keepPopupsInApp', e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-red-600 rounded border-slate-300 cursor-pointer shrink-0"
              />
              <span className="min-w-0">
                <span className="block text-sm font-medium text-slate-900">
                  新規ウィンドウ・ログイン認証画面をアプリ内で開く
                </span>
                <span className="block text-xs text-slate-500 mt-0.5">
                  OAuthログインや外部ポップアップを既定ブラウザへ逃がさず、Electronアプリ内の別ウィンドウで開きます。
                </span>
              </span>
            </label>
          )}

          {hasFlag('lowlat') && (
            <label className="flex items-start gap-3 py-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={config.lowLatencyCanvas}
                onChange={(e) => update('lowLatencyCanvas', e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-red-600 rounded border-slate-300 cursor-pointer shrink-0"
              />
              <span className="min-w-0">
                <span className="block text-sm font-medium text-slate-900">
                  低遅延キャンバス描画 (?lowlat)
                </span>
                <span className="block text-xs text-slate-500 mt-0.5">
                  対象サイトで検出された低遅延モード（desynchronized: true）を有効化します。
                </span>
              </span>
            </label>
          )}

          {hasFlag('perf') && (
            <label className="flex items-start gap-3 py-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={config.perfHud}
                onChange={(e) => update('perfHud', e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-red-600 rounded border-slate-300 cursor-pointer shrink-0"
              />
              <span className="min-w-0">
                <span className="block text-sm font-medium text-slate-900">
                  パフォーマンスHUDを表示 (?perf)
                </span>
                <span className="block text-xs text-slate-500 mt-0.5">
                  画面上にFPSやフレーム遅延の計測表示を重ねます。
                </span>
              </span>
            </label>
          )}

          {hasFlag('touch=1') && (
            <label className="flex items-start gap-3 py-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={config.touchUi}
                onChange={(e) => update('touchUi', e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-red-600 rounded border-slate-300 cursor-pointer shrink-0"
              />
              <span className="min-w-0">
                <span className="block text-sm font-medium text-slate-900">
                  タッチ操作UIを常時表示 (?touch=1)
                </span>
                <span className="block text-xs text-slate-500 mt-0.5">
                  PC画面でもタッチ用UIを強制表示します。
                </span>
              </span>
            </label>
          )}
        </div>

        <label className="block space-y-1.5 pt-1">
          <span className="block text-xs font-medium text-slate-700">
            追加URLクエリパラメータ（任意）
          </span>
          <input
            type="text"
            value={config.customQueryString}
            onChange={(e) => update('customQueryString', e.target.value)}
            placeholder="例: lang=ja&theme=dark"
            className="w-full px-3.5 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-red-600 focus:bg-white"
          />
        </label>
      </section>

      {/* 5. Custom .ico Icon */}
      <section className="p-6 space-y-3.5">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-base font-semibold text-slate-900">5. アプリアイコン (.ico 自動生成)</h2>
          {config.customIconPngBase64 && (
            <button
              type="button"
              onClick={() => update('customIconPngBase64', undefined)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>サイトの標準アイコンに戻す</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-4">
          <div className="w-16 h-16 rounded-xl border border-slate-200 bg-slate-900 flex items-center justify-center overflow-hidden shrink-0">
            {activeIconSrc ? (
              <img
                src={activeIconSrc}
                alt="アプリアイコンプレビュー"
                referrerPolicy="no-referrer"
                className="w-12 h-12 object-contain"
              />
            ) : (
              <span className="text-xs text-slate-400">ICO</span>
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-2">
            <p className="text-xs text-slate-600 leading-relaxed">
              サイトのファビコン（PNG / ICO / Apple Touch Icon）から Windows 用のマルチ解像度{' '}
              <span className="font-mono tabular-nums">16×16 / 32×32 / 48×48 / 64×64</span> の{' '}
              <span className="font-mono">.ico</span> ファイルを自動生成します。
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp,image/svg+xml"
                onChange={handleIconUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>任意の画像から変更</span>
              </button>
            </div>
            {iconError && <p className="text-xs text-red-600">{iconError}</p>}
          </div>
        </div>
      </section>
    </div>
  );
}
