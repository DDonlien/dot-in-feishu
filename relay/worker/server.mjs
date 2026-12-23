// Optional Node.js 24 adapter for an existing HTTPS gateway or HTTP web function.
import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import {forward} from './index.mjs';

export function createRelay(site) {
  return createServer({requestTimeout:10000, headersTimeout:5000}, async (req, res) => {
    const reject = () => {
      res.writeHead(403, {'content-type':'application/json', connection:'close'});
      res.end('{"code":403}');
    };
    if (req.method !== 'POST' || req.url !== '/api/event') return reject();
    try {
      const headers = new Headers();
      for (const key of ['content-length','x-lark-request-timestamp','x-lark-request-nonce','x-lark-signature']) {
        if (typeof req.headers[key] === 'string') headers.set(key, req.headers[key]);
      }
      const request = new Request('http://localhost/api/event', {
        method:'POST', headers, body:Readable.toWeb(req), duplex:'half',
      });
      const result = await forward(request, site);
      res.writeHead(result.status, {'content-type':'application/json', 'cache-control':'no-store'});
      res.end(await result.text());
    } catch {
      if (!res.headersSent) reject();
      else res.destroy();
    }
  });
}

if (import.meta.main) {
  createRelay(process.env.FEISHUDOT_SITE).listen(Number(process.env.PORT || 9000), process.env.HOST || '127.0.0.1');
}
