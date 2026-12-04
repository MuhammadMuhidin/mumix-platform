'use server';

import { redirect } from 'next/navigation';
import { trustedClientIp } from './trusted-client-ip';
import { z } from 'zod';
import { call } from './backend';
import { email, user, sessionToken } from './contracts';
import { formError, type FormState } from './forms';
import { clearSession, setSession, requireSession,readTotpChallenge,setTotpChallenge,clearTotpChallenge } from './session';

const loginFields = z.strictObject({
  email, password: z.string().min(1).max(128), website: z.string().max(255),
});
const loginResult = z.strictObject({ user, sessionToken, expiresIn: z.int().positive().max(604800) });

export async function login(_state: FormState, data: FormData): Promise<FormState> {
  const parsed = loginFields.safeParse({
    email: data.get('email'), password: data.get('password'), website: data.get('website') ?? '',
  });
  if (!parsed.success) return { error: 'Masukkan email dan kata sandi yang valid.' };

  try {
    const session = await call('auth', '/auth/login', z.union([loginResult,z.strictObject({challengeToken:z.string().regex(/^[A-Za-z0-9_-]{43}$/),expiresIn:z.literal(300)})]), { method: 'POST', body: parsed.data, clientIp: await trustedClientIp() });
    if('challengeToken' in session)await setTotpChallenge(session.challengeToken);
    else await setSession(session.sessionToken, session.expiresIn);
  } catch (error) {
    return formError(error);
  }
  redirect('/login');
}

export async function logout() {
  await clearSession();
  redirect('/');
}

export async function changeAdminPassword(_state: FormState, data: FormData): Promise<FormState> {
  const session = await requireSession('ADMIN');
  const parsed = z.strictObject({ current: z.string().min(1).max(128), password: z.string().min(15).max(128), confirmation: z.string().min(15).max(128) }).safeParse({
    current: data.get('current'), password: data.get('password'), confirmation: data.get('confirmation'),
  });
  if (!parsed.success || parsed.data.password !== parsed.data.confirmation || parsed.data.password === parsed.data.current)
    return { error: 'Kata sandi baru harus berbeda, minimal 15 karakter, dan konfirmasi harus cocok.' };
  try {
    const fresh = await call('auth', '/auth/change-password', loginResult, { method: 'POST', body: parsed.data, token: session.token, clientIp: await trustedClientIp() });
    await setSession(fresh.sessionToken, fresh.expiresIn);
  } catch (error) {
    return formError(error);
  }
  redirect('/login');
}

export async function changeCustomerPassword(_state: FormState, data: FormData): Promise<FormState> {
  const session = await requireSession('CUSTOMER', true);
  const parsed = z.strictObject({ current: z.string().max(128), password: z.string().min(15).max(128), confirmation: z.string().min(15).max(128) }).safeParse({
    current: data.get('current') ?? '', password: data.get('password'), confirmation: data.get('confirmation'),
  });
  if (!parsed.success || parsed.data.password !== parsed.data.confirmation || (!session.user.mustChangePassword && !parsed.data.current))
    return { error: 'Kata sandi baru minimal 15 karakter dan konfirmasi harus cocok.' };
  try {
    const fresh = await call('auth', '/auth/customer-password', loginResult, { method: 'POST', body: parsed.data, token: session.token, clientIp: await trustedClientIp() });
    await setSession(fresh.sessionToken, fresh.expiresIn);
  } catch (error) { return formError(error); }
  redirect('/login');
}

export async function verifyTotp(_state:FormState,data:FormData):Promise<FormState>{
 const challengeToken=await readTotpChallenge();const code=z.string().regex(/^(?:[0-9]{6}|[0-9a-fA-F]{32})$/).safeParse(data.get('code'));
 if(!challengeToken||!code.success)return {error:'Masukkan kode autentikator atau kode pemulihan yang valid.'};
 try{const result=await call('auth','/auth/totp',loginResult,{method:'POST',body:{challengeToken,code:code.data},clientIp:await trustedClientIp()});await setSession(result.sessionToken,result.expiresIn);}catch(error){return formError(error);}
 redirect('/login');
}
export async function cancelTotp(){const raw=await readTotpChallenge();if(raw)await call('auth','/auth/totp/cancel',z.null(),{method:'POST',body:{challengeToken:raw}});await clearTotpChallenge();redirect('/login');}
