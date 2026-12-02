/** Shown for a moment while a screen's code downloads (first visit to that screen only). */
export function PageLoading({ fullScreen = false }: { fullScreen?: boolean }) {
  return (
    <div
      role="status"
      aria-label="Loading"
      className={`flex w-full items-center justify-center ${fullScreen ? 'min-h-[100dvh] bg-surface' : 'min-h-[40vh]'}`}
    >
      <span className="h-6 w-6 animate-spin rounded-full border-2 border-outline-variant border-t-on-surface motion-reduce:animate-none" />
    </div>
  );
}
