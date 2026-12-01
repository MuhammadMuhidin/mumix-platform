"use client";
import SecurePasswordField from "./secure-password-field";
type Props={label:string;name:string;autoComplete:"current-password"|"new-password";minLength?:number};
export default function PasswordField(props:Props){return <SecurePasswordField {...props}/>;}
