export function HomeSkeleton() {
  return (
    <div role="status" aria-label="Loading articles" aria-busy="true" className="space-y-10">
      <div className="grid gap-6 overflow-hidden rounded-xl border border-stone-200 bg-white md:grid-cols-12">
        <div className="aspect-[16/9] animate-pulse bg-stone-200 md:col-span-7" />
        <div className="space-y-4 p-6 md:col-span-5">
          <div className="h-4 w-24 animate-pulse rounded bg-stone-200" />
          <div className="h-8 w-full animate-pulse rounded bg-stone-200" />
          <div className="h-4 w-5/6 animate-pulse rounded bg-stone-200" />
          <div className="h-4 w-2/3 animate-pulse rounded bg-stone-200" />
        </div>
      </div>

      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className="overflow-hidden rounded-lg border border-stone-200 bg-white">
            <div className="aspect-[16/9] animate-pulse bg-stone-200" />
            <div className="space-y-3 p-4">
              <div className="h-3 w-20 animate-pulse rounded bg-stone-200" />
              <div className="h-5 w-full animate-pulse rounded bg-stone-200" />
              <div className="h-4 w-4/5 animate-pulse rounded bg-stone-200" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ArticleListSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div
      role="status"
      aria-label="Loading articles"
      aria-busy="true"
      className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3"
    >
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="overflow-hidden rounded-lg border border-stone-200 bg-white">
          <div className="aspect-[16/9] animate-pulse bg-stone-200" />
          <div className="space-y-3 p-4">
            <div className="h-3 w-20 animate-pulse rounded bg-stone-200" />
            <div className="h-5 w-full animate-pulse rounded bg-stone-200" />
            <div className="h-4 w-4/5 animate-pulse rounded bg-stone-200" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function ArticleDetailSkeleton() {
  return (
    <div role="status" aria-label="Loading article" aria-busy="true" className="mx-auto max-w-3xl space-y-6">
      <div className="h-4 w-28 animate-pulse rounded bg-stone-200" />
      <div className="h-10 w-5/6 animate-pulse rounded bg-stone-200" />
      <div className="h-5 w-2/3 animate-pulse rounded bg-stone-200" />
      <div className="aspect-[16/9] w-full animate-pulse rounded-xl bg-stone-200" />
      <div className="space-y-3 pt-4">
        <div className="h-4 w-full animate-pulse rounded bg-stone-200" />
        <div className="h-4 w-full animate-pulse rounded bg-stone-200" />
        <div className="h-4 w-4/5 animate-pulse rounded bg-stone-200" />
      </div>
    </div>
  );
}
