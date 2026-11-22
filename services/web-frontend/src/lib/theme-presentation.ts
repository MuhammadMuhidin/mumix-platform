import { cache } from 'react';
import { z } from 'zod';
import { call } from './backend';
import { themeListing, themePresentation } from '@/themes/presentation';

// Network access only in server-owned data module, never in theme schemas or renderer chunks.
export const loadThemeCatalog = cache(() => call('invitation', '/themes/catalog', z.array(themeListing)));
export const loadThemePresentation = cache((id: string) =>
  call('invitation', '/theme-presentations/' + encodeURIComponent(id), themePresentation));
