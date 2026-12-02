import crypto from 'node:crypto';

export const QR_ROTATION_SECONDS = 30;

function computeTokenForWindow(sessionId, secret, windowIndex) {
  return crypto
    .createHmac('sha256', secret)
    .update(`${sessionId}:${windowIndex}`)
    .digest('hex')
    .slice(0, 12)
    .toUpperCase();
}

export function getCurrentRotatingToken(sessionId, secret, nowMs = Date.now()) {
  const windowMs = QR_ROTATION_SECONDS * 1000;
  const windowIndex = Math.floor(nowMs / windowMs);
  const elapsedMs = nowMs % windowMs;
  const secondsRemaining = Math.max(1, Math.ceil((windowMs - elapsedMs) / 1000));

  return {
    token: computeTokenForWindow(sessionId, secret, windowIndex),
    secondsRemaining,
    rotationSeconds: QR_ROTATION_SECONDS,
  };
}

/**
 * Verifies a rotating QR token against the current 30-second window and
 * the immediately preceding window (grace period while GPS acquires a fix).
 */
export function verifyRotatingToken(sessionId, secret, providedToken, nowMs = Date.now()) {
  if (!providedToken || typeof providedToken !== 'string') return false;
  const normalized = providedToken.trim().toUpperCase();
  const windowIndex = Math.floor(nowMs / (QR_ROTATION_SECONDS * 1000));

  const current = computeTokenForWindow(sessionId, secret, windowIndex);
  const previous = computeTokenForWindow(sessionId, secret, windowIndex - 1);

  return normalized === current || normalized === previous;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateShortCode(length = 6) {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) {
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return out;
}
