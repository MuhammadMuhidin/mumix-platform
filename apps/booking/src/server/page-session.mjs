import {cookies} from 'next/headers';
import {cache} from 'react';
import {session,sessionCookies,sessionRoles} from './auth.mjs';
import {HttpError} from './db.mjs';

// Request-local memoization only; every new request validates the database session.
export const currentSession=cache(async(area)=>{
 const raw=(await cookies()).get(sessionCookies[area])?.value;
 if(!raw)return null;
 try{const actor=await session(raw,sessionRoles[area],true);return {...actor,asOf:Date.now()};}
 catch(e){if(e instanceof HttpError&&(e.status===401||e.status===403))return null;throw e;}
});
