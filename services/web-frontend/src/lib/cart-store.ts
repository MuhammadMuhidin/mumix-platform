'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { z } from 'zod';
import type { ThemeListing } from '@/themes/presentation';
import { themeCatalog } from '@/themes/catalog';

const storageKey = 'temu-janji-cart';
const changeEvent = 'temu-janji-cart-change';
const schema = z.array(z.string());
export const MAX_THEME_QUANTITY = 99;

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
  // Legacy storage already contains theme IDs; repeated IDs represent additional units.
  const quantities = new Map<string, number>();
  const validIds = ids.filter(id => {
    if (!themeCatalog.some(theme => theme.id === id)) return false;
    const quantity = quantities.get(id) ?? 0;
    if (quantity >= MAX_THEME_QUANTITY) return false;
    quantities.set(id, quantity + 1);
    return true;
  });
  // A supplied catalog is the current active set; discarded themes cannot be checked out.
  const eligibleIds = catalog ? validIds.filter(id => catalog.some(theme => theme.id === id)) : validIds;
  const selection = (catalog ?? []).filter(({ id }) => eligibleIds.includes(id))
    .map(theme => ({ ...theme, quantity: quantities.get(theme.id) ?? 1 }));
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

  function setQuantity(id: string, quantity: number) {
    if (!catalog?.some(theme => theme.id === id) || !Number.isSafeInteger(quantity)) return;
    const next = Math.max(0, Math.min(MAX_THEME_QUANTITY, quantity));
    fallback = JSON.stringify([...eligibleIds.filter(item => item !== id), ...Array<string>(next).fill(id)]);
    try {
      localStorage.setItem(storageKey, fallback);
    } catch {
      // Keep the cart available for this browser session if storage is blocked.
    }
    dispatchEvent(new Event(changeEvent));
  }

  function add(id: string) {
    if (eligibleIds.includes(id)) return;
    setQuantity(id, 1);
  }
  function remove(id: string) {
    setQuantity(id, 0);
  }
  return { selection, count, add, remove, setQuantity };
}

