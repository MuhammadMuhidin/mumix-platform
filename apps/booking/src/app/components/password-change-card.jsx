import "./password-recovery.css";
/**
 * @param {{requiredChange?:boolean,relogin?:boolean,error?:boolean,children:import("react").ReactNode}} props
 */
export default function PasswordChangeCard({requiredChange=false,relogin=false,error=false,children}){
  return <div className="mumix-auth-wrap"><section className="mumix-auth-card" aria-labelledby="mumix-password-change-title">
    <div className="mumix-auth-heading"><h1 id="mumix-password-change-title">Ganti kata sandi</h1>
    <p className="mumix-auth-description">{requiredChange?"Buat kata sandi baru untuk melanjutkan.":"Sesi lain akan berakhir setelah disimpan."} Gunakan minimal 15 karakter.{relogin?" Anda perlu masuk kembali setelah menyimpan.":""}</p></div>
    {error&&<p role="alert" className="error">Kata sandi tidak valid atau tidak cocok.</p>}
    {children}
  </section></div>;
}
