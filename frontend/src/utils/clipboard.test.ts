// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { clearClipboard, clipboardSnapshot, copySecret, dismissClipboardNotice } from './clipboard';

let writeText: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.useFakeTimers();
  writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { clipboard: { writeText } });
  dismissClipboardNotice();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('limpa após 15 segundos sem precisar de permissão de leitura', async () => {
  await copySecret('segredo', vi.fn());
  await vi.advanceTimersByTimeAsync(14_999);
  expect(writeText.mock.calls).toEqual([['segredo']]);
  await vi.advanceTimersByTimeAsync(1);
  expect(writeText.mock.calls).toEqual([['segredo'], ['']]);
  expect(clipboardSnapshot().message).toBe('Área de transferência limpa.');
});
it('uma cópia nova recebe seus próprios 15 segundos', async () => {
  await copySecret('primeiro', vi.fn());
  await vi.advanceTimersByTimeAsync(10_000);
  await copySecret('segundo', vi.fn());
  await vi.advanceTimersByTimeAsync(5_000);
  expect(writeText).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(10_000);
  expect(writeText).toHaveBeenLastCalledWith('');
});
it('informa a falha de limpeza e permite nova tentativa por gesto do usuário', async () => {
  await copySecret('segredo', vi.fn());
  writeText.mockRejectedValueOnce(new DOMException('Denied', 'NotAllowedError'));
  await vi.advanceTimersByTimeAsync(15_000);
  expect(clipboardSnapshot().blocked).toBe(true);
  await clearClipboard();
  expect(clipboardSnapshot().blocked).toBe(false);
  expect(writeText).toHaveBeenLastCalledWith('');
});
it('trata navegador sem Clipboard API sem lançar exceção', async () => {
  vi.stubGlobal('navigator', {});
  const notify = vi.fn();
  await copySecret('segredo', notify);
  expect(notify).toHaveBeenCalledWith(expect.stringContaining('Não foi possível copiar'));
});
