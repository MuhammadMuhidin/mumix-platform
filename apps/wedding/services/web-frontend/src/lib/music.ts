import { z } from 'zod';
import { id, slugSyntax } from './contracts';

export const catalogTrack = z.strictObject({ id, title: z.string() });
export type CatalogTrack = z.infer<typeof catalogTrack>;

export const musicTrack = catalogTrack.extend({
  license: z.string(), status: z.enum(['PENDING', 'REJECTED', 'DRAFT', 'ACTIVE', 'ARCHIVED', 'BLOCKED']),
});

export const musicRoute = z.union([
  z.tuple([z.enum(['catalog', 'admin-catalog']), id]),
  z.tuple([z.literal('demo'), z.string().max(128).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/), id]),
  z.tuple([z.literal('review'), id, id]),
  z.tuple([z.literal('live'), slugSyntax, id]),
]);

export function musicUrl(...path: z.infer<typeof musicRoute>) {
  return `/api/music/${path.map(encodeURIComponent).join('/')}`;
}
