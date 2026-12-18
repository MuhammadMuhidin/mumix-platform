// Synced from packages/shared-smtp. Run packages/shared-smtp/sync.py.
import type { CreateTransport, Mailer, Product, Purpose } from './index.mjs';

export { normalizeEmail } from './index.mjs';
export type SmtpStatus = 'queued' | 'processing' | 'accepted' | 'failed' | 'expired';
export type Status = SmtpStatus | 'completed';
export type Result = 'changed' | 'invalid' | 'expired' | 'rate_limited' | 'invalid_password';
export type Account = { id: string; email: string; setupPending: boolean; passwordHash?: string | null };
export type EmailChangeAction = 'request' | 'resend' | 'cancel';
export type EmailChangeStatus = { email: string; status: 'pending' | 'confirmed' | 'expired' | 'cancelled'; smtpStatus: SmtpStatus };
export type AccountFilter = { accountId: string; email?: never } | { accountId?: never; email: string };
export type Delivery = { purpose: Purpose; status: Status; smtpStatus: SmtpStatus; updatedAt: Date };
export type SqlValues = (string | number | Date)[];
export type RoleTransaction<Tx> = <T>(fn: (tx: Tx) => Promise<T>) => Promise<T>;

export const deliveryStatusLabels: Readonly<Record<SmtpStatus, string>>;
export function passwordStatusLabel(delivery: Delivery | null | undefined, setupPending: boolean, updated?: boolean): string;
export const emailChangeStatusLabels: Readonly<Record<EmailChangeStatus['status'], string>>;
export function pendingDelivery(delivery: Pick<Delivery, 'status'> | null | undefined): boolean;
export function canResendReset(delivery: Pick<Delivery, 'purpose' | 'status'> | null | undefined): boolean;
export function validPassword(value: unknown): value is string;
export function bindQueryParameters(statement: string, values: SqlValues): { strings: string[]; parameters: SqlValues };

export interface RecoveryOptions<Tx> {
  product: Product;
  origin(): string;
  passwordPath: string;
  transaction: RoleTransaction<Tx>;
  query(tx: Tx, sql: string, values: SqlValues): Promise<Record<string, unknown>[]>;
  findAccount(tx: Tx, filter: AccountFilter): Promise<Account | null>;
  passwordAllowed?(account: Account, password: string): boolean | Promise<boolean>;
  hashPassword(password: string): Promise<string>;
  updatePassword(tx: Tx, account: Account, passwordHash: string, purpose: Purpose): Promise<void>;
  emailChange: {
    path: string;
    findAccount(tx: Tx, accountId: string): Promise<Account | null>;
    inUse(tx: Tx, email: string): Promise<boolean>;
    update(tx: Tx, account: Account, email: string): Promise<void>;
  };
  createTransport: CreateTransport;
  env?: NodeJS.ProcessEnv;
  reportWorkerFailure?(): void;
}

export interface Recovery<Tx> {
  issue(tx: Tx, account: Account, purpose: Purpose): Promise<boolean>;
  requestEmailChange(tx: Tx, account: Account, action: EmailChangeAction, email?: string): Promise<boolean>;
  confirmEmailChange(token: unknown, ip: string): Promise<Exclude<Result, 'invalid_password'> | 'conflict' | 'setup_required'>;
  cancelEmailChange(tx: Tx, accountId: string): Promise<void>;
  emailStatuses(tx: Tx, accountIds: string[]): Promise<Map<string, EmailChangeStatus>>;
  emailStatus(tx: Tx, accountId: string): Promise<EmailChangeStatus | null>;
  deliverNoticeNext(mailer: Pick<Mailer, 'send'>): Promise<boolean>;
  request(email: unknown, ip: string): Promise<void>;
  consume(token: unknown, password: unknown, ip: string): Promise<Result>;
  revoke(tx: Tx, accountId: string): Promise<void>;
  statuses(tx: Tx, accountIds: string[]): Promise<Map<string, Delivery>>;
  status(tx: Tx, accountId: string): Promise<Delivery | null>;
  startWorker(): () => Promise<void>;
  deliverNext(mailer: Pick<Mailer, 'send'>): Promise<boolean>;
}
export function createRecovery<Tx>(options: RecoveryOptions<Tx>): Recovery<Tx>;
