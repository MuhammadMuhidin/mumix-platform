import { adminTask } from "@/modules/auth/guards";
import { platformEvent } from "@/modules/audit/service";
import { smtpOptions } from "@/shared/password-email/index.mjs";
import { Fault } from "@/shared/errors";
import { db } from "@/shared/db";

export async function signupAvailable() {
  const [row] = await db("control").$queryRaw<{ enabled: boolean }[]>`
    SELECT enabled FROM signup_settings WHERE singleton=true`;
  if (!row) throw new Error("SIGNUP_SETTINGS_MISSING");
  return row.enabled;
}

export function signupSetting(token: string | undefined) {
  return adminTask(token, async tx => {
    const [row] = await tx.$queryRaw<{ enabled: boolean }[]>`
      SELECT enabled FROM signup_settings WHERE singleton=true`;
    if (!row) throw new Error("SIGNUP_SETTINGS_MISSING");
    return row.enabled;
  });
}

export function changeSignupSetting(token: string | undefined, enabled: boolean, requestId: string) {
  return adminTask(token, async (tx, admin) => {
    if (enabled) {
      try {
        smtpOptions(process.env);
        if (!/^[a-f0-9]{64}$/i.test(process.env.SMTP_OUTBOX_KEY ?? "")) throw new Error("INVALID_OUTBOX_KEY");
      } catch {
        throw new Fault(503, "Konfigurasi email belum siap. Hubungi operator.");
      }
    }
    const [row] = await tx.$queryRaw<{ enabled: boolean }[]>`
      UPDATE signup_settings SET enabled=${enabled} WHERE singleton=true RETURNING enabled`;
    if (!row) throw new Error("SIGNUP_SETTINGS_MISSING");
    await platformEvent(tx, admin, enabled ? "SIGNUP_ENABLED" : "SIGNUP_DISABLED", admin, requestId);
    return row;
  });
}
