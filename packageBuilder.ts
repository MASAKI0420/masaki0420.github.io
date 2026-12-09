import JSZip from 'jszip';
import { buildIcoFromPngBuffer, createFallbackIconPng } from './icoBuilder.ts';
import { inspectAndCacheSite, normalizeInputUrl, prepareOfflineHtml } from './siteInspector.ts';

export type PackageFormat = 'win-native-kit' | 'electron-kit' | 'shortcut-kit';
export type RuntimeMode = 'offline-embedded' | 'online-live';
export type WindowPreset = '1280x720' | '1600x900' | '1920x1080' | 'fullscreen';

export interface BuildConfig {
  targetUrl: string;
  appName: string;
  exeFileName: string;
  packageFormat: PackageFormat;
  runtimeMode: RuntimeMode;
  windowPreset: WindowPreset;
  lowLatencyCanvas: boolean;
  perfHud: boolean;
  touchUi: boolean;
  customQueryString: string;
  allowAutoplay: boolean;
  unlockFps: boolean;
  keepPopupsInApp: boolean;
  customIconPngBase64?: string;
}

export interface PreviewFile {
  filename: string;
  language: 'csharp' | 'batch' | 'javascript' | 'json' | 'text';
  content: string;
}

function sanitizeExeName(name: string): string {
  const cleaned = name
    .trim()
    .replace(/\.exe$/i, '')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, '_');
  return (cleaned || 'WebApp') + '.exe';
}

function sanitizeSafeId(name: string): string {
  const ascii = name.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32);
  return ascii || 'WebDesktopApp';
}

function computeDeterministicPort(seed: string): number {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return 45000 + (hash % 4000);
}

