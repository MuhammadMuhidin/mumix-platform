import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { mutation } from '@/shared/http';
import { clientAddress } from '@/shared/rate-limit';
import { recovery } from '@/modules/auth/customer-recovery';

const requestPassword = mutation(
  z.strictObject({ email: z.string().max(512) }),
  async ({ req }, { email }) => {
    await recovery.request(email, clientAddress(req.headers));
    return NextResponse.json({ status: 'requested' }, { status: 202 });
  },
);

const password = z.string().min(15).max(128);
const changePassword = mutation(
  z.strictObject({ token: z.string().max(64), password, confirmation: password })
    .refine(input => input.password === input.confirmation),
  async ({ req }, input) => {
    const status = await recovery.consume(input.token, input.password, clientAddress(req.headers));
    return NextResponse.json({ status }, { status: { changed: 200, invalid: 400, invalid_password: 400, expired: 410, rate_limited: 429 }[status] });
  },
);

const confirmEmail = mutation(
  z.strictObject({ token: z.string().max(64), operation: z.literal('confirm-email') }),
  async ({ req }, input) => {
    const status = await recovery.confirmEmailChange(input.token, clientAddress(req.headers));
    return NextResponse.json({ status }, { status: { changed: 200, setup_required: 200, invalid: 400, expired: 410, conflict: 409, rate_limited: 429 }[status] });
  },
);

export async function POST(request: NextRequest, { params }: RouteContext<'/api/auth/password-email/[operation]'>) {
  const { operation } = await params;
  if (operation === 'request') return requestPassword(request);
  if (operation === 'change') return changePassword(request);
  if (operation === 'confirm-email') return confirmEmail(request);
  return new Response(null, { status: 404 });
}
