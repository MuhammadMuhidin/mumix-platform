import argon2 from 'argon2';
import {createAccountAuth} from '../shared/platform-account-auth.mjs';
import {db,tx,principal} from './db.mjs';
export const {sessionCookies,cookieOptions,hashPassword,passwordMatches,login,identity,logout,changePassword}=createAccountAuth({product:'absen',db,tx,principal,argon2});
