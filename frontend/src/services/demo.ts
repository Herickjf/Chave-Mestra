import { api } from '../api/client';
import { toBase64Url } from '../crypto/encoding';

export type DemoArgon2 = {
  hash: string;
  params: { memoryKiB: number; timeCost: number; parallelism: number };
};

/** Rota pública e stateless: o servidor aplica o Argon2id real e não grava nada. */
export const previewAuthHash = (authKey: Uint8Array) =>
  api<DemoArgon2>('/demo/argon2', 'POST', { authKey: toBase64Url(authKey) });
