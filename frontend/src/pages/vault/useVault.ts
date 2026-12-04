import { useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError, type StoredItem } from '../../api/client';
import { fromBase64Url, toBase64Url } from '../../crypto/encoding';
import { decryptItem, encryptItem, type ItemPlain, TamperError } from '../../crypto/items';
import { errorText } from '../../utils/errors';
import type { OpenedItem, VaultSession } from './types';

export function useVault({
  userId,
  vaultKey,
  guest,
  guestItems,
  saveGuestItem,
  deleteGuestItem,
}: VaultSession) {
  const [items, setItems] = useState<OpenedItem[]>([]);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [recovery, setRecovery] = useState<'reload' | 'save' | 'remove' | 'conflict' | null>(null);
  const [formVersion, setFormVersion] = useState(0);
  const live = useRef(true);
  const loadingVersion = useRef(0);
  const [reveal, setReveal] = useState(false);
  const load = async () => {
    const version = ++loadingVersion.current;
    setLoading(true);
    setError('');
    setRecovery(null);
    try {
      const stored = guest ? guestItems : await api<StoredItem[]>('/vault/items');
      const opened = await Promise.all(
        stored.map(async (item) => {
          try {
            return {
              ...item,
              plain: await decryptItem(
                { iv: fromBase64Url(item.iv), ciphertext: fromBase64Url(item.ciphertext) },
                vaultKey,
                userId,
                item.id,
              ),
            };
          } catch (e) {
            if (e instanceof TamperError || e instanceof DOMException)
              return { ...item, tampered: true };
            throw e;
          }
        }),
      );
      if (!live.current || version !== loadingVersion.current) return;
      setItems(opened);
      setSelected((id) => (opened.some((item) => item.id === id) ? id : null));
    } catch (e) {
      if (!live.current || version !== loadingVersion.current) return;
      setError(errorText(e));
      if (!(e instanceof ApiError && e.status === 401)) setRecovery('reload');
    } finally {
      if (live.current && version === loadingVersion.current) setLoading(false);
    }
  };
  useEffect(() => {
    live.current = true;
    void load();
    return () => {
      live.current = false;
      loadingVersion.current += 1;
    };
  }, [userId, vaultKey]);
  const filtered = useMemo(
    () =>
      items.filter(
        (item) =>
          item.tampered ||
          `${item.plain?.title} ${item.plain?.url}`.toLowerCase().includes(query.toLowerCase()),
      ),
    [items, query],
  );
  const active = items.find((item) => item.id === selected);
  const handleError = async (e: unknown, action: 'save' | 'remove') => {
    if (!live.current) return;
    if (e instanceof ApiError && e.status === 401) return;
    if (e instanceof ApiError && [403, 404].includes(e.status)) {
      setEditing(false);
      setCreating(false);
      setSelected(null);
      await load();
      if (live.current) setError('Não foi possível acessar este item. A lista foi atualizada.');
      return;
    }
    setError(errorText(e));
    setRecovery(e instanceof ApiError && e.status === 409 ? 'conflict' : action);
  };
  const reload = async () => {
    if (
      (editing || creating) &&
      !window.confirm('Recarregar as credenciais e descartar as alterações não salvas?')
    )
      return;
    setEditing(false);
    setCreating(false);
    setReveal(false);
    setFormVersion((value) => value + 1);
    await load();
  };
  const save = async (plain: ItemPlain) => {
    setError('');
    setRecovery(null);
    setMessage('');
    try {
      const id = creating ? crypto.randomUUID() : active!.id;
      const encrypted = await encryptItem(plain, vaultKey, userId, id);
      if (!live.current) return;
      const body = {
        id,
        iv: toBase64Url(encrypted.iv),
        ciphertext: toBase64Url(encrypted.ciphertext),
        version: creating ? 1 : active!.version,
      };
      if (guest) {
        const now = new Date().toISOString();
        const stored: StoredItem = {
          ...body,
          version: creating ? 1 : active!.version + 1,
          createdAt: creating ? now : active!.createdAt,
          updatedAt: now,
        };
        saveGuestItem(stored);
        setItems((current) => [{ ...stored, plain }, ...current.filter((item) => item.id !== id)]);
      } else {
        await api(
          `/vault/items${creating ? '' : `/${id}`}`,
          creating ? 'POST' : 'PUT',
          creating ? body : { iv: body.iv, ciphertext: body.ciphertext, version: body.version },
        );
      }
      if (!live.current) return;
      setCreating(false);
      setEditing(false);
      setSelected(id);
      setMessage('Credencial salva com segurança.');
      if (!guest) await load();
    } catch (e) {
      await handleError(e, 'save');
    }
  };
  const remove = async () => {
    if (!active || !window.confirm('Excluir esta credencial? Essa ação não pode ser desfeita.'))
      return;
    try {
      setError('');
      setRecovery(null);
      setMessage('');
      if (guest) {
        deleteGuestItem(active.id);
        setItems((current) => current.filter((item) => item.id !== active.id));
      } else {
        await api(`/vault/items/${active.id}`, 'DELETE');
      }
      if (!live.current) return;
      setSelected(null);
      setMessage('Credencial excluída.');
      if (!guest) await load();
    } catch (e) {
      await handleError(e, 'remove');
    }
  };

  return {
    items,
    query,
    setQuery,
    selected,
    setSelected,
    editing,
    setEditing,
    creating,
    setCreating,
    loading,
    message,
    setMessage,
    error,
    recovery,
    reload,
    formVersion,
    reveal,
    setReveal,
    filtered,
    active,
    save,
    remove,
  };
}
