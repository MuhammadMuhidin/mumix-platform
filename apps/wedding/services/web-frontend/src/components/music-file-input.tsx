'use client';

import { useId, useState } from 'react';
import { musicFileError } from '@/lib/music-upload-validation';

export function MusicFileInput({ label }: { label: string }) {
  const errorId = useId();
  const [error, setError] = useState<string>();
  return <>
    <label>{label}<input name="file" type="file" accept="audio/mpeg,.mp3" required
      aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined}
      onChange={(event) => {
        const input = event.currentTarget;
        const file = input.files?.[0];
        const message = file ? musicFileError(file.size) : undefined;
        input.setCustomValidity(message ?? '');
        setError(message);
      }} /></label>
    {error && <p id={errorId} role="alert" className="error-text">{error}</p>}
  </>;
}
