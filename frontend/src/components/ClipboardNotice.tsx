import { useSyncExternalStore } from 'react';
import {
  clearClipboard,
  clipboardSnapshot,
  dismissClipboardNotice,
  subscribeClipboard,
} from '../utils/clipboard';

export function ClipboardNotice() {
  const { message, blocked } = useSyncExternalStore(subscribeClipboard, clipboardSnapshot);
  if (!message) return null;
  return (
    <aside className="clipboard-notice" role="status" aria-live="polite">
      <p>{message}</p>
      {blocked ? (
        <button type="button" className="button primary" onClick={() => void clearClipboard()}>
          Limpar agora
        </button>
      ) : (
        <button type="button" className="button secondary" onClick={dismissClipboardNotice}>
          Fechar aviso
        </button>
      )}
    </aside>
  );
}
