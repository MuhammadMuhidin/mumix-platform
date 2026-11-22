'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ThemeLabels } from './presentation';

export function InvitationOpening({ cover, children, ambience, initiallyOpen = false, labels, navigation }: { cover: ReactNode; children: ReactNode; ambience?: ReactNode; initiallyOpen?: boolean; labels: ThemeLabels; navigation?: ReactNode }) {
  const [opened, setOpened] = useState(initiallyOpen);
  const content = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (opened && !initiallyOpen) content.current?.focus();
  }, [opened, initiallyOpen]);

  return (
    <>
      <header className="invitation-hero">
        {ambience}
        <div className="invitation-hero-copy">
          {cover}
          {!opened && <button type="button" onClick={() => setOpened(true)}>{labels.openingButton}</button>}
        </div>
      </header>
      <div className="invitation-open-content" ref={content} tabIndex={-1} hidden={!opened}>{children}</div>
      {opened && navigation}
    </>
  );
}

export function Countdown({ startsAt, labels }: { startsAt: string; labels: ThemeLabels }) {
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
  if (seconds === 0) return <p>{labels.countdownFinished}</p>;
  const units = [
    [labels.countdownDays, Math.floor(seconds / 86400)],
    [labels.countdownHours, Math.floor(seconds / 3600) % 24],
    [labels.countdownMinutes, Math.floor(seconds / 60) % 60],
    [labels.countdownSeconds, seconds % 60],
  ] as const;

  return (
    <dl className="invitation-countdown" aria-label={labels.countdownAria}>
      {units.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
    </dl>
  );
}
