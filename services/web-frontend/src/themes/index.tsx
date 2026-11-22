import type { ReactNode } from 'react';
import { themeCatalog } from './catalog';
import { themeContent } from './contract';
import type { InvitationProps } from './invitation';

export { themeCatalog };

type Definition = (typeof themeCatalog)[number] & { schema: typeof themeContent };
const themes = new Map<string, Definition>(themeCatalog.map(theme => [theme.id, { ...theme, schema: themeContent }]));
export function getTheme(id: string) { return themes.get(id); }

// Impor dinamis per tema: katalog tidak mengimpor JSX, motion, atau CSS tema lain.
const rendererLoaders = {
  botanical: () => import('./botanical').then(module => module.Botanical),
  nocturne: () => import('./nocturne').then(module => module.Nocturne),
  'velvet-rose': () => import('./velvet-rose').then(module => module.VelvetRose),
  'puspa-jawa': () => import('./puspa-jawa').then(module => module.PuspaJawa),
  'ivory-studio': () => import('./ivory-studio').then(module => module.IvoryStudio),
  azura: () => import('./azura').then(module => module.Azura),
} satisfies Record<(typeof themeCatalog)[number]['id'], () => Promise<(props: InvitationProps) => ReactNode>>;

export async function renderTheme(id: string, props: InvitationProps) {
  if (!Object.prototype.hasOwnProperty.call(rendererLoaders, id)) {
    throw new Error('Tema tidak ditemukan');
  }
  const load = rendererLoaders[id as keyof typeof rendererLoaders];
  const Renderer = await load();
  return <Renderer {...props} />;
}
