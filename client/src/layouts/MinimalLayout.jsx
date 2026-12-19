export function MinimalLayout({ children }) {
  return (
    <main className="min-h-screen bg-background text-foreground">
      <div className="mx-auto max-w-[1360px] px-8 py-10">{children}</div>
    </main>
  );
}
