import { createFallbackIconPng, extractPngFromIcoBuffer } from './icoBuilder.ts';

export interface SiteInspectionResult {
  url: string;
  hostname: string;
  title: string;
  description: string;
  htmlBytes: number;
  iconDataUrl: string;
  hasInlineJszipSupport: boolean;
  recommendedMode: 'offline-embedded' | 'online-live';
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

interface CachedPage {
  html: string;
  iconPngBase64: string;
  meta: SiteInspectionResult;
  expiresAt: number;
}

const pageCache = new Map<string, CachedPage>();
let cachedJszipSource: string | null = null;

export function normalizeInputUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

export function validatePublicHttpUrl(rawUrl: string): URL {
  const normalized = normalizeInputUrl(rawUrl);
  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new Error('有効なURL（例: https://example.com）を入力してください。');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('http または https のURLのみ指定できます。');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
    host.startsWith('169.254.')
  ) {
    throw new Error('ローカルネットワークやプライベートIPアドレスは指定できません。');
  }

  return parsed;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_m, code) => String.fromCharCode(Number(code)))
    .trim();
}

function extractIconCandidates(html: string, baseUrl: URL): string[] {
  const candidates: Array<{ href: string; priority: number }> = [];
  const linkRegex = /<link\b[^>]*>/gi;
  let match: RegExpExecArray | null;

  while ((match = linkRegex.exec(html)) !== null) {
    const tag = match[0];
    const relMatch = tag.match(/rel=["']([^"']+)["']/i);
    const hrefMatch = tag.match(/href=["']([^"']+)["']/i);
    if (!relMatch || !hrefMatch) continue;

    const rel = relMatch[1].toLowerCase();
    const href = decodeHtmlEntities(hrefMatch[1]);
    if (!href) continue;

    if (rel.includes('apple-touch-icon')) {
      candidates.push({ href, priority: 1 });
    } else if (rel.includes('icon')) {
      const isPngData = href.startsWith('data:image/png');
      const isPng = href.toLowerCase().includes('.png');
      const isSvg = href.toLowerCase().includes('.svg') || href.startsWith('data:image/svg');
      const priority = isPngData ? 0 : isPng ? 2 : isSvg ? 5 : 3;
      candidates.push({ href, priority });
    }
  }

  candidates.sort((a, b) => a.priority - b.priority);
  const urls = candidates.map((c) => c.href);

  // Always add standard root /favicon.ico and /favicon.png as fallbacks
  urls.push(new URL('/favicon.png', baseUrl.origin).toString());
  urls.push(new URL('/favicon.ico', baseUrl.origin).toString());

  return Array.from(new Set(urls));
}

