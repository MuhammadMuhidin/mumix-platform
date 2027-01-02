// Synced from packages/shared-smtp. Run packages/shared-smtp/sync.py.
import type { CreateTransport, Product } from './index.mjs';
import type { SqlValues } from './recovery.mjs';

export const TRIAL_DAYS: 30;
export const SIGNUP_LIMITS: Readonly<Record<'codeSeconds' | 'attempts' | 'cooldownSeconds' | 'perEmailDay' | 'perIpHour' | 'perDay', number>>;
export type SignupStatus = 'sent' | 'verified' | 'created' | 'invalid' | 'invalid_code' | 'rate_limited' | 'busy' | 'unavailable';
export const signupResponses: Readonly<Record<SignupStatus, readonly [number, string]>>;

export function createSignup<Tx, Session>(options: {
  product: Product;
  origin: () => string;
  transaction: <T>(work: (tx: Tx) => Promise<T>) => Promise<T>;
  query: (tx: Tx, sql: string, values: SqlValues) => PromiseLike<Record<string, unknown>[]>;
  emailTaken: (tx: Tx, email: string) => Promise<boolean>;
  createTrial: (tx: Tx, input: { email: string; passwordHash: string; name: string; days: number }) => Promise<{ tenantId: string; session: Session; startedAt: string | Date; endsAt: string | Date }>;
  hashPassword: (password: string) => Promise<string>;
  requireName: boolean;
  maxEmailLength?: number;
  createTransport: CreateTransport;
  env?: NodeJS.ProcessEnv;
  reportFailure?: () => void;
}): {
  request(email: unknown, ip: string): Promise<SignupStatus>;
  verify(input: { email: unknown; code: unknown }, ip: string): Promise<{ status: SignupStatus; proof?: string }>;
  complete(input: { email: unknown; proof: unknown; password: unknown; name?: unknown }, ip: string): Promise<{ status: SignupStatus; session?: Session }>;
  deliverNext(mailer: { send(message: { to: string; subject: string; text: string; html: string; messageId: string }): Promise<unknown> }): Promise<boolean>;
  startWorker(): () => Promise<void>;
};
export function slugCandidate(name: string, attempt?: number): string;
