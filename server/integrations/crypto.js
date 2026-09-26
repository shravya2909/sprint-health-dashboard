import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { IntegrationError, ERROR_CODES } from './errors.js';

// API keys are encrypted at rest with AES-256-GCM. The 256-bit key is derived
// from INTEGRATION_ENCRYPTION_KEY, a server-only secret (see README). Changing
// that secret makes stored keys unreadable, so teams would need to reconnect.
//
// Stored format: "v1:<iv b64>:<auth tag b64>:<ciphertext b64>".

const MIN_SECRET_LENGTH = 32;

function encryptionKey(secret = process.env.INTEGRATION_ENCRYPTION_KEY) {
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    throw new IntegrationError(
      ERROR_CODES.NOT_CONFIGURED,
      `Integrations need INTEGRATION_ENCRYPTION_KEY (at least ${MIN_SECRET_LENGTH} characters) in the server's .env. ` +
        'Generate one with: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"',
      500
    );
  }
  return createHash('sha256').update(secret).digest();
}

export function encryptSecret(plaintext, secret) {
  const key = encryptionKey(secret);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), ciphertext.toString('base64')].join(':');
}

export function decryptSecret(stored, secret) {
  const key = encryptionKey(secret);
  const [version, iv, tag, ciphertext] = String(stored).split(':');
  try {
    if (version !== 'v1') throw new Error('unknown format');
    const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64'));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64')), decipher.final()]).toString('utf8');
  } catch {
    throw new IntegrationError(
      ERROR_CODES.KEY_UNREADABLE,
      "The stored API key can't be decrypted (INTEGRATION_ENCRYPTION_KEY may have changed). Disconnect and reconnect this integration.",
      500
    );
  }
}

// Throws the NOT_CONFIGURED error early, before we call out to a provider.
export function assertEncryptionConfigured() {
  encryptionKey();
}
