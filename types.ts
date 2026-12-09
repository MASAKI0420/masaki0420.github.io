export type PackageFormat = 'win-native-kit' | 'electron-kit' | 'shortcut-kit';
export type RuntimeMode = 'offline-embedded' | 'online-live';
export type WindowPreset = '1280x720' | '1600x900' | '1920x1080' | 'fullscreen';
export type ActiveTab = 'builder' | 'preview' | 'code' | 'guide';

export interface SiteInspectionResult {
  url: string;
  hostname: string;
  title: string;
  description: string;
  htmlBytes: number;
  iconDataUrl: string;
  hasInlineJszipSupport: boolean;
  recommendedMode: RuntimeMode;
  iframeEmbeddable: boolean;
  frameBlockReason?: string;
  detectedFlags: Array<{
    flag: string;
    label: string;
    description: string;
  }>;
  externalScripts: string[];
  fetchedAt: string;
}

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
