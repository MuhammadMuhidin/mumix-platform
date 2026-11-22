'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

export function InvitationOpening({ cover, children, initiallyOpen = false }: { cover: ReactNode; children: ReactNode; initiallyOpen?: boolean }) {
  const [opened, setOpened] = useState(initiallyOpen);
  const content = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (opened && !initiallyOpen) content.current?.focus();
  }, [opened, initiallyOpen]);

  return (
    <>
      <header className="invitation-hero">
        <div className="invitation-hero-copy">
          {cover}
          {!opened && <button type="button" onClick={() => setOpened(true)}>Buka Undangan</button>}
        </div>
      </header>
      <div className="invitation-open-content" ref={content} tabIndex={-1} hidden={!opened}>{children}</div>
    </>
  );
}

export function Countdown({ startsAt }: { startsAt: string }) {
  const [seconds, setSeconds] = useState<number | null>(null);

  useEffect(() => {
    const target = Date.parse(startsAt);
    if (!Number.isFinite(target)) return;
    function tick() {
      const remaining = Math.max(0, Math.ceil((target - Date.now()) / 1000));
      setSeconds(remaining);
      return remaining;
    }
    const timer = window.setInterval(() => {
      if (tick() === 0) window.clearInterval(timer);
    }, 1000);
    if (tick() === 0) window.clearInterval(timer);
    return () => window.clearInterval(timer);
  }, [startsAt]);

  if (seconds === null) return null;
  if (seconds === 0) return <p>Waktu acara utama telah tiba.</p>;
  const units = [
    ['Hari', Math.floor(seconds / 86400)],
    ['Jam', Math.floor(seconds / 3600) % 24],
    ['Menit', Math.floor(seconds / 60) % 60],
    ['Detik', seconds % 60],
  ] as const;

  return (
    <dl className="invitation-countdown" aria-label="Hitung mundur acara utama">
      {units.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
  );
}
