import type { ReactNode } from 'react';
import { themeCatalog } from './catalog';
import { themeContent } from './contract';
import type { InvitationProps } from './invitation';
import { Botanical } from './botanical';
import { Nocturne } from './nocturne';
import { VelvetRose } from './velvet-rose';
import { PuspaJawa } from './puspa-jawa';
import { IvoryStudio } from './ivory-studio';
import { Azura } from './azura';

export { themeCatalog };

type Definition = (typeof themeCatalog)[number] & {
  schema: typeof themeContent;
  render: (props: InvitationProps) => ReactNode;
};
const renderers: Record<(typeof themeCatalog)[number]['id'], Definition['render']> = {
  botanical: (props) => <Botanical {...props}/>,
  nocturne: (props) => <Nocturne {...props}/>,
  'velvet-rose': (props) => <VelvetRose {...props}/>,
  'puspa-jawa': (props) => <PuspaJawa {...props}/>,
  'ivory-studio': (props) => <IvoryStudio {...props}/>,
  azura: (props) => <Azura {...props}/>,
};
const themes = new Map<string, Definition>(themeCatalog.map(theme => [
  theme.id, { ...theme, schema: themeContent, render: renderers[theme.id] },
]));
export function getTheme(id: string) { return themes.get(id); }
