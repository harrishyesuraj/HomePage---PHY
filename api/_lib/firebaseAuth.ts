import { createRemoteJWKSet, jwtVerify } from 'jose';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const FIREBASE_JWKS = createRemoteJWKSet(
  new URL(
    'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com',
  ),
);

let cachedProjectId: string | null = null;

/**
 * Resolves the Firebase project ID from environment variables first,
 * falling back to firebase-applet-config.json bundled alongside the app.
 */
export function resolveFirebaseProjectId(): string {
  const envId =
    process.env.FIREBASE_PROJECT_ID?.trim() || process.env.VITE_FIREBASE_PROJECT_ID?.trim();
  if (envId) return envId;

  if (cachedProjectId !== null) return cachedProjectId;

  const candidates = [
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
    path.resolve(__dirname, '..', '..', 'firebase-applet-config.json'),
  ];

  for (const configPath of candidates) {
    if (!fs.existsSync(configPath)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as { projectId?: string };
      if (parsed.projectId?.trim()) {
        cachedProjectId = parsed.projectId.trim();
        return cachedProjectId;
      }
    } catch {
      // Ignore parse errors and try next candidate
    }
  }

  cachedProjectId = '';
  return '';
}

export type FirebaseAuthResult =
  | { ok: true; uid: string }
  | { ok: false; status: number; error: string };

/**
 * Verifies a Firebase ID token from an Authorization: Bearer <token> header
 * using Google's RS256 public JWKS endpoint.
 */
export async function verifyFirebaseBearerToken(
  authHeader: string | string[] | undefined,
): Promise<FirebaseAuthResult> {
  const projectId = resolveFirebaseProjectId();
  if (!projectId) {
    return {
      ok: false,
      status: 503,
      error: 'Firebase project ID not configured on server.',
    };
  }

  const rawHeader = Array.isArray(authHeader) ? authHeader[0] : authHeader;
  if (!rawHeader || !rawHeader.startsWith('Bearer ')) {
    return {
      ok: false,
      status: 401,
      error: 'Missing Authorization Bearer token.',
    };
  }

  const token = rawHeader.slice(7).trim();
  if (!token || token.length > 8192) {
    return {
      ok: false,
      status: 401,
      error: 'Invalid token format.',
    };
  }

  try {
    const { payload } = await jwtVerify(token, FIREBASE_JWKS, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
      algorithms: ['RS256'],
    });

    if (typeof payload.sub !== 'string' || !payload.sub) {
      return {
        ok: false,
        status: 401,
        error: 'Invalid token subject.',
      };
    }

    return { ok: true, uid: payload.sub };
  } catch {
    return {
      ok: false,
      status: 401,
      error: 'Invalid or expired Firebase ID token.',
    };
  }
}
