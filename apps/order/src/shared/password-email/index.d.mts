// Synced from packages/shared-smtp. Run packages/shared-smtp/sync.py.
export type Product = 'order' | 'booking' | 'cash' | 'kos' | 'laundry' | 'absen';
export type Purpose = 'setup' | 'reset';
export type LinkPurpose = Purpose | 'email-change';

export interface OutboxContext {
  product: Product;
  purpose: LinkPurpose;
  accountId: string;
  jobId: string;
  email: string;
  expiresAt: Date;
}

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  messageId?: string;
  attachments?: { filename: string; content: Buffer; contentType: string; cid: string }[];
}

export interface SmtpOptions {
  host: string;
  port: number;
  secure: boolean;
  requireTLS: boolean;
  auth: { user: string; pass: string };
  tls: { minVersion: 'TLSv1.2'; rejectUnauthorized: true };
  connectionTimeout: number;
  greetingTimeout: number;
  socketTimeout: number;
  logger: false;
  debug: false;
  disableFileAccess: true;
  disableUrlAccess: true;
}

export type CreateTransport = (options: SmtpOptions) => {
  verify(): Promise<unknown>;
  sendMail(message: MailMessage & { from: { name: string; address: string } }): Promise<{ accepted: string[] }>;
  close?(): void;
};
export interface Mailer {
  verify(): Promise<void>;
  send(message: MailMessage): Promise<{ status: 'accepted' }>;
  close(): void;
}

export const TOKEN_TTL: Readonly<Record<LinkPurpose, number>>;
export function normalizeEmail(value: unknown): string;
export function hashToken(token: unknown): string;
export function issueToken(purpose: LinkPurpose, now?: Date): { token: string; tokenHash: string; expiresAt: Date };
export function sealToken(token: string, key: string, context: OutboxContext): string;
export function openToken(envelope: string, key: string, context: OutboxContext, now?: Date): string;
export function smtpOptions(env: NodeJS.ProcessEnv): SmtpOptions;
export function senderName(product: Product): string;
export function classifyFailure(error: unknown): 'temporary' | 'permanent';
export function retryDelay(attempt: number, error: unknown): number | null;
export function createMailer(createTransport: CreateTransport, env: NodeJS.ProcessEnv, product: Product): Mailer;
