import { describe, expect, it } from 'vitest';
import { deriveKeys, inspectKeyDerivation } from './kdf';
import {
  createVaultKey,
  importVaultKey,
  rewrapVaultKey,
  unwrapVaultKey,
  wrapVaultKey,
} from './vault';
import { decryptItem, encryptItem, TamperError } from './items';
import { defaultGenerator, generatePassword, randomIndex } from './generator';
import { randomBytes } from './encoding';

describe('contrato criptográfico', () => {
  it('isola authKey, autentica AAD e detecta adulteração', async () => {
    const userId = crypto.randomUUID();
    const itemId = crypto.randomUUID();
    const first = await deriveKeys('uma senha mestra suficientemente longa', randomBytes(16));
    const { vaultKey, wrapped, iv } = await createVaultKey(first.kek, userId);
    expect(first.authKey).toHaveLength(32);
    expect(first.kek.extractable).toBe(false);
    expect(vaultKey.extractable).toBe(false);
    const item = {
      title: 'Teste',
      url: 'https://example.com',
      username: 'alice',
      password: 'segredo',
      notes: '',
    };
    const blob = await encryptItem(item, vaultKey, userId, itemId);
    expect(await decryptItem(blob, vaultKey, userId, itemId)).toEqual(item);
    await expect(decryptItem(blob, vaultKey, userId, crypto.randomUUID())).rejects.toBeInstanceOf(
      TamperError,
    );
    const corrupted = { ...blob, ciphertext: blob.ciphertext.slice() };
    corrupted.ciphertext[0] ^= 1;
    await expect(decryptItem(corrupted, vaultKey, userId, itemId)).rejects.toBeInstanceOf(
      TamperError,
    );
    const wrongIv = { ...blob, iv: blob.iv.slice() };
    wrongIv.iv[0] ^= 1;
    await expect(decryptItem(wrongIv, vaultKey, userId, itemId)).rejects.toBeInstanceOf(
      TamperError,
    );
    await expect(decryptItem(blob, vaultKey, crypto.randomUUID(), itemId)).rejects.toBeInstanceOf(
      TamperError,
    );
    const authAsKek = await crypto.subtle.importKey(
      'raw',
      first.authKey as BufferSource,
      'AES-GCM',
      false,
      ['decrypt'],
    );
    await expect(unwrapVaultKey(wrapped, iv, authAsKek, userId)).rejects.toThrow();
    await expect(unwrapVaultKey(wrapped, iv, first.kek, crypto.randomUUID())).rejects.toThrow();
  }, 20_000);
  it('troca a senha sem alterar a chave do cofre', async () => {
    const userId = crypto.randomUUID();
    const salt = randomBytes(16);
    const oldKeys = await deriveKeys('senha mestra antiga e longa', salt);
    const repeated = await deriveKeys('senha mestra antiga e longa', salt);
    expect(repeated.authKey).toEqual(oldKeys.authKey);
    const { wrapped, iv, vaultKey: originalKey } = await createVaultKey(oldKeys.kek, userId);
    const originalItem = {
      title: 'Antes da troca',
      url: '',
      username: '',
      password: 'segredo anterior',
      notes: '',
    };
    const originalId = crypto.randomUUID();
    const originalBlob = await encryptItem(originalItem, originalKey, userId, originalId);
    const newKeys = await deriveKeys('nova senha mestra mais longa ainda', randomBytes(16));
    expect(newKeys.authKey).not.toEqual(oldKeys.authKey);
    const changed = await rewrapVaultKey(wrapped, iv, oldKeys.kek, newKeys.kek, userId);
    const key = await unwrapVaultKey(changed.wrapped, changed.iv, newKeys.kek, userId);
    expect(await decryptItem(originalBlob, key, userId, originalId)).toEqual(originalItem);
    const itemId = crypto.randomUUID();
    const plain = { title: 'Email', url: '', username: '', password: 'abc', notes: '' };
    const blob = await encryptItem(plain, key, userId, itemId);
    expect(await decryptItem(blob, key, userId, itemId)).toEqual(plain);
    await expect(
      unwrapVaultKey(changed.wrapped, changed.iv, oldKeys.kek, userId),
    ).rejects.toThrow();
  }, 20_000);
  it('a inspeção educativa reproduz exatamente a derivação real', async () => {
    const userId = crypto.randomUUID();
    const salt = randomBytes(16);
    const real = await deriveKeys('senha mestra de demonstração', salt);
    const inspected = await inspectKeyDerivation('senha mestra de demonstração', salt);
    expect(inspected.authKey).toEqual(real.authKey);
    expect(inspected.masterKeyBytes).toHaveLength(32);
    expect(inspected.kek.extractable).toBe(false);
    const raw = randomBytes(32);
    const { wrapped, iv } = await wrapVaultKey(raw, inspected.kek, userId);
    const recovered = await unwrapVaultKey(wrapped, iv, real.kek, userId);
    const itemId = crypto.randomUUID();
    const item = { title: 'Demo', url: '', username: 'ana', password: 'x', notes: '' };
    const blob = await encryptItem(item, await importVaultKey(raw), userId, itemId);
    expect(await decryptItem(blob, recovered, userId, itemId)).toEqual(item);
  }, 20_000);
});

it('aceita os limites de tamanho e respeita classes desativadas', () => {
  for (const length of [8, 128]) {
    const { password } = generatePassword({
      ...defaultGenerator,
      length,
      lower: false,
      upper: false,
      symbols: false,
    });
    expect(password).toHaveLength(length);
    expect(password).toMatch(/^[2-9]+$/);
  }
  expect(() =>
    generatePassword({
      ...defaultGenerator,
      lower: false,
      upper: false,
      digits: false,
      symbols: false,
    }),
  ).toThrow();
});

it('distribui índices sem concentração grosseira em uma amostra de CSPRNG', () => {
  const counts = Array<number>(10).fill(0);
  for (let sample = 0; sample < 50_000; sample++) counts[randomIndex(10)]++;
  // Faixa ampla (~7 desvios padrão) evita falhas aleatórias de CI.
  for (const count of counts) expect(count).toBeGreaterThan(4500);
  for (const count of counts) expect(count).toBeLessThan(5500);
});

it('gera senha com o comprimento e todas as classes selecionadas', () => {
  const result = generatePassword({
    length: 32,
    lower: true,
    upper: true,
    digits: true,
    symbols: true,
    excludeAmbiguous: true,
  });
  expect(result.password).toHaveLength(32);
  expect(result.password).toMatch(/[a-z]/);
  expect(result.password).toMatch(/[A-Z]/);
  expect(result.password).toMatch(/[0-9]/);
  expect(result.password).toMatch(/[^a-zA-Z0-9]/);
  expect(result.password).not.toMatch(/[0OIlio]/);
  expect(result.entropy).toBeGreaterThan(150);
});
