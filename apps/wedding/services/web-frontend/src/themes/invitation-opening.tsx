'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useMusicSource } from './music-source';
import type { ThemeLabels } from './presentation';

export function InvitationOpening({ cover, coverImage, children, ambience, initiallyOpen = false, labels, navigation }: { cover: ReactNode; coverImage?: string; children: ReactNode; ambience?: ReactNode; initiallyOpen?: boolean; labels: ThemeLabels; navigation?: ReactNode }) {
  const [opened, setOpened] = useState(initiallyOpen);
  const content = useRef<HTMLDivElement>(null);
  const source = useMusicSource();
  const music = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [musicError, setMusicError] = useState(false);
  const { musicPlay, musicPause, musicUnavailable } = labels;
  const canPlayMusic = Boolean(source && musicPlay && musicPause && musicUnavailable);

  function playMusic() {
    const audio = music.current;
    if (!audio || document.hidden) return;
    for (const video of content.current?.querySelectorAll('video') ?? []) {
      if (!video.paused && !video.muted && video.volume > 0) video.pause();
    }
    setMusicError(false);
    if (audio.error) audio.load();
    void audio.play().catch((error: unknown) => {
      if (error instanceof DOMException && ['AbortError', 'NotAllowedError'].includes(error.name)) return;
      setMusicError(true);
    });
  }

  function pauseForVideo(target: EventTarget) {
    if (target instanceof HTMLVideoElement && !target.paused && !target.muted && target.volume > 0) {
      music.current?.pause();
    }
  }

  useEffect(() => {
    const audio = music.current;
    if (!audio) return;

    const pauseMusic = () => audio.pause();
    const pauseWhenHidden = () => {
      if (document.hidden) pauseMusic();
    };

    document.addEventListener('visibilitychange', pauseWhenHidden);
    window.addEventListener('pagehide', pauseMusic);
    return () => {
      document.removeEventListener('visibilitychange', pauseWhenHidden);
      window.removeEventListener('pagehide', pauseMusic);
      pauseMusic();
    };
  }, [source, canPlayMusic]);

  useEffect(() => {
    if (!opened || initiallyOpen) return;
    // Focus stays on the opened content for keyboard and screen-reader users,
    // while the first available section is shown immediately after the cover.
    const container = content.current;
    container?.focus({ preventScroll: true });
    container?.querySelector<HTMLElement>('.invitation-section')?.scrollIntoView({
      block: 'start',
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  }, [opened, initiallyOpen]);

  return (
    <>
      <header className="invitation-hero">
        {coverImage && <>
          {/* Direct image delivery works under the production CSP without inline styles. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="invitation-hero-demo-photo" src={coverImage} alt="" aria-hidden="true" fetchPriority="high" />
          <div className="invitation-hero-demo-shade" aria-hidden="true" />
        </>}
        {ambience}
        <div className="invitation-hero-copy">
          {cover}
          {!opened && <button type="button" onClick={() => {
            setOpened(true);
            playMusic();
          }}>{labels.openingButton}</button>}
        </div>
      </header>
      <div className="invitation-open-content" ref={content} tabIndex={-1} hidden={!opened}
        onPlayCapture={(event) => pauseForVideo(event.target)}
        onVolumeChangeCapture={(event) => pauseForVideo(event.target)}>{children}</div>
      {canPlayMusic && <>
        <audio ref={music} src={source} loop preload="none"
          onPlay={(event) => {
            if (document.hidden) event.currentTarget.pause();
            else setPlaying(true);
          }} onPause={() => setPlaying(false)}
          onError={() => { setPlaying(false); setMusicError(true); }} />
        {opened && <div className="invitation-music">
          <button type="button" aria-label={playing ? musicPause : musicPlay} onClick={() => {
            if (playing) music.current?.pause();
            else playMusic();
          }}>
            <svg aria-hidden="true" focusable="false" width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
              {playing ? <path d="M7 5h3v14H7zm7 0h3v14h-3z" /> : <path d="M8 5v14l11-7z" />}
            </svg>
          </button>
          {musicError && <span role="status">{musicUnavailable}</span>}
        </div>}
      </>}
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
