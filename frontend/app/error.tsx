"use client";

export default function Error({
  error,
  reset
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="flex h-screen items-center justify-center bg-surface px-6 text-slate-100">
      <div className="max-w-md border border-line bg-panel p-5">
        <h1 className="text-lg font-semibold">Ошибка интерфейса</h1>
        <p className="mt-2 text-sm text-slate-400">{error.message || "Не удалось отрисовать экран."}</p>
        <button className="mt-4 rounded border border-line px-3 py-2 text-sm text-slate-200" onClick={reset} type="button">
          Перезагрузить экран
        </button>
      </div>
    </main>
  );
}
