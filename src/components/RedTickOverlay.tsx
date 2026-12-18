import { useEffect, useRef, useState } from 'react';

interface TickBurst {
  id: number;
  x: number;
  y: number;
}

export function RedTickOverlay() {
  const [ticks, setTicks] = useState<TickBurst[]>([]);
  const nextIdRef = useRef(1);

  useEffect(() => {
    const handleDocumentClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      const button = target?.closest('button');
      if (!button || button.disabled) return;

      const rect = button.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;

      const id = nextIdRef.current++;
      // Position the red tick prominently on the clicked button
      const x = rect.left + rect.width / 2;
      const y = rect.top + Math.min(rect.height * 0.35, 18);

      setTicks((prev) => [...prev.slice(-12), { id, x, y }]);

      window.setTimeout(() => {
        setTicks((prev) => prev.filter((item) => item.id !== id));
      }, 720);
    };

    document.addEventListener('click', handleDocumentClick, true);
    return () => {
      document.removeEventListener('click', handleDocumentClick, true);
    };
  }, []);

  if (ticks.length === 0) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-[100]" aria-hidden="true">
      {ticks.map((tick) => (
        <div
          key={tick.id}
          style={{ left: `${tick.x}px`, top: `${tick.y}px` }}
          className="fixed"
        >
          <span className="animate-red-tick-ring absolute left-0 top-0 h-7 w-7 rounded-full border-2 border-red-500/80" />
          <span className="animate-red-tick absolute left-0 top-0 flex h-6 w-6 items-center justify-center rounded-full border border-red-500 bg-[#090A0F]/95 text-sm font-bold leading-none text-red-500 shadow-lg shadow-black/60">
            ✓
          </span>
        </div>
      ))}
    </div>
  );
}