function escapeCSharpString(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function buildEffectiveParams(config: BuildConfig): URLSearchParams {
  const params = new URLSearchParams();
  if (config.customQueryString.trim()) {
    const raw = config.customQueryString.trim().replace(/^\?/, '');
    const custom = new URLSearchParams(raw);
    custom.forEach((v, k) => params.set(k, v));
  }
  if (config.lowLatencyCanvas) params.set('lowlat', '1');
  if (config.perfHud) params.set('perf', '1');
  if (config.touchUi) params.set('touch', '1');
  return params;
}

function buildTargetQueryUrl(rawBaseUrl: string, config: BuildConfig): string {
  const normalized = normalizeInputUrl(rawBaseUrl) || 'https://example.com';
  const url = new URL(normalized);
  const extra = buildEffectiveParams(config);
  extra.forEach((v, k) => url.searchParams.set(k, v));
  return url.toString();
}

function buildQuerySuffix(config: BuildConfig): string {
  const qs = buildEffectiveParams(config).toString();
  return qs ? `?${qs}` : '';
}

function getWindowDimensions(preset: WindowPreset): { width: number; height: number; fullscreen: boolean } {
  switch (preset) {
    case '1600x900':
      return { width: 1600, height: 900, fullscreen: false };
    case '1920x1080':
      return { width: 1920, height: 1080, fullscreen: false };
    case 'fullscreen':
      return { width: 1280, height: 720, fullscreen: true };
    case '1280x720':
    default:
      return { width: 1280, height: 720, fullscreen: false };
  }
}

function toCrlf(text: string): string {
  return text.replace(/\r?\n/g, '\r\n');
}

function withUtf8Bom(text: string): Buffer {
  const bom = Buffer.from([0xef, 0xbb, 0xbf]);
  return Buffer.concat([bom, Buffer.from(toCrlf(text), 'utf8')]);
}

function generateCSharpLauncher(config: BuildConfig): string {
  const safeId = sanitizeSafeId(config.exeFileName.replace(/\.exe$/i, ''));
  const basePort = computeDeterministicPort(safeId + config.targetUrl);
  const isOffline = config.runtimeMode === 'offline-embedded';
  const targetLiveUrl = buildTargetQueryUrl(config.targetUrl, config);
  const querySuffix = buildQuerySuffix(config);
  const winDim = getWindowDimensions(config.windowPreset);

  const browserArgs: string[] = [];
  if (config.allowAutoplay) browserArgs.push('--autoplay-policy=no-user-gesture-required');
  if (config.unlockFps) browserArgs.push('--disable-frame-rate-limit');
  if (winDim.fullscreen) {
    browserArgs.push('--start-fullscreen');
  } else {
    browserArgs.push(`--window-size=${winDim.width},${winDim.height}`);
  }
  browserArgs.push('--no-first-run');
  browserArgs.push('--no-default-browser-check');

  const extraFlagsLiteral = escapeCSharpString(browserArgs.join(' '));
  const portList = Array.from({ length: 10 }, (_, idx) => basePort + idx).join(', ');

  return `using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;

namespace WebToExeApp
{
    internal static class Program
    {
        private static readonly string AppTitle = "${escapeCSharpString(config.appName)}";
        private static readonly string AppId = "${escapeCSharpString(safeId)}";
        private static readonly bool OfflineMode = ${isOffline ? 'true' : 'false'};
        private static readonly string OnlineUrl = "${escapeCSharpString(targetLiveUrl)}";
        private static readonly string QuerySuffix = "${escapeCSharpString(querySuffix)}";
        private static readonly string ExtraBrowserFlags = "${extraFlagsLiteral}";

        private static HttpListener _listener;
        private static byte[] _htmlBytes;
        private static DateTime _lastActivity = DateTime.UtcNow;
        private static volatile bool _running = true;

        [STAThread]
        private static void Main()
        {
            string launchUrl = OnlineUrl;

            if (OfflineMode)
            {
                _htmlBytes = LoadEmbeddedHtml();
                if (_htmlBytes == null || _htmlBytes.Length == 0)
                {
                    MessageBox.Show(
                        "内蔵HTMLリソースが見つかりませんでした。",
                        AppTitle,
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error
                    );
                    return;
                }

                int port = StartLocalServer();
                if (port <= 0)
                {
                    MessageBox.Show(
                        "ローカルサーバーを起動できませんでした。",
                        AppTitle,
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Error
                    );
                    return;
                }

                launchUrl = string.Format("http://127.0.0.1:{0}/app.html{1}", port, QuerySuffix);
            }

            string browserExe = FindChromiumBrowser();
            string profileDir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                AppId,
                "BrowserProfile"
            );
            Directory.CreateDirectory(profileDir);

            Process proc = null;
            if (!string.IsNullOrEmpty(browserExe))
            {
                string args = string.Format(
                    "--app=\\"{0}\\" --user-data-dir=\\"{1}\\" {2}",
                    launchUrl,
                    profileDir,
                    ExtraBrowserFlags
                );
                ProcessStartInfo psi = new ProcessStartInfo(browserExe, args);
                psi.UseShellExecute = false;
                proc = Process.Start(psi);
            }
            else
            {
                ProcessStartInfo psi = new ProcessStartInfo(launchUrl);
                psi.UseShellExecute = true;
                proc = Process.Start(psi);
            }

            if (OfflineMode)
            {
                WaitUntilClosed(proc);
                _running = false;
                try
                {
                    if (_listener != null && _listener.IsListening)
                    {
                        _listener.Stop();
                        _listener.Close();
                    }
                }
                catch
                {
                }
            }
        }

        private static byte[] LoadEmbeddedHtml()
        {
            Assembly asm = Assembly.GetExecutingAssembly();
            using (Stream stream = asm.GetManifestResourceStream("EmbeddedApp.html"))
            {
                if (stream == null) return null;
                using (MemoryStream ms = new MemoryStream())
                {
                    stream.CopyTo(ms);
                    return ms.ToArray();
                }
            }
        }

        private static int StartLocalServer()
        {
            int[] candidatePorts = new int[] { ${portList} };

            for (int i = 0; i < candidatePorts.Length; i++)
            {
                int port = candidatePorts[i];
                try
                {
                    HttpListener listener = new HttpListener();
                    listener.Prefixes.Add(string.Format("http://127.0.0.1:{0}/", port));
                    listener.Start();
                    _listener = listener;
                    _lastActivity = DateTime.UtcNow;

                    Thread serverThread = new Thread(ServeLoop);
                    serverThread.IsBackground = true;
                    serverThread.Start();
                    return port;
                }
                catch
                {
                }
            }
            return -1;
        }

        private static void ServeLoop()
        {
            while (_running && _listener != null && _listener.IsListening)
            {
                try
                {
                    HttpListenerContext ctx = _listener.GetContext();
                    ThreadPool.QueueUserWorkItem(delegate(object state)
                    {
                        HandleRequest((HttpListenerContext)state);
                    }, ctx);
                }
                catch
                {
                    break;
                }
            }
        }

        private static void HandleRequest(HttpListenerContext ctx)
        {
            try
            {
                string path = ctx.Request.Url.AbsolutePath;
                if (path == "/__ping")
                {
                    _lastActivity = DateTime.UtcNow;
                    ctx.Response.StatusCode = 204;
                    ctx.Response.Close();
                    return;
                }

                if (path == "/__close")
                {
                    _lastActivity = DateTime.UtcNow.AddSeconds(-4);
                    ctx.Response.StatusCode = 204;
                    ctx.Response.Close();
                    return;
                }

                _lastActivity = DateTime.UtcNow;
                ctx.Response.StatusCode = 200;
                ctx.Response.ContentType = "text/html; charset=utf-8";
                ctx.Response.ContentLength64 = _htmlBytes.Length;
                ctx.Response.OutputStream.Write(_htmlBytes, 0, _htmlBytes.Length);
                ctx.Response.OutputStream.Close();
            }
            catch
            {
                try { ctx.Response.Abort(); } catch { }
            }
        }

        private static void WaitUntilClosed(Process browserProc)
        {
            if (browserProc != null)
            {
                while (!browserProc.HasExited)
                {
                    Thread.Sleep(500);
                }
            }

            while (_running)
            {
                if ((DateTime.UtcNow - _lastActivity).TotalSeconds > 6.0)
                {
                    break;
                }
                Thread.Sleep(500);
            }
        }

        private static string FindChromiumBrowser()
        {
            string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            string programFilesX86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
            string programFiles = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles);

            string[] candidates = new string[]
            {
                Path.Combine(programFilesX86, "Microsoft", "Edge", "Application", "msedge.exe"),
                Path.Combine(programFiles, "Microsoft", "Edge", "Application", "msedge.exe"),
                Path.Combine(localAppData, "Microsoft", "Edge", "Application", "msedge.exe"),
                Path.Combine(programFiles, "Google", "Chrome", "Application", "chrome.exe"),
                Path.Combine(programFilesX86, "Google", "Chrome", "Application", "chrome.exe"),
                Path.Combine(localAppData, "Google", "Chrome", "Application", "chrome.exe")
            };

            for (int i = 0; i < candidates.Length; i++)
            {
                if (!string.IsNullOrEmpty(candidates[i]) && File.Exists(candidates[i]))
                {
                    return candidates[i];
                }
            }
            return null;
        }
    }
}
`;
}

function generateWinNativeBat(config: BuildConfig): string {
  const exeName = sanitizeExeName(config.exeFileName);
  const isOffline = config.runtimeMode === 'offline-embedded';
  const resourceFlag = isOffline ? ' /resource:app.html,EmbeddedApp.html' : '';

  return `@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

echo ========================================================
echo  ${config.appName} (.exe) ビルドを開始します
echo ========================================================
echo.

set "CSC=%SystemRoot%\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe"
if not exist "%CSC%" set "CSC=%SystemRoot%\\Microsoft.NET\\Framework\\v4.0.30319\\csc.exe"

if not exist "%CSC%" (
  echo [エラー] .NET Framework の C# コンパイラ ^(csc.exe^) が見つかりませんでした。
  pause
  exit /b 1
)

echo 使用コンパイラ: "%CSC%"
echo 出力ファイル名: ${exeName}
echo.

"%CSC%" /nologo /target:winexe /optimize+ /utf8output /r:System.Windows.Forms.dll /win32icon:app.ico${resourceFlag} /out:"${exeName}" Launcher.cs

if errorlevel 1 (
  echo.
  echo [エラー] .exe のコンパイルに失敗しました。
  pause
  exit /b 1
)

echo.
echo [完了] ${exeName} を作成しました！
echo この ${exeName} 単体だけで動作するため、デスクトップ等へ移動して利用できます。
echo.
set /p RUNNOW="今すぐ ${exeName} を起動しますか？ (Y/N): "
if /i "%RUNNOW%"=="Y" start "" "%~dp0${exeName}"
`;
}

function generateElectronPackageJson(config: BuildConfig): string {
  const exeBase = sanitizeExeName(config.exeFileName).replace(/\.exe$/i, '');
  const safeId = sanitizeSafeId(exeBase).toLowerCase();

  return JSON.stringify(
    {
      name: safeId,
      version: '1.0.0',
      description: `${config.appName} Desktop Application`,
      main: 'main.js',
      scripts: {
        start: 'electron .',
        dist: 'electron-builder --win portable',
      },
      devDependencies: {
        electron: '^33.2.0',
        'electron-builder': '^25.1.8',
      },
      build: {
        appId: `io.github.web2exe.${safeId}`,
        productName: config.appName,
        artifactName: `${exeBase}.exe`,
        directories: {
          output: 'dist',
        },
        files: ['main.js', 'app/**/*', 'build/**/*'],
        win: {
          target: ['portable'],
          icon: 'build/icon.ico',
        },
      },
    },
    null,
    2
  );
}

function generateElectronMainJs(config: BuildConfig): string {
  const isOffline = config.runtimeMode === 'offline-embedded';
  const targetLiveUrl = buildTargetQueryUrl(config.targetUrl, config);
  const querySuffix = buildQuerySuffix(config);
  const winDim = getWindowDimensions(config.windowPreset);
  const safeId = sanitizeSafeId(config.exeFileName.replace(/\.exe$/i, ''));
  const basePort = computeDeterministicPort(safeId + config.targetUrl);

  return `const { app, BrowserWindow, Menu, shell } = require('electron');
const path = require('path');
const http = require('http');
const fs = require('fs');

${config.allowAutoplay ? "app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');" : ''}
${config.unlockFps ? "app.commandLine.appendSwitch('disable-frame-rate-limit');" : ''}

let mainWindow = null;
let localServer = null;

function startEmbeddedServer() {
  return new Promise((resolve) => {
    const htmlPath = path.join(__dirname, 'app', 'index.html');
    const htmlContent = fs.readFileSync(htmlPath);
    const server = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(htmlContent);
    });

    const tryListen = (port) => {
      server.once('error', () => {
        if (port < ${basePort + 20}) {
          tryListen(port + 1);
        } else {
          server.listen(0, '127.0.0.1', () => resolve(server));
        }
      });
      server.listen(port, '127.0.0.1', () => resolve(server));
    };

    tryListen(${basePort});
  });
}

async function createWindow() {
  Menu.setApplicationMenu(null);

  mainWindow = new BrowserWindow({
    width: ${winDim.width},
    height: ${winDim.height},
    fullscreen: ${winDim.fullscreen},
    title: ${JSON.stringify(config.appName)},
    icon: path.join(__dirname, 'build', 'icon.ico'),
    backgroundColor: '#0f172a',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F11') {
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
      event.preventDefault();
    }
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    ${
      config.keepPopupsInApp
        ? "return { action: 'allow' };"
        : "shell.openExternal(url);\n    return { action: 'deny' };"
    }
  });

  ${
    isOffline
      ? `localServer = await startEmbeddedServer();
  const { port } = localServer.address();
  await mainWindow.loadURL(\`http://127.0.0.1:\${port}/index.html${querySuffix}\`);`
      : `await mainWindow.loadURL(${JSON.stringify(targetLiveUrl)});`
  }
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (localServer) {
    localServer.close();
  }
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
`;
}

function generateElectronBat(config: BuildConfig): string {
  const exeName = sanitizeExeName(config.exeFileName);
  return `@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

echo ========================================================
echo  ${config.appName} (Electron ポータブル .exe) ビルド
echo ========================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [エラー] Node.js がインストールされていません。
  echo https://nodejs.org/ から LTS版 をインストールするか、
  echo Node.js 不要の「Windows標準 .exe 生成キット」をご利用ください。
  pause
  exit /b 1
)

echo [1/2] パッケージをインストール中...
call npm install
if errorlevel 1 (
  echo [エラー] npm install に失敗しました。
  pause
  exit /b 1
)

echo.
echo [2/2] ポータブル .exe を生成中...
call npm run dist
if errorlevel 1 (
  echo [エラー] electron-builder のビルドに失敗しました。
  pause
  exit /b 1
)

echo.
echo [完了] dist\\${exeName} が生成されました！
explorer dist
pause
`;
}

function generateShortcutBat(config: BuildConfig): string {
  const safeId = sanitizeSafeId(config.exeFileName.replace(/\.exe$/i, ''));
  const shortcutTitle = (config.appName || 'WebApp').replace(/[<>:"/\\|?*]/g, '_');
  const targetLiveUrl = buildTargetQueryUrl(config.targetUrl, config);
  const winDim = getWindowDimensions(config.windowPreset);

  const extraFlags: string[] = [];
  if (config.allowAutoplay) extraFlags.push('--autoplay-policy=no-user-gesture-required');
  if (config.unlockFps) extraFlags.push('--disable-frame-rate-limit');
  if (winDim.fullscreen) {
    extraFlags.push('--start-fullscreen');
  } else {
    extraFlags.push(`--window-size=${winDim.width},${winDim.height}`);
  }

  return `@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

set "BROWSER="
if exist "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" set "BROWSER=%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe"
if not defined BROWSER if exist "%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe" set "BROWSER=%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe"
if not defined BROWSER if exist "%LocalAppData%\\Microsoft\\Edge\\Application\\msedge.exe" set "BROWSER=%LocalAppData%\\Microsoft\\Edge\\Application\\msedge.exe"
if not defined BROWSER if exist "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" set "BROWSER=%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe"

if not defined BROWSER (
  echo [エラー] Microsoft Edge または Google Chrome が見つかりません。
  pause
  exit /b 1
)

set "DATADIR=%LocalAppData%\\${safeId}\\Profile"
set "ICONDIR=%LocalAppData%\\${safeId}"
if not exist "%ICONDIR%" mkdir "%ICONDIR%"
copy /y "%~dp0app.ico" "%ICONDIR%\\app.ico" >nul

powershell -NoProfile -ExecutionPolicy Bypass -Command "$ws = New-Object -ComObject WScript.Shell; $s = $ws.CreateShortcut([Environment]::GetFolderPath('Desktop') + '\\${shortcutTitle}.lnk'); $s.TargetPath = '%BROWSER%'; $s.Arguments = '--app=\"${targetLiveUrl}\" --user-data-dir=\"%DATADIR%\" ${extraFlags.join(' ')}'; $s.IconLocation = '%ICONDIR%\\app.ico'; $s.Description = '${shortcutTitle}'; $s.Save()"

echo.
echo [完了] デスクトップに「${shortcutTitle}」のアプリ起動アイコンを作成しました！
pause
`;
}

function generateReadme(config: BuildConfig): string {
  const exeName = sanitizeExeName(config.exeFileName);
  if (config.packageFormat === 'win-native-kit') {
    return `${config.appName} - Windows用 単体 .exe 生成キット
対象URL: ${normalizeInputUrl(config.targetUrl)}
================================================================

1. この ZIP ファイルをすべて任意のフォルダへ展開（解凍）してください。
   （※ZIPファイルを開いたまま直接 .bat を実行しないでください）

2. フォルダ内の「Build_EXE.bat」をダブルクリックしてください。
   Windows 10 / 11 に標準搭載されているコンパイラ（.NET csc.exe）を使い、
   数秒で単体実行ファイル「${exeName}」を生成します。
   ※ Node.js や Visual Studio などの追加ソフトは一切不要です。

3. 生成された「${exeName}」をデスクトップ等へ移動して起動できます。
   ${
     config.runtimeMode === 'offline-embedded'
       ? '（※オフライン内蔵モードのため、HTML本体が .exe 内部に埋め込まれており、単体ファイルのまま動作します）'
       : '（※オンライン参照モードのため、起動時に常に対象URLの最新ページを読み込みます）'
   }

4. Windows SmartScreen（「WindowsによってPCが保護されました」）が出た場合：
   署名なし自作 .exe の初回起動時に表示される仕様です。
   「詳細情報」→「実行」をクリックして起動してください。
`;
  }

  if (config.packageFormat === 'electron-kit') {
    return `${config.appName} - Electron ポータブル .exe ビルドプロジェクト
対象URL: ${normalizeInputUrl(config.targetUrl)}
================================================================

1. この ZIP ファイルをすべて任意のフォルダへ展開してください。
2. Node.js (https://nodejs.org/) が入っている環境で、
   「Build_Electron_EXE.bat」をダブルクリックしてください。
3. 完了すると dist フォルダに独立した「${exeName}」が生成されます。
   F11 キーでいつでもフルスクリーン切り替えが可能です。
`;
  }

  return `${config.appName} - デスクトップアプリ化ショートカット作成キット
対象URL: ${normalizeInputUrl(config.targetUrl)}
================================================================

1. この ZIP ファイルをすべて任意のフォルダへ展開してください。
2. 「Create_App_Shortcut.bat」をダブルクリックすると、
   デスクトップに専用アイコン付きのスタンドアロン起動ショートカットを作成します。
`;
}

export function getPreviewFiles(config: BuildConfig): PreviewFile[] {
  const exeName = sanitizeExeName(config.exeFileName);
  if (config.packageFormat === 'win-native-kit') {
    return [
      {
        filename: 'Build_EXE.bat',
        language: 'batch',
        content: generateWinNativeBat(config),
      },
      {
        filename: 'Launcher.cs',
        language: 'csharp',
        content: generateCSharpLauncher(config),
      },
      {
        filename: 'README_使い方.txt',
        language: 'text',
        content: generateReadme(config),
      },
    ];
  }

  if (config.packageFormat === 'electron-kit') {
    return [
      {
        filename: 'Build_Electron_EXE.bat',
        language: 'batch',
        content: generateElectronBat(config),
      },
      {
        filename: 'package.json',
        language: 'json',
        content: generateElectronPackageJson(config),
      },
      {
        filename: 'main.js',
        language: 'javascript',
        content: generateElectronMainJs(config),
      },
      {
        filename: 'README_使い方.txt',
        language: 'text',
        content: generateReadme(config),
      },
    ];
  }

  return [
    {
      filename: 'Create_App_Shortcut.bat',
      language: 'batch',
      content: generateShortcutBat(config),
    },
    {
      filename: 'README_使い方.txt',
      language: 'text',
      content: `${generateReadme(config)}\n生成予定アプリ: ${exeName}`,
    },
  ];
}

export async function resolveIconBuffers(
  targetUrl: string,
  customIconPngBase64?: string
): Promise<{ png: Buffer; ico: Buffer }> {
  let pngBuffer: Buffer;
  if (customIconPngBase64) {
    const cleaned = customIconPngBase64.replace(/^data:image\/\w+;base64,/, '');
    pngBuffer = Buffer.from(cleaned, 'base64');
  } else {
    try {
      const site = await inspectAndCacheSite(targetUrl);
      pngBuffer = Buffer.from(site.iconPngBase64, 'base64');
    } catch {
      pngBuffer = createFallbackIconPng(targetUrl);
    }
  }

  const icoBuffer = buildIcoFromPngBuffer(pngBuffer);
  return { png: pngBuffer, ico: icoBuffer };
}

export async function buildPackageZip(config: BuildConfig): Promise<{
  zipBuffer: Buffer;
  downloadFileName: string;
}> {
  const isOffline =
    config.packageFormat !== 'shortcut-kit' && config.runtimeMode === 'offline-embedded';
  const site = isOffline
    ? await inspectAndCacheSite(config.targetUrl)
    : await inspectAndCacheSite(config.targetUrl).catch(() => null);

  const { png, ico } = await resolveIconBuffers(config.targetUrl, config.customIconPngBase64);
  const exeBase = sanitizeExeName(config.exeFileName).replace(/\.exe$/i, '');

  const zip = new JSZip();
  const rootFolderName = `${exeBase}_EXE_Kit`;
  const folder = zip.folder(rootFolderName) || zip;

  if (config.packageFormat === 'win-native-kit') {
    folder.file('Build_EXE.bat', withUtf8Bom(generateWinNativeBat(config)));
    folder.file('Launcher.cs', withUtf8Bom(generateCSharpLauncher(config)));
    folder.file('app.ico', ico);
    folder.file('README_使い方.txt', withUtf8Bom(generateReadme(config)));

    if (isOffline && site) {
      const offlineHtml = await prepareOfflineHtml(site.html, site.meta.url, true);
      folder.file('app.html', Buffer.from(offlineHtml, 'utf8'));
    }

    const zipBuffer = await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });
    return { zipBuffer, downloadFileName: `${exeBase}_WindowsEXE_Kit.zip` };
  }

  if (config.packageFormat === 'electron-kit') {
    folder.file('package.json', Buffer.from(generateElectronPackageJson(config), 'utf8'));
    folder.file('main.js', Buffer.from(generateElectronMainJs(config), 'utf8'));
    folder.file('Build_Electron_EXE.bat', withUtf8Bom(generateElectronBat(config)));
    folder.file('README_使い方.txt', withUtf8Bom(generateReadme(config)));
    folder.file('build/icon.ico', ico);
    folder.file('build/icon.png', png);

    if (isOffline && site) {
      const offlineHtml = await prepareOfflineHtml(site.html, site.meta.url, false);
      folder.file('app/index.html', Buffer.from(offlineHtml, 'utf8'));
    }

    const zipBuffer = await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'DEFLATE',
      compressionOptions: { level: 6 },
    });
    return { zipBuffer, downloadFileName: `${exeBase}_Electron_Project.zip` };
  }

  folder.file('Create_App_Shortcut.bat', withUtf8Bom(generateShortcutBat(config)));
  folder.file('app.ico', ico);
  folder.file('README_使い方.txt', withUtf8Bom(generateReadme(config)));

  const zipBuffer = await zip.generateAsync({
    type: 'nodebuffer',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
  return { zipBuffer, downloadFileName: `${exeBase}_DesktopShortcut_Kit.zip` };
}
