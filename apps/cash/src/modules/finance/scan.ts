import { createConnection } from "node:net";
import { config } from "@/shared/config";
import { Fault } from "@/shared/errors";

const unavailable = () =>
  new Fault(503, "Pemindai berkas belum tersedia. Coba kembali.");
export async function scan(bytes: Buffer) {
  const { CLAMD_HOST: host, CLAMD_PORT: port } = config();
  if (!host) throw unavailable();
  await new Promise<void>((resolve, reject) => {
    const socket = createConnection({ host, port });
    const timeout = setTimeout(() => socket.destroy(unavailable()), 12000);
    let reply = "";
    socket.on("connect", () => {
      const length = Buffer.alloc(4);
      length.writeUInt32BE(bytes.length);
      socket.write(
        Buffer.concat([
          Buffer.from("zINSTREAM\0"),
          length,
          bytes,
          Buffer.alloc(4),
        ]),
      );
    });
    socket.on("data", (part) => {
      reply += part.toString("ascii");
      if (reply.length > 512) socket.destroy(unavailable());
      if (!reply.includes("\0")) return;
      if (reply === "stream: OK\0") resolve();
      else if (reply.endsWith(" FOUND\0"))
        reject(new Fault(422, "Pemindai menolak berkas ini."));
      else reject(unavailable());
      socket.destroy();
    });
    socket.on("error", () => reject(unavailable()));
    socket.on("close", () => {
      clearTimeout(timeout);
      reject(unavailable());
    });
  });
}
