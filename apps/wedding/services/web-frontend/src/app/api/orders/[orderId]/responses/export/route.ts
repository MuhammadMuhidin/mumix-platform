import { BackendError } from '@/lib/backend';
import { id } from '@/lib/contracts';
import { listOrders, loadInvitation, loadResponseCounts, loadResponses } from '@/lib/customer';
import { readSession } from '@/lib/session';
import { loadThemePresentation } from '@/lib/theme-presentation';
import { buildResponseWorkbook } from '@/lib/response-workbook';

export const runtime = 'nodejs';
const privateHeaders = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const activeExports = new Set<string>();

function error(status: number, message: string) {
  return Response.json({ success: false, message }, { status, headers: privateHeaders });
}

export async function GET(request: Request, context: RouteContext<'/api/orders/[orderId]/responses/export'>) {
  let release: (() => void) | undefined;
  try {
    const session = await readSession('CUSTOMER');
    if (!session || session.user.role !== 'CUSTOMER') return error(401, 'Masuk sebagai pelanggan terlebih dahulu.');
    const parsed = id.safeParse((await context.params).orderId);
    if (!parsed.success) return error(404, 'Pesanan tidak ditemukan.');
    const orderId = parsed.data;
    const order = (await listOrders(session)).find(item => item.id === orderId && item.customerId === session.user.id);
    if (!order) return error(404, 'Pesanan tidak ditemukan.');
    const invitation = await loadInvitation(orderId, session);
    // Invitation state is authoritative; order synchronization can lag behind expiration.
    if (!invitation || invitation.status !== 'EXPIRED') return error(409, 'Arsip hanya tersedia setelah undangan kedaluwarsa.');
    const key = session.user.id;
    if (activeExports.has(key) || activeExports.size >= 2) return error(429, 'Coba unduh kembali setelah proses sebelumnya selesai.');
    activeExports.add(key);
    release = () => { activeExports.delete(key); };

    const counts = await loadResponseCounts(orderId, session);
    const total = Math.max(counts.wishes, counts.rsvps);
    if (!total) return error(409, 'Belum ada respons tamu.');
    // The existing backend accepts offsets up to six digits. Never silently truncate.
    if (total > 1_000_000) return error(413, 'Arsip terlalu besar untuk diunduh melalui layanan ini.');
    const data: Awaited<ReturnType<typeof loadResponses>> = { wishes: [], rsvps: [] };
    for (let offset = 0; offset < total; offset += 50) {
      if (request.signal.aborted) return error(408, 'Unduhan dibatalkan.');
      const page = await loadResponses(orderId, offset, 50, session);
      data.wishes.push(...page.wishes);
      data.rsvps.push(...page.rsvps);
    }
    if (data.wishes.length !== counts.wishes || data.rsvps.length !== counts.rsvps) {
      return error(409, 'Data arsip berubah. Silakan unduh kembali.');
    }
    const couple = [invitation.content.bride, invitation.content.groom]
      .filter((name): name is string => typeof name === 'string' && !!name.trim()).map(name => name.trim()).join(' & ') || 'Belum tercatat';
    const themeName = (await loadThemePresentation(order.themeId)).theme.name;
    const workbook = buildResponseWorkbook({ couple, themeName, publishedAt: invitation.publishedAt, expiredAt: invitation.expiredAt }, data);
    const filename = 'Respons-Tamu-' + invitation.slug + '.xlsx';
    return new Response(new Uint8Array(workbook), { headers: {
      ...privateHeaders,
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="' + filename + '"',
      'Content-Length': String(workbook.length),
    } });
  } catch (cause) {
    if (cause instanceof BackendError && [401, 403, 404].includes(cause.status)) return error(cause.status, 'Akses arsip tidak tersedia.');
    return error(503, 'Arsip belum dapat diunduh. Silakan coba lagi.');
  } finally {
    release?.();
  }
}
