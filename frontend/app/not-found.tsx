export default function NotFound() {
  return (
    <main className="flex h-screen items-center justify-center bg-surface px-6 text-slate-100">
      <div className="max-w-md border border-line bg-panel p-5">
        <h1 className="text-lg font-semibold">Страница не найдена</h1>
        <p className="mt-2 text-sm text-slate-400">Такого экрана в локальном скринере нет.</p>
      </div>
    </main>
  );
}
