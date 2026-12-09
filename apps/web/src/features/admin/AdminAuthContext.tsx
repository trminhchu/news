import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

interface GoogleAccountsId {
  initialize(config: {
    client_id: string;
    callback: (response: { credential?: string }) => void;
  }): void;
  renderButton(
    parent: HTMLElement,
    options: { theme?: string; size?: string; text?: string; width?: number },
  ): void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleAccountsId;
      };
    };
  }
}

interface AdminAuthContextValue {
  idToken: string | null;
  sessionExpired: boolean;
  setToken: (token: string) => void;
  expireSession: () => void;
  signOut: () => void;
}

const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);

export function AdminAuthProvider({
  children,
  initialToken = null,
}: {
  children: ReactNode;
  initialToken?: string | null;
}) {
  // Stored in React state (memory only) — never persisted to localStorage/sessionStorage.
  const [idToken, setIdToken] = useState<string | null>(initialToken);
  const [sessionExpired, setSessionExpired] = useState(false);

  const setToken = useCallback((token: string) => {
    setIdToken(token);
    setSessionExpired(false);
  }, []);

  const expireSession = useCallback(() => {
    setIdToken(null);
    setSessionExpired(true);
  }, []);

  const signOut = useCallback(() => {
    setIdToken(null);
    setSessionExpired(false);
  }, []);

  return (
    <AdminAuthContext.Provider
      value={{ idToken, sessionExpired, setToken, expireSession, signOut }}
    >
      {children}
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth(): AdminAuthContextValue {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) {
    throw new Error('useAdminAuth must be used inside AdminAuthProvider');
  }
  return ctx;
}

export function GoogleSignInPanel({
  title = 'Editor Sign-In',
  subtitle = 'Sign in with an authorized Google editor account to manage articles.',
}: {
  title?: string;
  subtitle?: string;
}) {
  const { setToken } = useAdminAuth();
  const buttonRef = useRef<HTMLDivElement | null>(null);
  const clientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() ?? '';
  const apiUrl = (import.meta.env.VITE_API_URL as string | undefined)?.trim() ?? '';
  const [gsiError, setGsiError] = useState<string | null>(null);

  useEffect(() => {
    if (!clientId) {
      return;
    }

    let cancelled = false;

    function initButton() {
      if (cancelled || !buttonRef.current || !window.google?.accounts?.id) {
        return;
      }
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: (response) => {
          if (response.credential) {
            setToken(response.credential);
          }
        },
      });
      buttonRef.current.innerHTML = '';
      window.google.accounts.id.renderButton(buttonRef.current, {
        theme: 'outline',
        size: 'large',
        text: 'signin_with',
      });
    }

    if (window.google?.accounts?.id) {
      initButton();
      return () => {
        cancelled = true;
      };
    }

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]',
    );
    if (existingScript) {
      existingScript.addEventListener('load', initButton);
      return () => {
        cancelled = true;
        existingScript.removeEventListener('load', initButton);
      };
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = initButton;
    script.onerror = () => {
      if (!cancelled) {
        setGsiError('Unable to load Google Identity Services script.');
      }
    };
    document.head.appendChild(script);

    return () => {
      cancelled = true;
    };
  }, [clientId, setToken]);

  return (
    <div className="mx-auto max-w-md rounded-xl border border-stone-200 bg-white p-6 text-center shadow-sm">
      <h2 className="font-serif text-xl font-bold text-stone-900">{title}</h2>
      <p className="mt-2 text-sm text-stone-600">{subtitle}</p>

      {clientId ? (
        <div className="mt-5 flex flex-col items-center gap-3">
          <div ref={buttonRef} />
          {gsiError && <p className="text-xs text-red-600">{gsiError}</p>}
        </div>
      ) : (
        <p className="mt-4 rounded-md bg-amber-50 p-3 text-xs text-amber-800">
          VITE_GOOGLE_CLIENT_ID is not configured.
        </p>
      )}

      {!apiUrl && (
        <button
          type="button"
          onClick={() => setToken('mock-editor-token')}
          className="mt-4 rounded-md border border-stone-300 bg-stone-50 px-4 py-2 text-xs font-medium text-stone-800 hover:bg-stone-100"
        >
          Use Mock Editor Session
        </button>
      )}
    </div>
  );
}
