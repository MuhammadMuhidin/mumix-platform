import { themeContent } from './contract';
import { Invitation, type InvitationProps } from './invitation';

const themes = {
  botanical: {
    id: 'botanical',
    name: 'Botanical',
    description: 'Hijau lembut dan tipografi klasik untuk suasana taman.',
    schema: themeContent,
    render: (props: InvitationProps) => <Invitation {...props} variant="botanical" />,
  },
  nocturne: {
    id: 'nocturne',
    name: 'Nocturne',
    description: 'Biru tengah malam dan aksen emas untuk resepsi yang intim.',
    schema: themeContent,
    render: (props: InvitationProps) => <Invitation {...props} variant="nocturne" />,
  },
} as const;

export const themeCatalog = Object.values(themes).map(({ id, name, description }) => ({ id, name, description }));

export function getTheme(id: string) {
  return Object.hasOwn(themes, id) ? themes[id as keyof typeof themes] : undefined;
}
