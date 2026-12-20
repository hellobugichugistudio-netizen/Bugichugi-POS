interface PagesEnv {
  CLOUDFLARE_API_URL?: string;
}

interface PagesContext {
  request: Request;
  env: PagesEnv;
}

export const onRequest = async ({ request, env }: PagesContext): Promise<Response> => {
  const apiBase = String(env.CLOUDFLARE_API_URL || '').trim().replace(/\/+$/, '');
  if (!apiBase || !/^https:\/\//i.test(apiBase)) {
    return new Response(JSON.stringify({ error: 'Staging API proxy is not configured.' }), {
      status: 503,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    });
  }

  const incoming = new URL(request.url);
  const target = `${apiBase}${incoming.pathname}${incoming.search}`;
  const forwarded = new Request(target, request);
  const headers = new Headers(forwarded.headers);
  headers.delete('host');
  headers.set('x-forwarded-host', incoming.host);

  const upstreamRequest = new Request(target, {
    method: request.method,
    headers,
    body: request.method === 'GET' || request.method === 'HEAD' ? undefined : forwarded.body,
    redirect: 'manual',
  });
  const upstream = await fetch(upstreamRequest);
  const responseHeaders = new Headers(upstream.headers);
  responseHeaders.set('cache-control', 'no-store');
  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: responseHeaders,
  });
};
