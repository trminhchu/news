import { EmptyState } from '../components/EmptyState';
import { useDocumentMeta } from '../lib/meta';

export function NotFoundPage() {
  useDocumentMeta({
    title: '404 — Page not found — The Daily Dispatch',
  });
  return (
    <div className="py-12">
      <EmptyState
        title="404 — Page not found"
        description="The page you requested could not be found."
      />
    </div>
  );
}