function extractMeta(html: string, targetUrl: URL): {
  title: string;
  description: string;
  iconCandidates: string[];
  externalScripts: string[];
  detectedFlags: SiteInspectionResult['detectedFlags'];
  recommendedMode: 'offline-embedded' | 'online-live';
} {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const ogTitleMatch =
    html.match(/<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']*)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']*)["'][^>]+property=["']og:title["']/i);

  const rawTitle = titleMatch?.[1] || ogTitleMatch?.[1] || targetUrl.hostname;
  const title = decodeHtmlEntities(rawTitle).replace(/\s+/g, ' ').slice(0, 80) || targetUrl.hostname;

  const descMatch =
    html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i) ||
    html.match(/<meta[^>]+content=["']([^"']*)["'][^>]+name=["']description["']/i) ||
    html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']*)["']/i);
  const description = descMatch ? decodeHtmlEntities(descMatch[1]).slice(0, 200) : '';

  const iconCandidates = extractIconCandidates(html, targetUrl);

  const scripts: string[] = [];
  const scriptRegex = /<script[^>]+src=["']([^"']+)["'][^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = scriptRegex.exec(html)) !== null) {
    scripts.push(match[1]);
  }

  const detectedFlags: SiteInspectionResult['detectedFlags'] = [];
  if (html.includes('lowlat') && html.includes('desynchronized')) {
    detectedFlags.push({
      flag: 'lowlat',
      label: '低遅延キャンバス描画 (?lowlat)',
      description: 'Canvas 2Dコンテキストの desynchronized: true を有効化し描画遅延を抑えます。',
    });
  }
  if (html.includes('PERF_HUD') || /\[?&?#?\]?perf/.test(html)) {
    detectedFlags.push({
      flag: 'perf',
      label: 'パフォーマンスHUD (?perf)',
      description: 'フレームレートや描画負荷のデバッグ表示を有効化します。',
    });
  }
  if (html.includes('touch=1')) {
    detectedFlags.push({
      flag: 'touch=1',
      label: 'タッチ操作UI常時表示 (?touch=1)',
      description: 'PC画面でも画面上のタッチ操作UIを強制表示します。',
    });
  }

  // Self-contained single HTML apps (few external scripts, larger inline script/style) work offline;
  // multi-asset SPAs or dynamic websites work best in online-live mode.
  const hasSingleFileJszipOnly =
    scripts.length <= 2 &&
    html.length > 500_000 &&
    scripts.every((s) => s.includes('jszip') || s.startsWith('https://cdnjs.cloudflare.com'));
  const hasNoExternalScripts = scripts.length === 0 && !/<link[^>]+rel=["']stylesheet["']/i.test(html);
  const recommendedMode =
    hasSingleFileJszipOnly || hasNoExternalScripts ? 'offline-embedded' : 'online-live';

  return {
    title,
    description,
    iconCandidates,
    externalScripts: scripts,
    detectedFlags,
    recommendedMode,
  };
}

async function resolveIconPngBase64(
  iconCandidates: string[],
  baseUrl: URL,
  seedTitle: string
): Promise<string> {
  for (const href of iconCandidates) {
    if (href.startsWith('data:image/png;base64,')) {
      return href.slice('data:image/png;base64,'.length);
    }
    if (href.startsWith('data:')) {
      continue;
    }

    try {
      const iconUrl = new URL(href, baseUrl);
      validatePublicHttpUrl(iconUrl.toString());
      const res = await fetch(iconUrl.toString(), {
        headers: { 'User-Agent': 'Mozilla/5.0 WebToEXE-Studio/1.0' },
        signal: AbortSignal.timeout(4500),
      });
      if (!res.ok) continue;

      const ct = (res.headers.get('content-type') || '').toLowerCase();
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 32 || buf.length > 2 * 1024 * 1024) continue;

      // Check PNG magic bytes
      if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
        return buf.toString('base64');
      }

      // Check ICO magic bytes or content-type
      if (
        ct.includes('icon') ||
        iconUrl.pathname.toLowerCase().endsWith('.ico') ||
        (buf[0] === 0x00 && buf[1] === 0x00 && buf[2] === 0x01 && buf[3] === 0x00)
      ) {
        const extracted = extractPngFromIcoBuffer(buf);
        if (extracted) {
          return extracted.toString('base64');
        }
      }
    } catch {
      // Try next candidate
    }
  }

  return createFallbackIconPng(seedTitle || baseUrl.hostname).toString('base64');
}

function checkIframeEmbeddability(headers: Headers): {
  iframeEmbeddable: boolean;
  frameBlockReason?: string;
} {
  const xfo = (headers.get('x-frame-options') || '').toLowerCase();
  if (xfo.includes('deny') || xfo.includes('sameorigin')) {
    return {
      iframeEmbeddable: false,
      frameBlockReason: `対象サイトが X-Frame-Options: ${xfo.toUpperCase()} を設定しているため、ページ内の埋め込みプレビューが制限されています（生成する .exe アプリでは問題なく開けます）。`,
    };
  }

  const csp = (headers.get('content-security-policy') || '').toLowerCase();
  const frameAncestorsMatch = csp.match(/frame-ancestors\s+([^;]+)/);
  if (frameAncestorsMatch) {
    const directive = frameAncestorsMatch[1].trim();
    if (directive === "'none'" || directive === "'self'" || !directive.includes('*')) {
      return {
        iframeEmbeddable: false,
        frameBlockReason:
          '対象サイトの Content-Security-Policy (frame-ancestors) によりブラウザ内プレビューが制限されています（生成する .exe アプリでは問題なく開けます）。',
      };
    }
  }

  return { iframeEmbeddable: true };
}

