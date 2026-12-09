import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { inspectAndCacheSite } from './server/siteInspector.ts';
import {
  buildPackageZip,
  getPreviewFiles,
  resolveIconBuffers,
  type BuildConfig,
} from './server/packageBuilder.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '6mb' }));

  app.get('/api/inspect', async (req, res) => {
    const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
    const force = req.query.refresh === '1';
    if (!rawUrl) {
      res.status(400).json({ error: 'URLパラメータが必要です。' });
      return;
    }

    try {
      const cached = await inspectAndCacheSite(rawUrl, force);
      res.json(cached.meta);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'サイトの解析に失敗しました。';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/preview-code', (req, res) => {
    try {
      const config = req.body as BuildConfig;
      const files = getPreviewFiles(config);
      res.json({ files });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'コード生成に失敗しました。';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/download-ico', async (req, res) => {
    try {
      const { targetUrl, customIconPngBase64 } = req.body as {
        targetUrl?: string;
        customIconPngBase64?: string;
      };
      const { ico } = await resolveIconBuffers(
        targetUrl || 'https://masaki0420.github.io/TJAplayer.html',
        customIconPngBase64
      );
      res.setHeader('Content-Type', 'image/x-icon');
      res.setHeader('Content-Disposition', 'attachment; filename="app.ico"');
      res.send(ico);
    } catch (err) {
      const message = err instanceof Error ? err.message : '.ico の生成に失敗しました。';
      res.status(400).json({ error: message });
    }
  });

  app.post('/api/build-package', async (req, res) => {
    try {
      const config = req.body as BuildConfig;
      const { zipBuffer, downloadFileName } = await buildPackageZip(config);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename*=UTF-8''${encodeURIComponent(downloadFileName)}`
      );
      res.send(zipBuffer);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'ビルドキットの作成に失敗しました。';
      res.status(400).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
