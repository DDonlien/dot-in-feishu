// Web-standard Fetch handler. Only Sites can authenticate or decrypt events.
const limit = 300000;
const error = code => Response.json({code}, {status: code});

async function readEnvelope(request) {
  if (!request.body || Number(request.headers.get('content-length')) > limit) return;
  const reader = request.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const {done, value} = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const part of chunks) {
    bytes.set(part, offset);
    offset += part.byteLength;
  }
  const packet = JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(bytes));
  if (typeof packet?.encrypt !== 'string' || !packet.encrypt) return;
  return {bytes, legacy: packet.encrypt.startsWith('v1.')};
}

export async function forward(request, site) {
  if (request.method !== 'POST' || new URL(request.url).pathname !== '/api/event') return error(403);
  const envelope = await readEnvelope(request).catch(() => undefined);
  if (!envelope) return error(403);
  if (typeof site !== 'string' || !/^https:\/\/(?:[a-z0-9-]+\.)+chatgpt\.site$/.test(site)) return error(503);
  const headers = new Headers({'Content-Type':'application/json'});
  for (const name of ['x-lark-request-timestamp', 'x-lark-request-nonce', 'x-lark-signature']) {
    if (request.headers.has(name)) headers.set(name, request.headers.get(name));
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), envelope.legacy ? 7000 : 2600);
  try {
    const result = await fetch(site + '/feishu/webhook', {
      method:'POST', body:envelope.bytes, headers, redirect:'manual', signal:controller.signal,
    });
    if (!result.ok) return error(result.status >= 400 ? result.status : 502);
    const data = await result.json();
    if (typeof data.challenge === 'string') return Response.json({challenge:data.challenge});
    return data.code === 0 ? Response.json({code:0}) : error(403);
  } catch {
    return error(502);
  } finally {
    clearTimeout(timer);
  }
}

export default {
  fetch(request, env) {
    return forward(request, env.FEISHUDOT_SITE);
  },
};
