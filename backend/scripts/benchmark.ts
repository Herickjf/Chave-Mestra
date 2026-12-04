import { performance } from 'node:perf_hooks';
import argon2 from 'argon2';
import { deriveKeys } from '../../frontend/src/crypto/kdf.ts';
import { randomBytes } from '../../frontend/src/crypto/encoding.ts';

const memoryCost = Number(process.env.ARGON2_MEMORY_KIB ?? 19456);
const timeCost = Number(process.env.ARGON2_TIME_COST ?? 2);
const kdf: number[] = [];
const verification: number[] = [];
for (let i = 0; i < 5; i++) {
  const started = performance.now();
  const keys = await deriveKeys('senha fictícia exclusiva do benchmark', randomBytes(16));
  kdf.push(performance.now() - started);
  const hash = await argon2.hash(keys.authKey, { type: argon2.argon2id, memoryCost, timeCost, parallelism: 1 });
  const verified = performance.now();
  await argon2.verify(hash, keys.authKey);
  verification.push(performance.now() - verified);
  keys.authKey.fill(0);
}
const median = (values: number[]) => Math.round([...values].sort((a, b) => a - b)[2]);
const kdfMs = median(kdf);
const argon2Ms = median(verification);
console.log(JSON.stringify({ samples: 5, pbkdf2Iterations: 600000, memoryKiB: memoryCost, timeCost,
  pbkdf2HkdfMedianMs: kdfMs, argon2VerifyMedianMs: argon2Ms,
  sequentialAuthHashAttemptsPerSecond: +(1000 / (kdfMs + argon2Ms)).toFixed(2),
  note: 'Medição desta CPU, sem paralelismo. Não estima GPU/ASIC nem garante o desempenho do navegador.',
}, null, 2));
