// @vitest-environment jsdom
// @ts-expect-error Node types are not included in the browser TypeScript project.
import { webcrypto } from 'node:crypto';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SessionProvider } from './SessionProvider';
import { useSession } from './SessionContext';
import { useAutoLock } from './useAutoLock';
import { api } from '../api/client';
import * as account from '../services/auth';

vi.mock('../services/auth', () => ({
  login: vi.fn(),
  register: vi.fn(),
  unlock: vi.fn(),
  changePassword: vi.fn(),
}));
const authenticated = {
  status: 'unlocked' as const,
  userId: 'user',
  email: 'a@example.com',
  vaultKey: {} as CryptoKey,
};
beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('crypto', webcrypto);
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue({ ok: false, status: 401, json: async () => ({ error: 'unauthorized' }) }),
  );
  vi.mocked(account.login).mockResolvedValue(authenticated);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
async function sessionHook() {
  const hook = renderHook(
    () => {
      useAutoLock();
      return useSession();
    },
    { wrapper: SessionProvider },
  );
  await waitFor(() => expect(hook.result.current.session.status).toBe('anonymous'));
  return hook;
}

it('descarta a chave imediatamente mesmo com logout pendente na rede', async () => {
  const { result } = await sessionHook();
  await act(() => result.current.login('a@example.com', 'password'));
  let finish!: (value: Response) => void;
  vi.mocked(fetch).mockImplementationOnce(
    () =>
      new Promise<Response>((resolve) => {
        finish = resolve;
      }),
  );
  let logout!: Promise<void>;
  act(() => {
    logout = result.current.logout();
  });
  expect(result.current.session).toEqual({ status: 'anonymous' });
  await act(async () => {
    finish({ ok: true, status: 200, json: async () => ({}) } as Response);
    await logout;
  });
});

it('descarta chave e sessão depois de 401 no cofre', async () => {
  const { result } = await sessionHook();
  await act(() => result.current.login('a@example.com', 'password'));
  await act(async () => {
    await api('/vault/items').catch(() => undefined);
  });
  expect(result.current.session).toEqual({ status: 'anonymous' });
  expect(result.current.sessionNotice).toContain('expirou');
});

it('atividade reinicia o prazo; inatividade remove a chave e bloqueia', async () => {
  const { result } = await sessionHook();
  await act(() => result.current.login('a@example.com', 'password'));
  vi.useFakeTimers();
  act(() => result.current.setLockMinutes(1));
  act(() => {
    vi.advanceTimersByTime(50_000);
    window.dispatchEvent(new Event('keydown'));
  });
  act(() => vi.advanceTimersByTime(50_000));
  expect(result.current.session.status).toBe('unlocked');
  act(() => vi.advanceTimersByTime(10_000));
  expect(result.current.session).toEqual({
    status: 'locked',
    userId: 'user',
    email: 'a@example.com',
  });
});

it('inatividade encerra a visita e descarta seus blobs', async () => {
  const { result } = await sessionHook();
  await act(() => result.current.startGuest());
  act(() =>
    result.current.saveGuestItem({
      id: 'item',
      iv: 'iv',
      ciphertext: 'encrypted',
      version: 1,
      createdAt: '',
      updatedAt: '',
    }),
  );
  vi.useFakeTimers();
  act(() => result.current.setLockMinutes(1));
  act(() => vi.advanceTimersByTime(60_000));
  expect(result.current.session).toEqual({ status: 'anonymous' });
  expect(result.current.guestItems).toEqual([]);
});

it('uma autenticação atrasada não reabre o cofre depois de sair', async () => {
  const { result } = await sessionHook();
  let finish!: (value: typeof authenticated) => void;
  vi.mocked(account.login).mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  let login!: Promise<void>;
  act(() => {
    login = result.current.login('a@example.com', 'password');
  });
  await act(() => result.current.logout());
  await act(async () => {
    finish(authenticated);
    await login;
  });
  expect(result.current.session.status).toBe('anonymous');
});
