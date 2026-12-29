export default function Loading() {
  return (
    <div
      className="flex min-h-[60vh] items-center justify-center px-4"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center gap-3 rounded-2xl border border-zinc-200 bg-white px-5 py-4 shadow-sm">
        <span
          aria-hidden="true"
          className="size-5 animate-spin rounded-full border-2 border-zinc-300 border-t-zinc-950"
        />
        <span className="text-sm font-semibold text-zinc-700">
          Chargement de la page…
        </span>
      </div>
    </div>
  );
}
