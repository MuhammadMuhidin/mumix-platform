import nodemailer from 'nodemailer';
import {createOperationalSignup} from '../shared/platform-signup.mjs';
import {hashPassword} from './auth.mjs';
import {db,tx,principal} from './db.mjs';

export async function signupEnabled(){
 const {rows:[row]}=await db('control').query('SELECT enabled FROM signup_settings WHERE singleton=true');
 if(!row)throw new Error('SIGNUP_SETTINGS_MISSING');
 return row.enabled;
}
export const signup=createOperationalSignup({
 product:'laundry',
 transaction:work=>tx('control',work),
 principal,
 hashPassword,
 createTransport:nodemailer.createTransport,
});
