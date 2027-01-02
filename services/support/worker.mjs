import { handle } from './inbox.ts';
import { page } from './page.mjs';

const headers = {
  'Content-Type': 'text/html; charset=UTF-8',
  'Cache-Control': 'no-store',
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
  'Permissions-Policy': 'camera=(), geolocation=(), microphone=()',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex',
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (['/', '/en/', '/en'].includes(url.pathname) && !url.search && ['GET', 'HEAD'].includes(request.method)) {
      return new Response(request.method === 'HEAD' ? null : page(url.pathname !== '/'), { headers });
    }
    try {
      return await handle(request, env);
    } catch {
      // No echo of inputs or third-party errors. Never promise delivery until the write succeeded.
      return Response.json({}, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    }
  },
};
