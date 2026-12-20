import { afterEach, describe, expect, it, vi } from 'vitest';
import { cloudflareHealth } from '../src/services/cloudflareTransport';

describe('Cloudflare transport preview URL resolution', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('uses the same-origin Pages API proxy when no build-time API URL is set', async () => {
    vi.stubEnv('VITE_CLOUDFLARE_API_URL', '');
    const fetchMock = vi.fn(async () => new Response(
      JSON.stringify({ ok: true, service: 'bugichugi-pos-api' }),
      { status: 200, headers: { 'content-type': 'application/json' } },
    ));
    vi.stubGlobal('fetch', fetchMock);

    await expect(cloudflareHealth()).resolves.toEqual({ ok: true, service: 'bugichugi-pos-api' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/health');
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: 'include', cache: 'no-store' });
  });
});
