import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  advanceSessionGeneration,
  api,
  ApiError,
  onSessionExpired,
  type Me,
  type StoredItem,
} from '../api/client';
import * as account from '../services/auth';
import { SessionContext } from './SessionContext';
import type { Session } from './session.types';

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>({ status: 'loading' });
  const [guestItems, setGuestItems] = useState<StoredItem[]>([]);
  const [sessionNotice, setSessionNotice] = useState('');
  const [logoutFailed, setLogoutFailed] = useState(false);
  const operation = useRef(0);
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const invalidate = useCallback(() => {
    operation.current += 1;
    advanceSessionGeneration();
    return operation.current;
  }, []);
  const discard = useCallback(() => {
    invalidate();
    sessionRef.current = { status: 'anonymous' };
    setGuestItems([]);
    setSession({ status: 'anonymous' });
  }, [invalidate]);
  const [lockMinutes, setLockMinutesState] = useState(() => {
    const minutes = Number(localStorage.getItem('vaultzero/lockMinutes'));
    return [1, 5, 15].includes(minutes) ? minutes : 5;
  });
  const setLockMinutes = (minutes: number) => {
    if (![1, 5, 15].includes(minutes)) return;
    localStorage.setItem('vaultzero/lockMinutes', String(minutes));
    setLockMinutesState(minutes);
  };
  useEffect(() => {
    return onSessionExpired(() => {
      if (sessionRef.current.status === 'guest') return;
      const wasAuthenticated = ['unlocked', 'locked'].includes(sessionRef.current.status);
      discard();
      if (wasAuthenticated)
        setSessionNotice('Sua sessão expirou. Entre novamente para abrir o cofre.');
    });
  }, [discard]);
  useEffect(() => {
    let live = true;
    const generation = operation.current;
    api<Me>('/auth/me')
      .then((me) => {
        if (live && generation === operation.current)
          setSession((current) =>
            current.status === 'loading'
              ? { status: 'locked', userId: me.userId, email: me.email }
              : current,
          );
      })
      .catch(() => {
        if (live)
          setSession((current) =>
            current.status === 'loading' ? { status: 'anonymous' } : current,
          );
      });
    return () => {
      live = false;
      invalidate();
    };
  }, [invalidate]);

  const startGuest = async () => {
    const generation = invalidate();
    const vaultKey = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
      'encrypt',
      'decrypt',
    ]);
    if (generation !== operation.current) return;
    setSessionNotice('');
    setLogoutFailed(false);
    setGuestItems([]);
    setSession({ status: 'guest', userId: crypto.randomUUID(), vaultKey });
  };
  const saveGuestItem = (item: StoredItem) => {
    if (sessionRef.current.status !== 'guest') return;
    setGuestItems((current) => [item, ...current.filter((existing) => existing.id !== item.id)]);
  };
  const deleteGuestItem = (id: string) => {
    if (sessionRef.current.status !== 'guest') return;
    setGuestItems((current) => current.filter((item) => item.id !== id));
  };

  const authenticate = async (action: () => Promise<Session>) => {
    const generation = invalidate();
    setSessionNotice('');
    setLogoutFailed(false);
    const next = await action();
    if (generation === operation.current) setSession(next);
  };
  const register = async (email: string, password: string) => {
    await authenticate(() => account.register(email, password));
  };
  const login = async (email: string, password: string) => {
    await authenticate(() => account.login(email, password));
  };
  const unlock = async (password: string) => {
    await authenticate(() => account.unlock(password));
  };
  const changePassword = async (current: string, next: string) => {
    if (session.status !== 'unlocked') throw new Error('Cofre bloqueado');
    await account.changePassword(current, next);
  };

  const lock = useCallback(() => {
    if (sessionRef.current.status === 'guest') {
      discard();
      setSessionNotice('A visita terminou. Os itens temporários foram descartados.');
      return;
    }
    invalidate();
    setSession((s) =>
      s.status === 'unlocked' ? { status: 'locked', userId: s.userId, email: s.email } : s,
    );
  }, [discard, invalidate]);
  const logout = async () => {
    const guest = sessionRef.current.status === 'guest';
    discard();
    setLogoutFailed(false);
    setSessionNotice(
      guest
        ? 'A visita terminou. Os itens temporários foram descartados.'
        : 'Cofre fechado neste dispositivo. Encerrando a sessão…',
    );
    if (guest) return;
    const generation = operation.current;
    try {
      await api('/auth/logout', 'POST');
      if (generation === operation.current) setSessionNotice('Sessão encerrada.');
    } catch (error) {
      if (generation !== operation.current) return;
      if (error instanceof ApiError && error.status === 401) {
        setSessionNotice('Sessão encerrada.');
      } else {
        setLogoutFailed(true);
        setSessionNotice(
          'O cofre foi fechado neste dispositivo, mas não foi possível encerrar a sessão no servidor. Tente novamente.',
        );
      }
    }
  };
  return (
    <SessionContext.Provider
      value={{
        session,
        sessionNotice,
        logoutFailed,
        guestItems,
        startGuest,
        saveGuestItem,
        deleteGuestItem,
        lockMinutes,
        setLockMinutes,
        register,
        login,
        unlock,
        changePassword,
        lock,
        logout,
      }}
    >
      {children}
    </SessionContext.Provider>
  );
}