export async function inspectAndCacheSite(rawUrl: string, forceRefresh = false): Promise<CachedPage> {
  const parsedUrl = validatePublicHttpUrl(rawUrl);
  const normalizedUrl = parsedUrl.toString();

  const existing = pageCache.get(normalizedUrl);
  if (!forceRefresh && existing && existing.expiresAt > Date.now()) {
    return existing;
  }

  const response = await fetch(normalizedUrl, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'ja,en-US;q=0.9,en;q=0.8',
    },
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    throw new Error(`対象サイトの取得に失敗しました (HTTP ${response.status})。`);
  }

  const finalUrl = new URL(response.url || normalizedUrl);
  const frameStatus = checkIframeEmbeddability(response.headers);
  const html = await response.text();
  if (html.length > 25 * 1024 * 1024) {
    throw new Error('対象HTMLのサイズが大きすぎます（上限 25MB）。');
  }

  const extracted = extractMeta(html, finalUrl);
  const iconPngBase64 = await resolveIconPngBase64(
    extracted.iconCandidates,
    finalUrl,
    extracted.title
  );

  const meta: SiteInspectionResult = {
    url: finalUrl.toString(),
    hostname: finalUrl.hostname,
    title: extracted.title,
    description: extracted.description,
    htmlBytes: Buffer.byteLength(html, 'utf8'),
    iconDataUrl: `data:image/png;base64,${iconPngBase64}`,
    hasInlineJszipSupport: extracted.externalScripts.some((s) => s.includes('jszip')),
    recommendedMode: extracted.recommendedMode,
    iframeEmbeddable: frameStatus.iframeEmbeddable,
    frameBlockReason: frameStatus.frameBlockReason,
    detectedFlags: extracted.detectedFlags,
    externalScripts: extracted.externalScripts,
    fetchedAt: new Date().toISOString(),
  };

  const cached: CachedPage = {
    html,
    iconPngBase64,
    meta,
    expiresAt: Date.now() + 10 * 60 * 1000,
  };
  pageCache.set(normalizedUrl, cached);
  pageCache.set(finalUrl.toString(), cached);
  return cached;
}

async function fetchJszipSource(): Promise<string | null> {
  if (cachedJszipSource) return cachedJszipSource;
  try {
    const res = await fetch('https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js', {
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      cachedJszipSource = await res.text();
      return cachedJszipSource;
    }
  } catch {
    // Ignore if unreachable
  }
  return null;
}

export async function prepareOfflineHtml(
  rawHtml: string,
  baseUrl: string,
  injectHeartbeat: boolean
): Promise<string> {
  let html = rawHtml;

  const jszipTagRegex = /<script[^>]+src=["']https:\/\/cdnjs\.cloudflare\.com\/ajax\/libs\/jszip\/[^"']+["'][^>]*>\s*<\/script>/i;
  if (jszipTagRegex.test(html)) {
    const jszipCode = await fetchJszipSource();
    if (jszipCode) {
      html = html.replace(
        jszipTagRegex,
        () => `<script>${jszipCode.replace(/<\/script>/gi, '<\\/script>')}</script>`
      );
    }
  }

  if (!/<base\s/i.test(html)) {
    html = html.replace(/<head([^>]*)>/i, `<head$1><base href="${baseUrl}">`);
  }

  if (injectHeartbeat) {
    const heartbeatScript = `
<script>
(function () {
  var ping = function () {
    try { fetch('/__ping', { method: 'POST', keepalive: true }).catch(function () {}); } catch (e) {}
  };
  setInterval(ping, 2500);
  window.addEventListener('pagehide', function () {
    try { navigator.sendBeacon('/__close', '1'); } catch (e) {}
  });
})();
</script>`;
    if (/<\/body>/i.test(html)) {
      html = html.replace(/<\/body>/i, `${heartbeatScript}\n</body>`);
    } else {
      html += heartbeatScript;
    }
  }

  return html;
}
