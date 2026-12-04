import {cookies} from 'next/headers';
import {cache} from 'react';
import {session,cookieName,adminSessionCookie} from './auth.mjs';
import {HttpError} from './db.mjs';
import {ssoRequired} from './admin-sso.mjs';

// Request-local memoization only; every new request validates the database session.
export const currentSession=cache(async(admin=false)=>{
 const sso=admin&&ssoRequired();
 const raw=(await cookies()).get(sso?adminSessionCookie:cookieName)?.value;
 if(!raw)return null;
 try{return await session(raw,admin?['admin']:['admin','owner','staff'],true);}
 catch(e){if(e instanceof HttpError&&(e.status===401||e.status===403))return null;throw e;}
});
