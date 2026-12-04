import {DashboardLayout} from '@/components/dashboard-layout';
import {TotpSettings} from '@/components/totp-settings';
export default function SecurityPage(){return <DashboardLayout area="admin"><div className="mumix-auth-wrap mumix-wedding-auth"><section className="mumix-auth-card"><h1>Keamanan akun</h1><TotpSettings/></section></div></DashboardLayout>;}
