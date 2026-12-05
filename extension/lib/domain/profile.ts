import { z } from 'zod';
import { obj } from './event';
import { profileSchema, type Profile } from './types';

const identitySchema = z.object({
  mixId: z.string().min(1).max(512).regex(/^[^\s\u0000-\u001f\u007f]+$/),
});

/** Call only after a successful authenticated userInfo envelope, not on cached page data. */
export function parseUserProfile(raw: unknown): Profile | null {
  const identity = identitySchema.safeParse(raw);
  if (!identity.success) return null;
  // Maiseat may return an encrypted email. It is neither an auth failure nor display text.
  const data = obj(raw), email = profileSchema.shape.email.safeParse(data.email);
  return {
    connected: true, accountId: identity.data.mixId,
    nick: typeof data.nick === 'string' ? data.nick.slice(0, 1000) : '',
    email: email.success ? email.data : '',
  };
}

/** Ciphertext/email/nickname changes do not imply a different account. Unknown identity fails closed. */
export function sameAccount(before: Profile | undefined, after: Profile): boolean {
  return Boolean(before?.connected && after.connected && before.accountId && before.accountId === after.accountId);
}
