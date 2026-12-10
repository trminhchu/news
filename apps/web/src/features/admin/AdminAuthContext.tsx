import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import type { Editor, NewsApiClient } from '@news/shared';
import { defaultApiClient } from '../../lib/api';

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
  editor: Editor | null;
  isAuthenticated: boolean;
  isCheckingSession: boolean;
  isLoggingIn: boolean;
  loginError: string | null;
  sessionExpired: boolean;
  loginWithGoogleToken: (idToken: string) => Promise<void>;
  expireSession: () => void;
  signOut: () => Promise<void>;
}

const AdminAuthContext = createContext<AdminAuthContextValue | null>(null);

export function AdminAuthProvider({
  children,
  client = defaultApiClient,
  initialEditor = null,
}: {
  children: ReactNode;
  client?: NewsApiClient;
  initialEditor?: Editor | null;
}) {
  const queryClient = useQueryClient();
  const [editor, setEditor] = useState<Editor | null>(initialEditor);
  const [isCheckingSession, setIsCheckingSession] = useState<boolean>(initialEditor === null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);

  useEffect(() => {
    if (initialEditor !== null) {
      return;
    }

    let cancelled = false;
    setIsCheckingSession(true);

    void client
      .adminSession()
      .then((res) => {
        if (cancelled) {
          return;
        }
        if (res.ok) {
          setEditor(res.data.editor);
          setSessionExpired(false);
        } else {
          setEditor(null);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setEditor(null);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsCheckingSession(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [client, initialEditor]);

  const loginWithGoogleToken = useCallback(
    async (idToken: string) => {
      setIsLoggingIn(true);
      setLoginError(null);
      try {
        const res = await client.adminLogin(idToken);
        if (res.ok) {
          setEditor(res.data.editor);
          setSessionExpired(false);
          setLoginError(null);
        } else {
          setLoginError(res.error.message);
        }
      } catch (error) {
        setLoginError(error instanceof Error ? error.message : 'Unable to sign in');
      } finally {
        setIsLoggingIn(false);
      }
    },
    [client],
  );

  const expireSession = useCallback(() => {
    setEditor(null);
    setSessionExpired(true);
  }, []);

  const signOut = useCallback(async () => {
    try {
      await client.adminLogout();
    } finally {
      setEditor(null);
      setSessionExpired(false);
      setLoginError(null);
      queryClient.removeQueries({ queryKey: ['admin'] });
    }
  }, [client, queryClient]);

  return (
    <AdminAuthContext.Provider
      value={{
        editor,
        isAuthenticated: editor !== null,
        isCheckingSession,
        isLoggingIn,
        loginError,
        sessionExpired,
        loginWithGoogleToken,
        expireSession,
        signOut,
      }}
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
  const { loginWithGoogleToken, isLoggingIn, loginError } = useAdminAuth();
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
            void loginWithGoogleToken(response.credential);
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
  }, [clientId, loginWithGoogleToken]);

  return (
    <div className="mx-auto max-w-md rounded-xl border border-stone-200 bg-white p-6 text-center shadow-sm">
      <h2 className="font-serif text-xl font-bold text-stone-900">{title}</h2>
      <p className="mt-2 text-sm text-stone-600">{subtitle}</p>

      {clientId ? (
        <div className="mt-5 flex flex-col items-center gap-3">
          <div ref={buttonRef} />
          {isLoggingIn && <p className="text-xs text-stone-500">Signing in…</p>}
          {(loginError || gsiError) && (
            <p role="alert" className="text-xs text-red-600">
              {loginError ?? gsiError}
            </p>
          )}
        </div>
      ) : (
        <p className="mt-4 rounded-md bg-amber-50 p-3 text-xs text-amber-800">
          VITE_GOOGLE_CLIENT_ID is not configured.
        </p>
      )}

      {!apiUrl && (
        <button
          type="button"
          disabled={isLoggingIn}
          onClick={() => void loginWithGoogleToken('mock-editor-token')}
          className="mt-4 rounded-md border border-stone-300 bg-stone-50 px-4 py-2 text-xs font-medium text-stone-800 hover:bg-stone-100 disabled:opacity-50"
        >
          Use Mock Editor Session
        </button>
      )}
    </div>
  );
}
