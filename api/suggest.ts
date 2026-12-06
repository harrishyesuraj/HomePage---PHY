import type { IncomingMessage, ServerResponse } from 'node:http';
import { verifyFirebaseBearerToken } from './_lib/firebaseAuth.js';
import { fetchGoogleSuggestions } from './_lib/suggestResolver.js';

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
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
    sendJson(res, 405, []);
    return;
  }

  const auth = await verifyFirebaseBearerToken(req.headers.authorization);
  if ('error' in auth) {
    sendJson(res, auth.status, { error: auth.error });
    return;
  }

  let rawQuery = '';
  try {
    const parsedReqUrl = new URL(req.url || '', 'http://localhost');
    rawQuery = parsedReqUrl.searchParams.get('q') ?? '';
  } catch {
    sendJson(res, 400, []);
    return;
  }

  const result = await fetchGoogleSuggestions(rawQuery, auth.uid);
  sendJson(res, result.status, result.items, result.cacheControl);
}
