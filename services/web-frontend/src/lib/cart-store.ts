'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { z } from 'zod';
import type { ThemeListing } from '@/themes/presentation';
import { themeCatalog } from '@/themes/catalog';

const storageKey = 'temu-janji-cart';
const changeEvent = 'temu-janji-cart-change';
const schema = z.array(z.string());

function subscribe(callback: () => void) {
  addEventListener('storage', callback);
  addEventListener(changeEvent, callback);
  return () => {
    removeEventListener('storage', callback);
    removeEventListener(changeEvent, callback);
  };
}

let fallback = '[]';
function snapshot() {
  try {
    return localStorage.getItem(storageKey) ?? fallback;
  } catch {
    return fallback;
  }
}

export function useCart(catalog?: ThemeListing[]) {
  const stored = useSyncExternalStore(subscribe, snapshot, () => '[]');
  let ids: string[] = [];
  try {
    const parsed = schema.safeParse(JSON.parse(stored));
    if (parsed.success) ids = parsed.data;
  } catch {
    // A malformed browser cache is treated as an empty cart.
  }
  const validIds = ids.filter(id => themeCatalog.some(theme => theme.id === id));
  // A supplied catalog is the current active set; discarded themes cannot be checked out.
  const eligibleIds = catalog ? validIds.filter(id => catalog.some(theme => theme.id === id)) : validIds;
  const selection = (catalog ?? []).filter(({ id }) => eligibleIds.includes(id));
  const count = eligibleIds.length;
  const normalized = JSON.stringify(eligibleIds);

  useEffect(() => {
    if (!catalog || stored === normalized) return;
    fallback = normalized;
    try {
      localStorage.setItem(storageKey, normalized);
    } catch {
      // Keep the cart available in memory if browser storage is blocked.
    }
    dispatchEvent(new Event(changeEvent));
  }, [catalog, normalized, stored]);

  function add(id: string) {
    if (!catalog?.some(theme => theme.id === id)) return;
    const active = eligibleIds;
    if (active.includes(id)) return;
    fallback = JSON.stringify([...active, id]);
    try {
      localStorage.setItem(storageKey, fallback);
    } catch {
      // Keep the cart available for this browser session if storage is blocked.
    }
    dispatchEvent(new Event(changeEvent));
  }

  function remove(id: string) {
    const active = eligibleIds;
    fallback = JSON.stringify(active.filter((item) => item !== id));
    try {
      localStorage.setItem(storageKey, fallback);
    } catch {
      // Keep the cart available for this browser session if storage is blocked.
    }
    dispatchEvent(new Event(changeEvent));
  }
  return { selection, count, add, remove };
}

