import Link from 'next/link';
import { Navigation } from '@/components/navigation';
import { listOrders } from '@/lib/customer';
import { requireSession } from '@/lib/session';
import { getTheme } from '@/themes';

export default async function Dashboard() {
  const session = await requireSession('CUSTOMER');
  const orders = await listOrders(session);
  return (
    <>
      <Navigation area="customer" />
      <main className="shell">
        <h1>Pesanan Saya</h1>
        <p>{session.user.email}</p>
        {orders.length === 0 ? <p>Belum ada pesanan.</p> : (
          <ul className="records">
            {orders.map((order) => (
              <li key={order.id}>
                <div><strong>{getTheme(order.themeId)?.name ?? order.themeId}</strong><p className="identifier">{order.id}</p></div>
                <span className="status">{order.status}</span>
                <Link href={`/dashboard/${order.id}`}>{order.status === 'EXPIRED' ? 'Lihat Riwayat' : 'Buka Undangan'}</Link>
              </li>
            ))}
          </ul>
        )}
      </main>
    </>
  );
}
