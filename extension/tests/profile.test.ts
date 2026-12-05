import { describe, expect, it, vi } from 'vitest';
import { MaiseatApi, type Fetcher, type TransportHooks } from '../lib/api/client';
import { parseUserProfile, sameAccount } from '../lib/domain/profile';
import { blankProfile, profileSchema, type Profile } from '../lib/domain/types';

// Synthetic values only. Never read a HAR, browser storage or account credentials in tests.
const encryptedEmail = btoa('x'.repeat(48));
const accountId = 'synthetic-account';
const sid = 'synthetic_session_1234567890';
const hooks = (): TransportHooks => ({ prepareHeaders: vi.fn(async () => undefined), onSession: vi.fn(async () => undefined) });
const envelope = (data: unknown) => new Response(JSON.stringify({ code: '200', success: true, data }), { status: 200 });
const csrf = () => envelope({ xsrfToken: 'synthetic_csrf_token_1234', expireTime: 10 });
const profile = (overrides: Partial<Profile> = {}): Profile => ({ connected: true, nick: 'Synthetic', email: '', accountId, ...overrides });
function setup(response: Response) {
  const fetcher = vi.fn<Fetcher>().mockResolvedValueOnce(csrf()).mockResolvedValueOnce(response);
  const api = new MaiseatApi(hooks(), fetcher, 0), trace = vi.fn();
  api.setSession(sid); api.onTrace = trace;
  return { api, fetcher, trace };
}

describe('profile parsing and account identity, pure Node', () => {
  it('accepts authenticated identity with encrypted email without exposing ciphertext', () => {
    const result = parseUserProfile({ mixId: accountId, nick: 'Synthetic', email: encryptedEmail });
    expect(result).toEqual(profile());
    expect(profileSchema.safeParse(result).success).toBe(true);
    expect(JSON.stringify(result)).not.toContain(encryptedEmail);
  });

  it.each([undefined, null, '', 'not-an-email', 123])('does not use optional email %j to decide authentication', email => {
    expect(parseUserProfile({ mixId: accountId, email })).toEqual(profile({ nick: '' }));
  });

  it('retains a valid plaintext display email without treating it as identity', () => {
    expect(parseUserProfile({ mixId: accountId, nick: 'Synthetic', email: 'synthetic@example.invalid' })).toEqual(profile({ email: 'synthetic@example.invalid' }));
  });

  it.each([undefined, null, '', '   ', 'with spaces', 'bad\r\nheader', 123, {}, 'x'.repeat(513)])('rejects invalid account identity %j', mixId => {
    expect(parseUserProfile({ mixId, email: 'synthetic@example.invalid' })).toBeNull();
  });

  it('does not reject authenticated identity because optional nickname is missing or malformed', () => {
    expect(parseUserProfile({ mixId: accountId, nick: 123 })).toEqual(profile({ nick: '' }));
    expect(parseUserProfile({ mixId: accountId, nick: 'x'.repeat(1001) })?.nick).toHaveLength(1000);
  });

  it('compares accounts by stable identity, not nickname or changing/missing email', () => {
    expect(sameAccount(profile({ nick: 'Before', email: 'before@example.invalid' }), profile({ nick: 'After', email: '' }))).toBe(true);
    expect(sameAccount(profile(), profile({ accountId: 'another-account' }))).toBe(false);
    expect(sameAccount(profile({ email: 'same@example.invalid' }), profile({ accountId: 'another-account', email: 'same@example.invalid' }))).toBe(false);
  });

  it('fails closed for a disconnected or legacy profile without account identity', () => {
    expect(sameAccount(undefined, profile())).toBe(false);
    expect(sameAccount(blankProfile(), profile())).toBe(false);
    expect(sameAccount(profile(), blankProfile())).toBe(false);
    const legacy = profileSchema.parse({ connected: true, nick: 'Synthetic', email: '' });
    expect(legacy.accountId).toBe('');
    expect(sameAccount(legacy, legacy)).toBe(false);
  });
});

describe('authenticated userInfo regression, mocked fetch only, no network/browser', () => {
  it('connects with encrypted email, preserves SID and sends mix-uid on the next request', async () => {
    const { api, fetcher, trace } = setup(envelope({ mixId: accountId, nick: 'Synthetic', email: encryptedEmail }));
    fetcher.mockResolvedValueOnce(envelope({ systemTimestamp: Date.now() }));

    await expect(api.readProfile()).resolves.toEqual(profile());
    await api.syncClock();
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(fetcher.mock.calls[2]?.[1].headers).toMatchObject({ sid, 'mix-uid': accountId });
    expect(trace).toHaveBeenCalledWith(expect.objectContaining({ path: 'maiseat/user/userInfo', status: 200, code: '200' }));
    expect(JSON.stringify(trace.mock.calls)).not.toContain(encryptedEmail);
  });

  it('reports malformed successful userInfo as PROFILE_RESPONSE, not expired authentication', async () => {
    const { api, fetcher, trace } = setup(envelope({ mixId: accountId, nick: 'Synthetic', email: encryptedEmail }));
    fetcher.mockResolvedValueOnce(envelope({ email: 'synthetic@example.invalid' }));
    await api.readProfile();

    await expect(api.readProfile()).rejects.toMatchObject({ name: 'ApiError', code: 'PROFILE_RESPONSE', status: 200 });
    expect(api.profile).toEqual(blankProfile());
    expect(trace).toHaveBeenLastCalledWith(expect.objectContaining({ path: 'maiseat/user/userInfo', status: 200, code: 'PROFILE_RESPONSE' }));
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it.each(['HTTP 401', 'API 1005'] as const)('still rejects real authentication failure (%s) and clears verified identity', async kind => {
    const { api, fetcher, trace } = setup(envelope({ mixId: accountId, nick: 'Synthetic', email: encryptedEmail }));
    await api.readProfile();
    fetcher.mockResolvedValueOnce(kind === 'HTTP 401'
      ? new Response('', { status: 401 })
      : new Response(JSON.stringify({ code: '1005', success: false, data: { mixId: accountId, email: 'synthetic@example.invalid' } }), { status: 200 }));

    await expect(api.readProfile()).rejects.toMatchObject({ name: 'ApiError', code: '1005', status: kind === 'HTTP 401' ? 401 : 200 });
    expect(api.profile).toEqual(blankProfile());
    expect(trace).toHaveBeenLastCalledWith(expect.objectContaining({ code: '1005' }));
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it('clears the memory-only account identity on disconnect and when replacing a SID', async () => {
    const { api, fetcher } = setup(envelope({ mixId: accountId, email: encryptedEmail }));
    await api.readProfile();
    api.clear(); expect(api.profile).toEqual(blankProfile());
    fetcher.mockResolvedValueOnce(csrf()).mockResolvedValueOnce(envelope({ mixId: accountId, email: encryptedEmail }));
    api.setSession(sid); await api.readProfile();
    api.setSession('another_synthetic_session_123456');
    expect(api.profile).toEqual(blankProfile());
  });
});
