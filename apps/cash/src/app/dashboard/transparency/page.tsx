import Link from "next/link";
import { ActionForm } from "@/app/forms";
import { dashboard, portalSettings } from "@/modules/tenant/service";
import { previewPortal } from "@/modules/transparency/service";
import { protectedPage } from "@/shared/page-auth";
import { config } from "@/shared/config";
import { CashWorkspace } from "../workspace";
import { ShareLink, VisibilityForm } from "./visibility";

export default async function Transparency() {
  const { entitlement, profile } = await protectedPage(dashboard);
  const write = entitlement === "ACTIVE" && profile?.status !== "ARCHIVED";
  const settings =
    write && profile
      ? await protectedPage(async (token) => {
          const settings = await portalSettings(token);
          return settings
            ? { settings, preview: await previewPortal(token) }
            : null;
        })
      : null;
  const publicLink =
    entitlement === "ACTIVE" && profile?.status === "PUBLISHED"
      ? "/member/" + profile.slug
      : null;
  const status =
    profile &&
    { DRAFT: "Draf", PUBLISHED: "Terbit", ARCHIVED: "Diarsipkan" }[
      profile.status
    ];
  return (
    <CashWorkspace current="transparency">
      <div className="page-heading">
        <h1>Transparansi</h1>
        <p>Atur halaman kas yang dapat diakses anggota melalui tautan.</p>
      </div>
      <section>
        <div className="row">
          <h2>Identitas kas</h2>
          {status && <span className="badge">{status}</span>}
        </div>
        {write ? (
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
        ) : (
          <p>{profile?.name ?? "Identitas kas belum diatur."}</p>
        )}
        {profile?.locked && (
          <p className="muted">Alamat /member/{profile.slug} telah dikunci.</p>
        )}
        {publicLink && (
          <div className="portal-share">
            <ShareLink
              address={new URL(publicLink, config().APP_ORIGIN).href}
            />
            <Link href={publicLink} prefetch={false}>
              Lihat portal publik
            </Link>
          </div>
        )}
      </section>
      {profile && settings && (
        <VisibilityForm
          key={profile.id + ":" + profile.status}
          profileId={profile.id}
          initial={settings.preview}
          settings={settings.settings}
        />
      )}
      {profile && write && (
        <section>
          <h2>Publikasi</h2>
          {profile.status === "DRAFT" && (
            <ActionForm
              path="/api/customer/portal"
              label="Publikasikan portal"
              fixed={{ action: "PUBLISH", profileId: profile.id }}
              confirmText="Nama kas dan data yang diizinkan akan tampil kepada pengunjung. Alamat portal menjadi permanen."
            />
          )}
          {profile.status === "PUBLISHED" && (
            <ActionForm
              path="/api/customer/portal"
              label="Arsipkan portal"
              fixed={{ action: "ARCHIVE", profileId: profile.id }}
              confirmText="Portal tidak dapat dibuka lagi. Alamat tetap dicadangkan."
            />
          )}
        </section>
      )}
      {entitlement !== "ACTIVE" && (
        <p className="notice">
          Portal tidak tersedia selama langganan tidak aktif.
        </p>
      )}
    </CashWorkspace>
  );
}
