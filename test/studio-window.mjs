// app.firstWindow() may return the dock on a busy computer: wait for the studio by its address.
export async function studioWindow(app, timeout = 30000) {
  for (const end = Date.now() + timeout; Date.now() < end; await new Promise((r) => setTimeout(r, 100))) {
    const w = app.windows().find((p) => p.url().includes('studio.html'));
    if (w) return w;
  }
  throw new Error('studio window did not open');
}
