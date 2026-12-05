import { afterEach, describe, expect, it, vi } from 'vitest';
import { MaiseatApi, type Fetcher, type TransportHooks } from '../lib/api/client';

const hooks = (): TransportHooks => ({ prepareHeaders: vi.fn(async () => undefined), onSession: vi.fn(async () => undefined) });
const envelope = (data: unknown) => new Response(JSON.stringify({ code: '200', success: true, data }), { status: 200 });
const clockResponse = () => envelope({ systemTimestamp: Date.now() });

afterEach(() => { vi.unstubAllGlobals(); });

describe('API transport regression, mocked fetch only, no browser/network', () => {
  it('calls default native-style fetch with the global receiver', async () => {
    const fetcher = vi.fn(function (this: unknown, _input: string, _init: RequestInit) {
      if (this !== globalThis) throw new TypeError('Illegal invocation');
      return Promise.resolve(clockResponse());
    });
    vi.stubGlobal('fetch', fetcher);
    const transport = hooks(), api = new MaiseatApi(transport);
    const trace = vi.fn(); api.onTrace = trace;

    expect(Number.isFinite(await api.syncClock())).toBe(true);
    expect(transport.prepareHeaders).toHaveBeenCalledWith('');
    expect(fetcher).toHaveBeenCalledExactlyOnceWith('https://rest.maiseat.com/api/system/time', expect.objectContaining({
      method: 'GET', credentials: 'omit', redirect: 'error', body: undefined,
    }));
    expect(trace).toHaveBeenCalledWith(expect.objectContaining({ path: 'system/time', status: 200, code: '200' }));
  });

  it.each(['throw', 'reject'] as const)('identifies fetch receiver errors (%s) without exposing raw error text', async mode => {
    const fetcher: Fetcher = () => {
      const error = new TypeError('Illegal invocation: synthetic-secret-not-for-logs');
      if (mode === 'throw') throw error;
      return Promise.reject(error);
    };
    const api = new MaiseatApi(hooks(), fetcher, 0), trace = vi.fn(); api.onTrace = trace;

    await expect(api.syncClock()).rejects.toMatchObject({
      name: 'ApiError', code: 'FETCH_CONTEXT', status: 0,
      message: 'Lỗi nội bộ extension khi gọi fetch. Cập nhật hoặc tải lại extension và trang Maiseat.',
    });
    expect(trace).toHaveBeenCalledWith(expect.objectContaining({ path: 'system/time', status: 0, code: 'FETCH_CONTEXT' }));
    expect(JSON.stringify(trace.mock.calls)).not.toContain('synthetic-secret');
  });

  it.each([
    { error: new TypeError('Failed to fetch'), code: 'NETWORK' },
    { error: new DOMException('Synthetic timeout', 'TimeoutError'), code: 'TIMEOUT' },
  ])('preserves $code classification and never retries the request', async ({ error, code }) => {
    const fetcher = vi.fn<Fetcher>().mockRejectedValue(error);
    const api = new MaiseatApi(hooks(), fetcher, 0), trace = vi.fn(); api.onTrace = trace;

    await expect(api.syncClock()).rejects.toMatchObject({ name: 'ApiError', code, status: 0 });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(trace).toHaveBeenCalledWith(expect.objectContaining({ status: 0, code }));
  });

  it('keeps HTTP errors separate from fetch receiver errors', async () => {
    const fetcher = vi.fn<Fetcher>().mockResolvedValue(new Response('', { status: 403 }));
    const api = new MaiseatApi(hooks(), fetcher, 0);

    await expect(api.syncClock()).rejects.toMatchObject({ name: 'ApiError', code: 'BLOCKED', status: 403 });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('never replays an order POST after a fetch receiver error', async () => {
    const fetcher = vi.fn<Fetcher>()
      .mockResolvedValueOnce(envelope({ xsrfToken: 'synthetic_csrf_token_1234', expireTime: 10 }))
      .mockRejectedValue(new TypeError('Illegal invocation'));
    const api = new MaiseatApi(hooks(), fetcher, 0);

    await expect(api.call('maiseat/submitOrder', 'POST', {})).rejects.toMatchObject({ code: 'FETCH_CONTEXT' });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls.map(([url, init]) => [new URL(url).pathname, init.method])).toEqual([
      ['/api/getCsrfToken', 'GET'], ['/api/maiseat/submitOrder', 'POST'],
    ]);
  });
});
