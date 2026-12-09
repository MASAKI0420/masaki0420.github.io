import { ShieldAlert } from 'lucide-react';
import type { BuildConfig } from '../types';

interface WindowsGuidePanelProps {
  config: BuildConfig;
  onDownload: () => void;
}

export function WindowsGuidePanel({ config, onDownload }: WindowsGuidePanelProps) {
  const cleanExeName = (config.exeFileName.trim().replace(/\.exe$/i, '') || 'WebApp') + '.exe';

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="space-y-1">
            <h2 className="text-lg font-semibold text-slate-900">
              Windows PC で .exe を作成・起動する手順
            </h2>
            <p className="text-sm text-slate-600">
              選択中の方式に合わせて、ダウンロード後すぐ実行できる流れを案内します。
            </p>
          </div>
          <button
            type="button"
            onClick={onDownload}
            className="px-4 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            キットをダウンロード
          </button>
        </div>

        <ol className="space-y-5">
          <li className="flex items-start gap-4">
            <span className="w-7 h-7 rounded-md bg-slate-900 text-white text-xs font-mono font-semibold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
              01
            </span>
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-slate-900">
                ZIPファイルを右クリックして「すべて展開」
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                ダウンロードした <span className="font-mono">.zip</span>{' '}
                をそのまま開くのではなく、必ず右クリック →「すべて展開」で通常のフォルダへ解凍してください。
              </p>
            </div>
          </li>

          <li className="flex items-start gap-4">
            <span className="w-7 h-7 rounded-md bg-slate-900 text-white text-xs font-mono font-semibold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
              02
            </span>
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-slate-900">
                {config.packageFormat === 'win-native-kit'
                  ? 'Build_EXE.bat をダブルクリックしてコンパイル'
                  : config.packageFormat === 'electron-kit'
                  ? 'Build_Electron_EXE.bat をダブルクリックしてビルド'
                  : 'Create_App_Shortcut.bat をダブルクリックして作成'}
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                {config.packageFormat === 'win-native-kit'
                  ? `Windows 10/11 標準搭載の .NET コンパイラが起動し、数秒で単体実行ファイル「${cleanExeName}」が同じフォルダに出力されます。Node.js 等の追加インストールは不要です。`
                  : config.packageFormat === 'electron-kit'
                  ? `Node.js 環境上で依存パッケージの取得と electron-builder が自動実行され、dist フォルダ内に独立型ポータブル .exe「${cleanExeName}」が生成されます。`
                  : 'デスクトップに専用アイコン付きのスタンドアロンアプリ起動ショートカットが即座に作成されます。'}
              </p>
            </div>
          </li>

          <li className="flex items-start gap-4">
            <span className="w-7 h-7 rounded-md bg-slate-900 text-white text-xs font-mono font-semibold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
              03
            </span>
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-slate-900">
                生成された {cleanExeName} を好きな場所へ移動して起動
              </h3>
              <p className="text-sm text-slate-600 leading-relaxed">
                「Windows標準 .exe 生成キット」で作成した{' '}
                <span className="font-mono">{cleanExeName}</span>{' '}
                は単体ファイルのまま動作するため、デスクトップやスタートメニューに置いて通常のアプリと同じように起動できます。
              </p>
            </div>
          </li>
        </ol>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
          <span>「WindowsによってPCが保護されました」と表示された場合</span>
        </div>
        <p className="text-sm text-slate-600 leading-relaxed">
          手元で生成した実行ファイルには企業向けの有償電子署名が付与されていないため、初回起動時に Microsoft Defender SmartScreen の確認画面が出る場合があります。その場合は画面内の「詳細情報」をクリックし、「実行」を選択して起動してください。
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2.5">
        <h3 className="text-sm font-semibold text-slate-900">
          サイトの性質に応じた動作モードの選び方
        </h3>
        <p className="text-sm text-slate-600 leading-relaxed">
          YouTube・GitHub・ニュースサイト・Webサービスなど、サーバー通信やログインを行うサイトは「オンライン常時最新」、単一HTMLで完結するブラウザゲームやツールは「オフライン内蔵」を選ぶと安定して動作します。
        </p>
      </div>
    </div>
  );
}
