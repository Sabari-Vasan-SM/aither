import os from 'node:os';
import type { IncomingMessage, ServerResponse } from 'node:http';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

function collectBody(req: IncomingMessage): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function getLocalLanUrls(port: number): string[] {
  const interfaces = os.networkInterfaces();
  const urls: string[] = [];
  for (const list of Object.values(interfaces)) {
    if (!list) continue;
    for (const addr of list) {
      if (addr.family === 'IPv4' && !addr.internal) {
        urls.push(`http://${addr.address}:${port}`);
      }
    }
  }
  return urls;
}

function vercelApiDevPlugin(): Plugin {
  return {
    name: 'vercel-api-dev-bridge',
    configureServer(server) {
      server.middlewares.use(async (req: IncomingMessage, res: ServerResponse, next) => {
        const reqUrl = req.url ?? '/';
        if (!reqUrl.startsWith('/api/network') && !reqUrl.startsWith('/api/signal')) {
          return next();
        }

        const routeModule = reqUrl.startsWith('/api/network')
          ? '/api/network.ts'
          : '/api/signal.ts';

        try {
          const mod = (await server.ssrLoadModule(routeModule)) as Record<
            string,
            (request: Request) => Promise<Response>
          >;

          const method = (req.method ?? 'GET').toUpperCase();
          const handler = mod[method];
          if (typeof handler !== 'function') {
            res.statusCode = 405;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ error: 'Method not allowed' }));
            return;
          }

          const host = req.headers.host ?? 'localhost:5173';
          const fullUrl = `http://${host}${reqUrl}`;
          const headers = new Headers();
          for (const [k, v] of Object.entries(req.headers)) {
            if (typeof v === 'string') headers.set(k, v);
            else if (Array.isArray(v)) headers.set(k, v.join(', '));
          }
          if (!headers.has('x-forwarded-for') && req.socket.remoteAddress) {
            headers.set('x-forwarded-for', req.socket.remoteAddress);
          }

          const hasBody = method !== 'GET' && method !== 'HEAD';
          const rawBody = hasBody ? await collectBody(req) : undefined;
          const webReq = new Request(fullUrl, {
            method,
            headers,
            body: rawBody && rawBody.length > 0 ? new Uint8Array(rawBody) : undefined,
          });

          const webRes = await handler(webReq);
          res.statusCode = webRes.status;
          webRes.headers.forEach((value, key) => {
            res.setHeader(key, value);
          });
          const buf = Buffer.from(await webRes.arrayBuffer());
          res.end(buf);
        } catch (err) {
          console.error('[api-dev-bridge]', err);
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'Internal dev API error' }));
        }
      });

      const originalPrintUrls = server.printUrls;
      server.printUrls = () => {
        originalPrintUrls();
        const address = server.httpServer?.address();
        const port = typeof address === 'object' && address ? address.port : 5173;
        const lanUrls = getLocalLanUrls(port);
        if (lanUrls.length > 0) {
          console.log(`  ➜  LAN Wi-Fi: ${lanUrls.join(', ')}`);
        }
      };
    },
  };
}

export default defineConfig({
  plugins: [react(), vercelApiDevPlugin()],
  worker: {
    format: 'es',
  },
  build: {
    target: 'es2022',
    sourcemap: false,
  },
});
