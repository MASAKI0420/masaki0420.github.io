import {
  CheckCircle2,
  Download,
  FileArchive,
  FileCode2,
  ImageDown,
  Loader2,
  Monitor,
} from 'lucide-react';
import type { BuildConfig, SiteInspectionResult } from '../types';

interface BuildSummaryPanelProps {
  config: BuildConfig;
  siteInfo: SiteInspectionResult | null;
  isBuilding: boolean;
  buildError: string | null;
  lastBuiltFilename: string | null;
  onBuildZip: () => void;
  onDownloadIco: () => void;
  onOpenPreview: () => void;
  onOpenCode: () => void;
}

export function BuildSummaryPanel({
  config,
  siteInfo,
  isBuilding,
  buildError,
  lastBuiltFilename,
  onBuildZip,
  onDownloadIco,
  onOpenPreview,
  onOpenCode,
}: BuildSummaryPanelProps) {
  const cleanExeName = (config.exeFileName.trim().replace(/\.exe$/i, '') || 'WebApp') + '.exe';
  const exeBase = cleanExeName.replace(/\.exe$/i, '');

  const archiveFiles: Array<{ path: string; note: string }> =
    config.packageFormat === 'win-native-kit'
      ? [
          { path: `${exeBase}_EXE_Kit/Build_EXE.bat`, note: 'ダブルクリックで .exe を生成' },
          { path: `${exeBase}_EXE_Kit/Launcher.cs`, note: 'C# ネイティブ起動ラッパー' },
          { path: `${exeBase}_EXE_Kit/app.ico`, note: 'マルチ解像度 Windows アイコン' },
          ...(config.runtimeMode === 'offline-embedded'
            ? [{ path: `${exeBase}_EXE_Kit/app.html`, note: '本体HTML オフライン同梱' }]
            : []),
          { path: `${exeBase}_EXE_Kit/README_使い方.txt`, note: '手順ガイド' },
        ]
      : config.packageFormat === 'electron-kit'
      ? [
          { path: `${exeBase}_EXE_Kit/Build_Electron_EXE.bat`, note: 'npm install & dist 実行' },
          { path: `${exeBase}_EXE_Kit/package.json`, note: 'electron-builder ポータブル構成' },
          { path: `${exeBase}_EXE_Kit/main.js`, note: 'ウィンドウ・F11・低遅延設定' },
          { path: `${exeBase}_EXE_Kit/build/icon.ico`, note: 'アプリ実行アイコン' },
          ...(config.runtimeMode === 'offline-embedded'
            ? [{ path: `${exeBase}_EXE_Kit/app/index.html`, note: 'オフライン同梱済みHTML' }]
            : []),
        ]
      : [
          { path: `${exeBase}_EXE_Kit/Create_App_Shortcut.bat`, note: 'デスクトップにアプリを作成' },
          { path: `${exeBase}_EXE_Kit/app.ico`, note: 'ショートカット用アイコン' },
          { path: `${exeBase}_EXE_Kit/README_使い方.txt`, note: '手順ガイド' },
        ];

  const estimatedSize =
    config.packageFormat === 'shortcut-kit'
      ? '約 35 KB'
      : config.runtimeMode === 'offline-embedded' && siteInfo
      ? siteInfo.htmlBytes >= 1024 * 1024
        ? `約 ${((siteInfo.htmlBytes + 180_000) / (1024 * 1024)).toFixed(2)} MB`
        : `約 ${Math.max(50, Math.round((siteInfo.htmlBytes + 40_000) / 1024))} KB`
      : '約 40 KB';

  return (
    <div className="space-y-5 lg:sticky lg:top-24">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-slate-900">パッケージ概要</h2>
          <p className="text-xs text-slate-500">
            現在の設定で生成されるファイル構成と仕様です。
          </p>
        </div>

        <dl className="divide-y divide-slate-100 text-sm border-y border-slate-100">
          <div className="py-2.5 flex items-center justify-between gap-4">
            <dt className="text-slate-500">出力ファイル</dt>
            <dd className="font-mono font-medium text-slate-900 truncate">{cleanExeName}</dd>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-4">
            <dt className="text-slate-500">方式</dt>
            <dd className="font-medium text-slate-900 text-right">
              {config.packageFormat === 'win-native-kit'
                ? 'Windows標準 (.NET csc)'
                : config.packageFormat === 'electron-kit'
                ? 'Electron ポータブル'
                : 'デスクトップアプリ (.lnk)'}
            </dd>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-4">
            <dt className="text-slate-500">実行データ</dt>
            <dd className="font-medium text-slate-900">
              {config.packageFormat === 'shortcut-kit' || config.runtimeMode === 'online-live'
                ? 'オンライン参照'
                : 'オフライン内蔵'}
            </dd>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-4">
            <dt className="text-slate-500">画面設定</dt>
            <dd className="font-mono tabular-nums text-slate-900">
              {config.windowPreset === 'fullscreen' ? 'Fullscreen' : config.windowPreset}
            </dd>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-4">
            <dt className="text-slate-500">推定ZIPサイズ</dt>
            <dd className="font-mono tabular-nums text-slate-900">{estimatedSize}</dd>
          </div>
        </dl>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-700">ZIP内の構成ファイル</span>
            <button
              type="button"
              onClick={onOpenCode}
              className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:text-red-700 cursor-pointer"
            >
              <FileCode2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>中身を確認</span>
            </button>
          </div>
          <ul className="bg-slate-50 border border-slate-200 rounded-lg divide-y divide-slate-200/80 text-xs">
            {archiveFiles.map((item) => (
              <li
                key={item.path}
                className="px-3 py-2 flex items-center justify-between gap-3"
              >
                <span className="font-mono text-slate-800 truncate">{item.path}</span>
                <span className="text-slate-500 whitespace-nowrap shrink-0">{item.note}</span>
              </li>
            ))}
          </ul>
        </div>

        {buildError && (
          <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
            {buildError}
          </div>
        )}

        {lastBuiltFilename && !buildError && (
          <div className="flex items-start gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3.5 py-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              <span className="font-mono font-medium">{lastBuiltFilename}</span>{' '}
              のダウンロードを開始しました。ZIPを展開して中の <span className="font-mono">.bat</span>{' '}
              を実行してください。
            </span>
          </div>
        )}

        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            onClick={onBuildZip}
            disabled={isBuilding}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 active:bg-red-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
          >
            {isBuilding ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <FileArchive className="w-4 h-4" aria-hidden="true" />
            )}
            <span>
              {isBuilding
                ? 'パッケージを生成しています...'
                : 'Windows用ビルドキット (.zip) をダウンロード'}
            </span>
          </button>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onDownloadIco}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
            >
              <ImageDown className="w-3.5 h-3.5" aria-hidden="true" />
              <span>app.ico のみ保存</span>
            </button>

            <button
              type="button"
              onClick={onOpenPreview}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
            >
              <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
              <span>画面をプレビュー</span>
            </button>
          </div>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
          <Download className="w-3.5 h-3.5 text-red-600" aria-hidden="true" />
          <span>保存データ・ログイン状態の保持</span>
        </div>
        <p className="text-xs text-slate-600 leading-relaxed">
          アプリごとに独立したプロファイルフォルダ（<span className="font-mono">%LOCALAPPDATA%</span>）と固定ローカルポートを割り当てるため、複数のサイトを{' '}
          <span className="font-mono">.exe</span> 化しても Cookie や保存データが混ざらず安全に保持されます。
        </p>
      </div>
    </div>
  );
}
