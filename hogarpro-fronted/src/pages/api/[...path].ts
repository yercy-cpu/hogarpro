import type { APIRoute } from 'astro';

export const prerender = false;

// The development server uses Vite's proxy. The built Node server serves the same API path.
export const ALL: APIRoute = async ({ request, url }) => {
  const upstream = new URL(process.env.HOGARPRO_API_ORIGIN || 'http://127.0.0.1:3001');
  upstream.pathname = url.pathname;
  upstream.search = url.search;
  const headers = new Headers(request.headers);
  headers.delete('host');
  headers.delete('connection');
  headers.delete('transfer-encoding');
  headers.delete('accept-encoding');
  const options: RequestInit & { duplex: 'half' } = {
    method: request.method, headers, body: request.body, duplex: 'half',
    signal: request.signal, redirect: 'manual',
  };
  try {
    const response = await fetch(upstream, options);
    const responseHeaders = new Headers(response.headers);
    const cookies = response.headers.getSetCookie();
    responseHeaders.delete('set-cookie');
    for (const cookie of cookies) responseHeaders.append('set-cookie', cookie);
    for (const name of ['connection', 'keep-alive', 'transfer-encoding', 'content-encoding', 'content-length']) {
      responseHeaders.delete(name);
    }
    return new Response(response.body, { status: response.status, headers: responseHeaders });
  } catch {
    return Response.json({ error: 'No pudimos conectar con HogarPro. Inténtalo de nuevo en unos momentos.' }, { status: 502, headers: {'Cache-Control':'no-store'} });
  }
};
