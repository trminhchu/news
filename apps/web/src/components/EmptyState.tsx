import { Link } from 'react-router-dom';

export interface EmptyStateProps {
  title: string;
  description: string;
  actionLabel?: string;
  actionTo?: string;
}

export function EmptyState({
  title,
  description,
  actionLabel = 'Back to Home',
  actionTo = '/',
}: EmptyStateProps) {
  return (
    <div className="mx-auto max-w-lg rounded-xl border border-stone-200 bg-stone-50 p-8 text-center">
      <h2 className="font-serif text-xl font-bold text-stone-900">{title}</h2>
      <p className="mt-2 text-sm text-stone-600">{description}</p>
      <Link
        to={actionTo}
        className="mt-5 inline-block rounded-md bg-stone-900 px-4 py-2 text-sm font-medium text-white hover:bg-stone-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900"
      >
        {actionLabel}
      </Link>
    </div>
  );
}
