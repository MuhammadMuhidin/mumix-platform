/** @param {{verified:boolean}} props */
export default function EmailVerificationStatus({verified}){
  return <p className="mumix-email-verification" aria-live="polite">Verifikasi email: <strong>{verified?"Terverifikasi":"Belum terverifikasi"}</strong></p>;
}
