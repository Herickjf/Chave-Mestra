import { useEffect, useId, useRef } from 'react';
import { PasswordGenerator } from './PasswordGenerator';

export function GeneratorDialog({
  onUse,
  onClose,
}: {
  onUse: (password: string) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  useEffect(() => {
    const element = dialog.current!;
    const previous = document.activeElement as HTMLElement | null;
    element.showModal();
    return () => {
      element.close();
      previous?.focus();
    };
  }, []);
  return (
    <dialog ref={dialog} className="generator-dialog" aria-labelledby={title} onCancel={onClose}>
      <div className="panel-head">
        <h2 id={title}>Gerar senha forte</h2>
        <button type="button" className="button secondary" onClick={onClose}>
          Fechar gerador
        </button>
      </div>
      <PasswordGenerator onUse={onUse} />
    </dialog>
  );
}
