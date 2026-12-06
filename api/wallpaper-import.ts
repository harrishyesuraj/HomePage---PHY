import type { IncomingMessage, ServerResponse } from 'node:http';
import { verifyFirebaseBearerToken } from './_lib/firebaseAuth.js';
import { fetchImportedWallpaper } from './_lib/wallpaperImport.js';

function sendJson(res: ServerResponse, status: number, body: Record<string, unknown>): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(JSON.stringify(body));
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    sendJson(res, 405, { error: 'Method not allowed.' });
    return;
  }

  const auth = await verifyFirebaseBearerToken(req.headers.authorization);
  if ('error' in auth) {
    sendJson(res, auth.status, { error: auth.error });
    return;
  }

  let rawUrl = '';
  try {
    const parsedReqUrl = new URL(req.url || '', 'http://localhost');
    rawUrl = parsedReqUrl.searchParams.get('url') ?? '';
  } catch {
    sendJson(res, 400, { error: 'Malformed request URL.' });
    return;
  }

  const result = await fetchImportedWallpaper(rawUrl, auth.uid);
  if (result.ok === false) {
    sendJson(res, result.status, { error: result.error, ...(result.code ? { code: result.code } : {}) });
    return;
  }

  res.statusCode = 200;
  res.setHeader('Content-Type', result.contentType);
  res.setHeader('Content-Length', String(result.buffer.byteLength));
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(result.buffer);
}
