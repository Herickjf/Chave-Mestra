import { afterEach, expect, it, vi } from 'vitest';
import { advanceSessionGeneration, api, ApiError, onSessionExpired } from './client';
import { errorText } from '../utils/errors';
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('expira a sessão para 401 autenticado, mas não para senha errada no login', async () => {
  const expired = vi.fn();
  const unsubscribe = onSessionExpired(expired);
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockImplementation(
        async () => new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 }),
      ),
  );
  await expect(api('/auth/login', 'POST')).rejects.toBeInstanceOf(ApiError);
  expect(expired).not.toHaveBeenCalled();
  await expect(api('/vault/items')).rejects.toBeInstanceOf(ApiError);
  expect(expired).toHaveBeenCalledTimes(1);
  unsubscribe();
});

it('um 401 antigo não encerra uma sessão iniciada depois da requisição', async () => {
  let finish!: (value: Response) => void;
  vi.stubGlobal(
    'fetch',
    vi.fn().mockReturnValue(
      new Promise<Response>((resolve) => {
        finish = resolve;
      }),
    ),
  );
  const expired = vi.fn();
  const unsubscribe = onSessionExpired(expired);
  const request = api('/vault/items');
  advanceSessionGeneration();
  finish(new Response('{}', { status: 401 }));
  await expect(request).rejects.toBeInstanceOf(ApiError);
  expect(expired).not.toHaveBeenCalled();
  unsubscribe();
});

it('transporta Retry-After até a mensagem do usuário', async () => {
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockResolvedValue(
        new Response('{"error":"rate_limited"}', { status: 429, headers: { 'Retry-After': '47' } }),
      ),
  );
  const error = await api('/auth/prelogin', 'POST').catch((error: unknown) => error);
  expect(errorText(error)).toContain('47 segundos');
});

it('interrompe uma requisição que não termina', async () => {
  vi.useFakeTimers();
  vi.stubGlobal(
    'fetch',
    vi.fn().mockImplementation(
      (_url, options) =>
        new Promise((_resolve, reject) => {
          options.signal.addEventListener('abort', () => reject(new Error('aborted')));
        }),
    ),
  );
  const result = api('/vault/items').catch((error: unknown) => error);
  await vi.advanceTimersByTimeAsync(15_000);
  await expect(result).resolves.toMatchObject({ status: 0, code: 'request_timeout' });
});
