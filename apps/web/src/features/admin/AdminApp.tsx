import { Route, Routes } from 'react-router-dom';
import type { Editor, NewsApiClient } from '@news/shared';
import { defaultApiClient } from '../../lib/api';
import { AdminAuthProvider, GoogleSignInPanel, useAdminAuth } from './AdminAuthContext';
import { AdminEditorPage } from './AdminEditorPage';
import { AdminListPage } from './AdminListPage';

export interface AdminAppProps {
  client?: NewsApiClient;
  initialEditor?: Editor | null;
}

function AdminShell({ client = defaultApiClient }: { client?: NewsApiClient }) {
  const { editor, isAuthenticated, isCheckingSession, sessionExpired, signOut } = useAdminAuth();

  if (isCheckingSession) {
    return (
      <div className="py-12 text-center text-sm text-stone-500" role="status">
        Checking session…
      </div>
    );
  }

  if (!isAuthenticated && !sessionExpired) {
    return (
      <div className="py-8">
        <GoogleSignInPanel />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between border-b border-stone-200 pb-3">
        <span className="text-xs font-semibold uppercase tracking-wider text-stone-500">
          Editorial Admin
        </span>
        {isAuthenticated && (
          <div className="flex items-center gap-3">
            {editor && (
              <span className="text-xs text-stone-600">
                {editor.name} ({editor.email})
              </span>
            )}
            <button
              type="button"
              onClick={() => void signOut()}
              className="text-xs font-medium text-stone-600 hover:text-stone-900 hover:underline"
            >
              Sign out
            </button>
          </div>
        )}
      </div>

      {sessionExpired && !isAuthenticated && (
        <div
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 p-4"
        >
          <p className="mb-3 text-center text-sm font-medium text-amber-900">
            Your session expired. Sign in again to continue — your draft is preserved.
          </p>
          <GoogleSignInPanel
            title="Session Expired"
            subtitle="Re-authenticate to save or publish your current work."
          />
        </div>
      )}

      <Routes>
        <Route index element={<AdminListPage client={client} />} />
        <Route path="new" element={<AdminEditorPage client={client} />} />
        <Route path="edit/:id" element={<AdminEditorPage client={client} />} />
      </Routes>
    </div>
  );
}

export function AdminApp({ client = defaultApiClient, initialEditor = null }: AdminAppProps) {
  return (
    <AdminAuthProvider client={client} initialEditor={initialEditor}>
      <AdminShell client={client} />
    </AdminAuthProvider>
  );
}

export default AdminApp;
