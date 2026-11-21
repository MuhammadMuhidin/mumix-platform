import { randomBytes } from 'node:crypto';
import { type NextRequest, NextResponse } from 'next/server';
import { upstream } from '@/lib/backend';
import { slug } from '@/lib/contracts';
import { contentSecurityPolicy } from '@/content-security-policy';

export async function proxy(request: NextRequest) {
  const policy = contentSecurityPolicy(randomBytes(16).toString('base64'));
  const candidate = request.nextUrl.pathname.split('/').filter(Boolean);
  if ((request.method === 'GET' || request.method === 'HEAD') && candidate.length === 1 && slug.safeParse(candidate[0]).success) {
    const result = await upstream('invitation', `/${candidate[0]}`, { method: 'HEAD' }).catch(() => null);
    if (result?.status === 410) {
      const body = '<!doctype html><html lang="id"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Undangan Kedaluwarsa</title><main><h1>Undangan Kedaluwarsa</h1><p>Masa aktif undangan ini telah berakhir.</p><a href="/">Kembali ke katalog</a></main></html>';
      return new NextResponse(request.method === 'HEAD' ? null : body, {
        status: 410,
        headers: {
          'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': policy, 'Cache-Control': 'private, no-store',
        },
      });
    }
  }
  const headers = new Headers(request.headers);
  headers.set('Content-Security-Policy', policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set('Content-Security-Policy', policy);
  response.headers.set('Cache-Control', 'private, no-store');
  return response;
}

export const config = {
  matcher: ['/((?!api(?:/|$)|health(?:/|$)|_next/|favicon.ico).*)'],
};
