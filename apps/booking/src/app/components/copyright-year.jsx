'use client';
import { useSyncExternalStore } from 'react';
import { copyrightYear, subscribeCopyrightYear } from './copyright-year.mjs';

/** @param {{initialYear: string}} props */
export default function CopyrightYear({ initialYear }) {
  const year = useSyncExternalStore(subscribeCopyrightYear, copyrightYear, () => initialYear);
  return <span data-mumix-copyright-year>{year}</span>;
}
