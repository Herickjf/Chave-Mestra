import { useEffect, useState } from 'react';
import { inspectKeyDerivation, KDF_ITERATIONS } from '../../crypto/kdf';
import { importVaultKey, unwrapVaultKey, wrapVaultKey } from '../../crypto/vault';
import { decryptItem, encryptItem, type ItemPlain } from '../../crypto/items';

export type DerivedKeys = Awaited<ReturnType<typeof inspectKeyDerivation>> & { ms: number };
export type WrapResult = { wrapped: Uint8Array; iv: Uint8Array; recovered: CryptoKey };
export type ItemBlob = { iv: Uint8Array; ciphertext: Uint8Array };

const DERIVE_DEBOUNCE_MS = 350;

/**
 * Encadeia as mesmas funções de src/crypto usadas pelo app. Cada etapa só recalcula
 * quando suas entradas mudam, para que a tela mostre o efeito cascata.
 */
export function useCryptoPipeline(
  password: string,
  salt: Uint8Array,
  vaultKeyRaw: Uint8Array,
  item: ItemPlain,
  ids: { userId: string; itemId: string },
) {
  const [keys, setKeys] = useState<DerivedKeys | null>(null);
  const [deriving, setDeriving] = useState(false);
  const [deriveError, setDeriveError] = useState('');
  const [wrap, setWrap] = useState<WrapResult | null>(null);
  const [blob, setBlob] = useState<ItemBlob | null>(null);
  const [roundTrip, setRoundTrip] = useState<ItemPlain | 'tampered' | null>(null);

  useEffect(() => {
    let active = true;
    if (!password) {
      setKeys(null);
      setDeriving(false);
      setDeriveError('Digite uma senha mestra para iniciar a derivação.');
      return;
    }
    setDeriving(true);
    const timer = setTimeout(async () => {
      const started = performance.now();
      try {
        const result = await inspectKeyDerivation(password, salt, KDF_ITERATIONS);
        if (!active) return;
        setKeys({ ...result, ms: Math.round(performance.now() - started) });
        setDeriveError('');
      } catch {
        if (active) setDeriveError('Não foi possível derivar as chaves neste navegador.');
      } finally {
        if (active) setDeriving(false);
      }
    }, DERIVE_DEBOUNCE_MS);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [password, salt]);

  useEffect(() => {
    let active = true;
    if (!keys) {
      setWrap(null);
      return;
    }
    void (async () => {
      const { wrapped, iv } = await wrapVaultKey(vaultKeyRaw, keys.kek, ids.userId);
      // "Retorno no login": o mesmo pacote volta do servidor e é aberto com a KEK.
      const recovered = await unwrapVaultKey(wrapped, iv, keys.kek, ids.userId);
      if (active) setWrap({ wrapped, iv, recovered });
    })();
    return () => {
      active = false;
    };
  }, [keys, vaultKeyRaw, ids.userId]);

  useEffect(() => {
    let active = true;
    void (async () => {
      const vaultKey = await importVaultKey(vaultKeyRaw);
      const encrypted = await encryptItem(item, vaultKey, ids.userId, ids.itemId);
      if (active) setBlob(encrypted);
    })();
    return () => {
      active = false;
    };
  }, [item, vaultKeyRaw, ids.userId, ids.itemId]);

  useEffect(() => {
    let active = true;
    if (!wrap || !blob) {
      setRoundTrip(null);
      return;
    }
    decryptItem(blob, wrap.recovered, ids.userId, ids.itemId)
      .then((plain) => active && setRoundTrip(plain))
      .catch(() => active && setRoundTrip('tampered'));
    return () => {
      active = false;
    };
  }, [wrap, blob, ids.userId, ids.itemId]);

  return { keys, deriving, deriveError, wrap, blob, roundTrip };
}
