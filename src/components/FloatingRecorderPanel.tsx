interface FloatingRecorderPanelProps {
  elapsedSeconds: number;
  onStop: () => void;
}

export function formatDuration(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function FloatingRecorderPanel({ elapsedSeconds, onStop }: FloatingRecorderPanelProps) {
  return (
    <aside
      aria-label="Active recording controls"
      className="fixed bottom-4 right-4 z-50 flex items-center gap-3 rounded-2xl border border-white/12 bg-[#12141C]/95 p-2 pl-3.5 shadow-2xl shadow-black/70 backdrop-blur-md sm:bottom-6 sm:right-6"
    >
      <div className="flex items-center gap-2">
        <span
          className="h-2.5 w-2.5 rounded-full bg-red-500 animate-pulse"
          aria-hidden="true"
        />
        <span className="text-xs font-semibold tracking-wider text-red-400">REC</span>
        <span className="font-mono-tabular text-base font-semibold text-white">
          {formatDuration(elapsedSeconds)}
        </span>
      </div>

      <button
        type="button"
        onClick={onStop}
        className="flex min-h-[44px] min-w-[88px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-red-500 active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#12141C]"
      >
        <span className="h-3 w-3 rounded-[2px] bg-white" aria-hidden="true" />
        <span>Stop</span>
      </button>
    </aside>
  );
}
