import type { IncomingMessage, ServerResponse } from 'node:http';
import { verifyFirebaseBearerToken } from './_lib/firebaseAuth.js';
import { resolveFaviconForUrl } from './_lib/faviconResolver.js';

function sendJson(
  res: ServerResponse,
  status: number,
  body: Record<string, unknown>,
  cacheControl = 'no-store',
): void {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', cacheControl);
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

  const result = await resolveFaviconForUrl(rawUrl);
  sendJson(res, result.status, result.body, result.cacheControl);
}
