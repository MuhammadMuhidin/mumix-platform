export class Fault extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export const denied = () => new Fault(403, "Akses ditolak.");
export const missing = () => new Fault(404, "Tidak tersedia.");
export const unauthenticated = () => new Fault(401, "Silakan masuk kembali.");
export const conflict = () =>
  new Fault(409, "Perubahan bertentangan dengan keadaan saat ini.");
