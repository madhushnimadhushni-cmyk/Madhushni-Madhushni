const WEAK_PINS = new Set([
  '000000',
  '111111',
  '222222',
  '333333',
  '444444',
  '555555',
  '666666',
  '777777',
  '888888',
  '999999',
  '123456',
  '654321',
  '123123',
  '112233',
  '012345',
  '543210',
]);

export function normalizeOwnerEmail(email: string | null | undefined): string {
  return String(email || '').trim().toLowerCase();
}

export function isAuthorizedOwnerEmail(
  candidateEmail: string | null | undefined,
  registeredOwnerEmail: string | null | undefined
): boolean {
  const candidate = normalizeOwnerEmail(candidateEmail);
  const registered = normalizeOwnerEmail(registeredOwnerEmail);
  if (!candidate || !registered) return false;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(registered)) return false;
  return candidate === registered;
}

export function isVerifiedMasterOwnerUser(opts: {
  email?: string | null;
  emailVerified?: boolean | null;
  masterEmail: string;
}): boolean {
  if (opts.emailVerified !== true) return false;
  return isAuthorizedOwnerEmail(opts.email, opts.masterEmail);
}

export function validateOwnerPin(pin: string): { valid: boolean; error?: string } {
  const cleaned = String(pin || '').trim();
  if (!/^\d{6}$/.test(cleaned)) {
    return { valid: false, error: 'Owner Security PIN must be exactly 6 digits.' };
  }
  if (WEAK_PINS.has(cleaned)) {
    return {
      valid: false,
      error: 'Choose a stronger 6-digit PIN (avoid 123456 or repeated digits).',
    };
  }
  return { valid: true };
}

export function validateOwnerPassword(password: string): { valid: boolean; error?: string } {
  const raw = String(password || '');
  if (raw.trim().length < 8) {
    return {
      valid: false,
      error: 'Master Owner Password must be at least 8 characters to protect your app.',
    };
  }
  return { valid: true };
}

export function maskRecoveryKey(key: string): string {
  const trimmed = String(key || '').trim();
  if (trimmed.length <= 8) return '••••••••';
  return `${trimmed.slice(0, 6)}••••••••${trimmed.slice(-4)}`;
}
