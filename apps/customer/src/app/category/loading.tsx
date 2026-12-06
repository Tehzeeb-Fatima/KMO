// Shown the moment a category tile is tapped, while the page is fetched,
// so the click never looks like it did nothing.
export default function CategoryLoading() {
  return (
    <div className="mx-auto w-full max-w-[1358px] px-4 py-6 sm:px-6 lg:px-10" role="status" aria-label="Loading category">
      <div className="h-4 w-40 animate-pulse rounded bg-border" />
      <div className="mt-4 h-8 w-64 animate-pulse rounded bg-border" />
      <div className="mt-3 h-4 w-full max-w-[560px] animate-pulse rounded bg-border" />
      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {Array.from({ length: 10 }, (_, i) => (
          <div key={i} className="aspect-[3/4] animate-pulse rounded-xl bg-border" />
        ))}
      </div>
    </div>
  );
}
