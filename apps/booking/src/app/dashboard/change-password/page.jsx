// @ts-nocheck
import PasswordChangeCard from "../../components/password-change-card";
import Link from 'next/link';
import BookingWorkspace from '../workspace';
import {redirect} from 'next/navigation';
import {currentSession} from '../../../server/page-session.mjs';
import Logout from '../logout';
import PasswordForm from './password-form';
export default async function ChangePasswordPage({searchParams}){
 const area=(await searchParams).area==='admin'?'admin':'customer';
 const suffix=area==='admin'?'?area=admin':'';
 const actor=await currentSession(area);
 if(!actor)redirect('/login'+suffix);
 const card=<PasswordChangeCard requiredChange={actor.must_change_password} relogin={actor.role==="owner"}><PasswordForm area={area} requiredChange={actor.must_change_password}/>{actor.must_change_password?<Logout area={area}/>:<Link className="mumix-auth-cancel" href={'/dashboard'+suffix}>Batal</Link>}</PasswordChangeCard>;
 return actor.must_change_password?card:<BookingWorkspace actor={actor}>{card}</BookingWorkspace>;
}
