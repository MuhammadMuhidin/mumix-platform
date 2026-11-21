import type { ReactNode } from 'react';
import { themeCatalog } from './catalog';
import { themeContent } from './contract';
import { Invitation, type InvitationProps } from './invitation';

export { themeCatalog };

const themes = new Map<string, CatalogThemeDefinition>(themeCatalog.map((theme) => [
  theme.id,
  {
    ...theme,
    schema: themeContent,
    render: (props) => <Invitation {...props} variant={theme.id} />,
  },
]));

type CatalogThemeDefinition = (typeof themeCatalog)[number] & {
  schema: typeof themeContent;
  render: (props: InvitationProps) => ReactNode;
};

export function getTheme(id: string) {
  return themes.get(id);
}
