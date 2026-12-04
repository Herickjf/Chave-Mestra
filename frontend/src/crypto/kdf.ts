import { utf8 } from './encoding';

export const KDF_ITERATIONS = 600_000;
export const HKDF_INFO = { enc: 'vaultzero/enc', auth: 'vaultzero/auth' } as const;

const hkdf = (info: string) => ({
  name: 'HKDF',
  hash: 'SHA-256',
  salt: new Uint8Array(0),
  info: utf8(info),
});

/** PBKDF2-HMAC-SHA256 → 256 bits da masterKey. Quem chama deve zerar o resultado. */
async function deriveMasterBits(password: string, salt: Uint8Array, iterations: number) {
  if (iterations < KDF_ITERATIONS || salt.length !== 16)
    throw new Error('Parâmetros de derivação inválidos');
  const passwordKey = await crypto.subtle.importKey('raw', utf8(password), 'PBKDF2', false, [
    'deriveBits',
  ]);
  return new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        hash: 'SHA-256',
        salt: salt as BufferSource,
        iterations,
      },
      passwordKey,
      256,
    ),
  );
}

const importMasterKey = (masterBits: Uint8Array) =>
  crypto.subtle.importKey('raw', masterBits as BufferSource, 'HKDF', false, [
    'deriveBits',
    'deriveKey',
  ]);

const deriveAuthKey = async (masterKey: CryptoKey) =>
  new Uint8Array(await crypto.subtle.deriveBits(hkdf(HKDF_INFO.auth), masterKey, 256));

export async function deriveKeys(
  password: string,
  salt: Uint8Array,
  iterations = KDF_ITERATIONS,
): Promise<{ kek: CryptoKey; authKey: Uint8Array }> {
  const masterBits = await deriveMasterBits(password, salt, iterations);
  try {
    const masterKey = await importMasterKey(masterBits);
    const kek = await crypto.subtle.deriveKey(
      hkdf(HKDF_INFO.enc),
      masterKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt'],
    );
    const authKey = await deriveAuthKey(masterKey);
    return { kek, authKey };
  } finally {
    masterBits.fill(0);
  }
}

/**
 * Somente para a visualização educativa (/como-funciona): executa exatamente a mesma
 * derivação de `deriveKeys`, mas devolve os bytes intermediários para exibição.
 * Nunca usar no fluxo real, onde masterKey e KEK jamais saem da Web Crypto.
 */
export async function inspectKeyDerivation(
  password: string,
  salt: Uint8Array,
  iterations = KDF_ITERATIONS,
) {
  const masterKeyBytes = await deriveMasterBits(password, salt, iterations);
  const masterKey = await importMasterKey(masterKeyBytes);
  const kekBytes = new Uint8Array(
    await crypto.subtle.deriveBits(hkdf(HKDF_INFO.enc), masterKey, 256),
  );
  const kek = await crypto.subtle.importKey('raw', kekBytes as BufferSource, 'AES-GCM', false, [
    'encrypt',
    'decrypt',
  ]);
  const authKey = await deriveAuthKey(masterKey);
  return { masterKeyBytes, kekBytes, kek, authKey };
}
