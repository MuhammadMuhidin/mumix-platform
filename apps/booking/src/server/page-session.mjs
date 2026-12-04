import {cookies} from 'next/headers';
import {cache} from 'react';
import {session,cookieName} from './auth.mjs';
import {HttpError} from './db.mjs';

// Request-local memoization only; every new request validates the database session.
export const currentSession=cache(async()=>{
 const raw=(await cookies()).get(cookieName)?.value;
 if(!raw)return null;
 try{return await session(raw,['admin','owner','staff'],true);}
 catch(e){if(e instanceof HttpError&&(e.status===401||e.status===403))return null;throw e;}
});

// Call only with a validated session; reject unknown roles.
export function resolveDestination(actor){
 if(!actor||!['admin','owner','staff'].includes(actor.role))return '/login';
 if(actor.must_change_password)return '/dashboard/change-password';
 return actor.role==='admin'?'/admin':'/dashboard';
}
