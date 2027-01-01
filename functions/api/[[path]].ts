interface PagesService {
  fetch(request: Request): Promise<Response>;
}

interface PagesEnv {
  CLOUDFLARE_API_URL?: string;
  POS_API?: PagesService;
}

interface PagesContext {
  request: Request;
  env: PagesEnv;
}

export const onRequest = async ({ request, env }: PagesContext): Promise<Response> => {
  const apiBase = String(env.CLOUDFLARE_API_URL || '').trim().replace(/\/+$/, '');
  if (!env.POS_API && (!apiBase || !/^https:\/\//i.test(apiBase))) {
    return new Response(JSON.stringify({ error: 'Staging API proxy is not configured.' }), {
      status: 503,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    });
  }

  const incoming = new URL(request.url);
  const target = env.POS_API
    ? new URL(incoming.pathname + incoming.search, 'https://pos-api.internal').toString()
    : apiBase + incoming.pathname + incoming.search;
  const headers = new Headers(request.headers);
  headers.delete('host');
  headers.set('x-forwarded-host', incoming.host);

  // The QA Worker intentionally accepts only explicitly allowlisted origins.
  // Pages preview deployment URLs are generated per build, so normalize only
  // requests arriving through this dedicated QA Pages project to its already
  // allowlisted stable origin before forwarding through the private service binding.
  if (
    incoming.hostname === 'bugichugi-pos-qa-preview.pages.dev' ||
    incoming.hostname.endsWith('.bugichugi-pos-qa-preview.pages.dev')
  ) {
    headers.set('origin', 'https://migration-cloudflare-only-ba.bugichugi-pos-qa-preview.pages.dev');
  }

  const upstreamRequest = new Request(target, {
    method: request.method,
    headers,
    body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
    redirect: 'manual',
  });

  try {
    // Prefer Cloudflare's internal service binding to avoid an external workers.dev
    // hop. Keep the URL fallback for local development and non-bound preview setups.
    const upstream = env.POS_API
      ? await env.POS_API.fetch(upstreamRequest)
      : await fetch(upstreamRequest);
    const responseHeaders = new Headers(upstream.headers);
    responseHeaders.set('cache-control', 'no-store');
    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: responseHeaders,
    });
  } catch (error) {
    console.error('Pages API proxy upstream request failed', error);
    return new Response(JSON.stringify({ error: 'Staging API is temporarily unavailable.' }), {
      status: 502,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    });
  }
};
