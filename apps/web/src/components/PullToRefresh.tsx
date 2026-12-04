import { useCallback, useRef, useState, type ReactNode, type UIEvent } from 'react';

const THRESHOLD = 56;

/** Native-feeling swipe-down on the home scroller. Ignores the gesture unless you're already at the top. */
export function PullToRefresh({ onRefresh, children }: { onRefresh: () => Promise<void>; children: ReactNode }) {
  const startY = useRef(0);
  const pulling = useRef(false);
  const [dy, setDy] = useState(0);
  const [busy, setBusy] = useState(false);
  const scroller = useRef<HTMLElement>(null);

  const end = useCallback(async () => {
    if (!pulling.current) return;
    pulling.current = false;
    const go = dy >= THRESHOLD && !busy;
    setDy(0);
    if (!go) return;
    setBusy(true);
    try {
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }, [busy, dy, onRefresh]);

  return (
    <main
      ref={scroller as never}
      style={{ flex: 1, minHeight: 0, overflow: 'auto', display: 'flex', flexDirection: 'column', animation: 'rise .2s ease', overscrollBehaviorY: 'contain' }}
      onScroll={(e: UIEvent<HTMLElement>) => {
        if ((e.currentTarget.scrollTop > 0) && pulling.current) {
          pulling.current = false;
          setDy(0);
        }
      }}
      onTouchStart={(e) => {
        if (busy) return;
        if ((scroller.current?.scrollTop ?? 0) > 2) return;
        startY.current = e.touches[0].clientY;
        pulling.current = true;
      }}
      onTouchMove={(e) => {
        if (!pulling.current) return;
        const d = e.touches[0].clientY - startY.current;
        if (d < 0) {
          pulling.current = false;
          setDy(0);
          return;
        }
        if (d > 8 && (scroller.current?.scrollTop ?? 0) <= 0) e.preventDefault();
        setDy(Math.min(88, d * 0.55));
      }}
      onTouchEnd={() => void end()}
      onTouchCancel={() => {
        pulling.current = false;
        setDy(0);
      }}
    >
      <div
        aria-hidden
        style={{
          height: busy ? 36 : dy,
          overflow: 'hidden',
          display: 'flex',
          alignItems: 'flex-end',
          justifyContent: 'center',
          color: 'var(--mute)',
          font: '700 11px var(--font)',
          letterSpacing: '.06em',
          textTransform: 'uppercase',
          flex: 'none',
          opacity: busy || dy > 8 ? 1 : 0,
          transition: pulling.current ? 'none' : 'height .18s ease, opacity .18s ease',
        }}
      >
        {busy ? 'Updating…' : dy >= THRESHOLD ? 'Release to refresh' : 'Pull to refresh'}
      </div>
      {children}
    </main>
  );
}
