import { CashOverview } from "./overview";
import { portalDto } from "@/modules/transparency/dto";
import Link from "next/link";
import { ActionForm } from "../forms";
import { dashboard } from "@/modules/tenant/service";
import { protectedPage } from "@/shared/page-auth";
const status = {
  ACTIVE: "Aktif",
  PENDING: "Menunggu aktivasi",
  EXPIRED: "Kedaluwarsa",
  REVOKED: "Dicabut",
};
export default async function Dashboard() {
  const { entitlement, profile } = await protectedPage(dashboard);
  const preview = profile && portalDto(profile.name, profile.slug);
  const write = entitlement === "ACTIVE";
  return (
    <>
      <div className="row">
        <h1>Kas saya</h1>
        <ActionForm path="/api/auth/logout" label="Keluar" logout />
      </div>
      {(write || entitlement === "EXPIRED") && <CashOverview />}
      <section>
        <h2>Langganan</h2>
        <p>{status[entitlement]}</p>
        {!write && (
          <p>
            Hubungi admin MUMIX untuk mengaktifkan atau memperpanjang akses.
          </p>
        )}
      </section>
      <section>
        <h2>Portal transparansi</h2>
        <a href="/api/customer/export" download>
          Ekspor identitas kas (JSON)
        </a>
        {profile ? (
          <>
            <p>
              {profile.name} · {profile.status}
            </p>
            <p>
              Alamat <code>/member/{profile.slug}</code>
            </p>
            {profile.status === "PUBLISHED" && write && (
              <Link href={`/member/${profile.slug}`}>Lihat portal publik</Link>
            )}
          </>
        ) : (
          <p>Identitas kas belum diatur.</p>
        )}
        {write && profile?.status !== "ARCHIVED" && (
          <ActionForm
            path="/api/customer/portal"
            label="Simpan identitas"
            fixed={
              profile
                ? { action: "SAVE", profileId: profile.id }
                : { action: "SAVE" }
            }
            fields={[
              {
                name: "name",
                label: "Nama kas untuk publik",
                value: profile?.name,
              },
              {
                name: "slug",
                label: "Slug portal",
                value: profile?.slug,
                readOnly: profile?.locked,
              },
            ]}
          />
        )}
      </section>
      {profile && preview && write && profile.status !== "ARCHIVED" && (
        <section>
          <h2>Publikasi</h2>
          <p>Identitas yang tampil bagi pengunjung</p>
          <blockquote>
            <strong>{preview.name}</strong>
            <br />
            /member/{preview.slug}
          </blockquote>
          {profile.status === "DRAFT" && (
            <ActionForm
              path="/api/customer/portal"
              label="Publikasikan portal"
              fixed={{ action: "PUBLISH", profileId: profile.id }}
              confirmText="Nama kas akan tampil kepada pengunjung dan slug menjadi permanen. Publikasikan?"
            />
          )}
          <ActionForm
            path="/api/customer/portal"
            label="Arsipkan portal"
            fixed={{ action: "ARCHIVE", profileId: profile.id }}
            confirmText="Arsipkan portal secara permanen? Alamat tetap dicadangkan."
          />
        </section>
      )}
    </>
  );
}
