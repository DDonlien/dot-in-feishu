export interface Env {
  DB: D1Database;
  FEISHU_OWNER_PUBLIC_JWK?:string;
  FEISHU_OBSERVATIONS?:string;
  FEISHU_OBSERVATION_TENANT?:string;
  FEISHU_DIRECT_ONLY?:string;
  // Explicitly approved group for owner-only direct quoted images; off by default.
  FEISHU_OWNER_QUOTED_IMAGES_GROUP?:string;
  APP_ID:string;
  FEISHU_APP_SECRET:string;
  FEISHU_ENCRYPT_KEY:string; FEISHU_VERIFY_TOKEN:string;
  BOT_ID:string;
  SENDER_ID:string;
  OWNER_USER_ID: string;
  SUBSCRIPTION_ENCRYPTION_KEY: string;
  CALLBACK_ALLOWED_ORIGINS: string;
  SITES_IDENTITY_VERIFIED: string;
}
export class Failure extends Error {
  constructor(public category: string, public retryAfter?: number, public requiredScopes?:string[]) { super(category); }
}
export function requireConfig(env: Env, keys: (keyof Env)[]) {
  if (keys.some(key => !env[key])) throw new Failure('configuration_missing');
}
export function owner(request: Request, env: Env) {
  requireConfig(env, ['OWNER_USER_ID']);
  if (env.SITES_IDENTITY_VERIFIED !== 'true') throw new Failure('identity_boundary_unverified');
  const principal = request.headers.get('oai-authenticated-user-id');
  if (!principal || principal !== env.OWNER_USER_ID) throw new Failure('unauthorized');
  return principal;
}
export async function boundedText(request: {body:ReadableStream<Uint8Array>|null}, max: number, expectedBytes?:number) {
  const reader = request.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = []; let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      length += value.byteLength;
      if (length > max) { await reader.cancel(); throw new Failure('body_too_large'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  if(expectedBytes!==undefined && length!==expectedBytes) throw new Failure("file_size_mismatch");
  const bytes = new Uint8Array(length); let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}
