import { expect, it } from 'vitest';
import { createLogger } from '../utils/logger.js';

it('remove campos sensíveis mesmo se um evento os incluir por engano', () => {
  const lines: string[] = [];
  const logger = createLogger({
    write: (line) => {
      lines.push(line);
    },
  });
  logger.info({
    event: 'test',
    authKey: 'AUTH-CANARY',
    newAuthKey: 'NEW-CANARY',
    req: {
      body: {
        ciphertext: 'BLOB-CANARY',
        currentAuthKey: 'OLD-CANARY',
        wrappedVaultKey: 'WRAP-CANARY',
      },
      headers: { cookie: 'COOKIE-CANARY', authorization: 'TOKEN-CANARY' },
    },
  });
  expect(lines.join('')).not.toContain('CANARY');
  expect(lines.join('')).toContain('"event":"test"');
});
