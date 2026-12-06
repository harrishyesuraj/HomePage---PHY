import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyFirebaseBearerToken } from './api/_lib/firebaseAuth.js';
import { resolveFaviconForUrl } from './api/_lib/faviconResolver.js';
import { fetchSuggestionsForEngine } from './api/_lib/suggestResolver.js';
import { fetchImportedWallpaper } from './api/_lib/wallpaperImport.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

app.use(express.json({ limit: '1mb' }));

interface AuthenticatedRequest extends Request {
  uid?: string;
}

async function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const auth = await verifyFirebaseBearerToken(req.headers.authorization);
  if ('error' in auth) {
    res.setHeader('Cache-Control', 'no-store');
    res.status(auth.status).json({ error: auth.error });
    return;
  }
  req.uid = auth.uid;
  next();
}

// =========================================================
// API ENDPOINTS (shared logic with /api/*.ts Vercel functions)
// =========================================================

// Authenticated favicon resolver: probes apple-touch-icon, largest favicon, then /favicon.ico
app.get('/api/favicon', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
  const result = await resolveFaviconForUrl(rawUrl);
  res.setHeader('Cache-Control', result.cacheControl);
  res.status(result.status).json(result.body);
});

// Authenticated live search suggestions proxy (returns JSON string[])
app.get('/api/suggest', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
  const rawQuery = typeof req.query.q === 'string' ? req.query.q : '';
  const rawEngine = typeof req.query.engine === 'string' ? req.query.engine : 'google';
  const result = await fetchSuggestionsForEngine(rawQuery, rawEngine, req.uid || 'anonymous');
  res.setHeader('Cache-Control', result.cacheControl);
  res.status(result.status).json(result.items);
});

// Authenticated wallpaper URL import proxy (HTTPS-only, SSRF-protected, <= 4 MB)
app.get('/api/wallpaper-import', requireFirebaseAuth, async (req: AuthenticatedRequest, res: Response) => {
  const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
  const result = await fetchImportedWallpaper(rawUrl, req.uid || 'anonymous');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (result.ok === false) {
    res.status(result.status).json({ error: result.error, ...(result.code ? { code: result.code } : {}) });
    return;
  }
  res.setHeader('Content-Type', result.contentType);
  res.status(200).send(result.buffer);
});

// Public health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ status: 'ok', timestamp: Date.now() });
});

// =========================================================
// VITE DEV MIDDLEWARE / STATIC ASSETS
// =========================================================
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.use('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server failed to start:', err);
});
