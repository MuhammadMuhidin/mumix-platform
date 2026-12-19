// Synced from packages/shared-smtp. Run packages/shared-smtp/sync.py.
import type { CreateTransport, Mailer, Product } from './index.mjs';
import type { RoleTransaction, SqlValues } from './recovery.mjs';
export function createNotificationWorker<Tx>(options: {
  product: Product;
  transaction: RoleTransaction<Tx>;
  query(tx: Tx, sql: string, values: SqlValues): Promise<Record<string, unknown>[]>;
  createTransport: CreateTransport;
  env?: NodeJS.ProcessEnv;
  validateJob?(job: Record<string, unknown>): Promise<boolean>;
  resolveDetails?(job: Record<string, unknown>): Promise<string[] | null>;
  reportFailure?(): void;
}): {
  deliverNext(mailer: Pick<Mailer, 'send'>): Promise<boolean>;
  startWorker(): () => Promise<void>;
};
