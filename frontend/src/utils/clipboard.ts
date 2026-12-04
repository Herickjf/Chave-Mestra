type ClipboardNotice = { message: string; blocked: boolean };
const listeners = new Set<() => void>();
let notice: ClipboardNotice = { message: '', blocked: false };
let timer: ReturnType<typeof setTimeout> | undefined;
let generation = 0;

function publish(message: string, blocked = false) {
  notice = { message, blocked };
  listeners.forEach((listener) => listener());
}
export const clipboardSnapshot = () => notice;
export function subscribeClipboard(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function dismissClipboardNotice() {
  publish('');
}

// Não exige clipboard-read: essa permissão pode ser negada mesmo quando copiar funciona.
// A escrita pode exigir foco/gesto do usuário; nesse caso a UI oferece limpeza manual.
export async function clearClipboard(expectedGeneration = generation) {
  if (expectedGeneration !== generation) return;
  clearTimeout(timer);
  try {
    await navigator.clipboard.writeText('');
    if (expectedGeneration === generation) publish('Área de transferência limpa.');
  } catch {
    if (expectedGeneration === generation) {
      publish(
        'O navegador bloqueou a limpeza automática. Clique em “Limpar agora” para apagar a cópia.',
        true,
      );
    }
  }
}

export async function copySecret(text: string, notify: (message: string) => void) {
  const current = ++generation;
  clearTimeout(timer);
  publish('');
  try {
    await navigator.clipboard.writeText(text);
    if (current !== generation) return;
    notify(
      'Copiado. Limpeza em cerca de 15 s (melhor esforço). Ela substitui o conteúdo atual da área de transferência.',
    );
    timer = setTimeout(() => void clearClipboard(current), 15_000);
  } catch {
    // Uma cópia anterior ainda pode estar na área de transferência.
    if (current === generation)
      publish('Não foi possível copiar. Verifique a permissão do navegador.', true);
    notify('Não foi possível copiar. Verifique a permissão da área de transferência.');
  }
}
