import { createConnection } from "node:net";

export class ScannerError extends Error {
  readonly status: 422 | 503;
  constructor(status: 422 | 503) {
    super(status === 422 ? "Berkas ditolak pemindai." : "Pemindai berkas belum tersedia. Coba kembali.");
    this.status = status;
  }
}

// A complete, exact clean reply is the only successful outcome.
export async function scanUpload(
  bytes: Uint8Array,
  host = process.env.CLAMAV_HOST,
  port = Number(process.env.CLAMAV_PORT ?? 3310),
): Promise<void> {
  if (!bytes.length || bytes.length > 50 * 1024 * 1024) throw new ScannerError(422);
  if (!host || !Number.isInteger(port) || port < 1 || port > 65535) throw new ScannerError(503);
  await new Promise<void>((resolve, reject) => {
    const socket = createConnection({ host, port });
    const timer = setTimeout(() => finish(new ScannerError(503)), 30_000);
    let settled = false, reply = "", offset = 0, sent = false;
    function finish(error?: ScannerError) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      if (error) reject(error); else resolve();
    }
    function writeChunks() {
      while (!settled && offset < bytes.length) {
        const chunk = bytes.subarray(offset, offset + 64 * 1024);
        const length = Buffer.alloc(4);
        length.writeUInt32BE(chunk.length);
        offset += chunk.length;
        if (!socket.write(Buffer.concat([length, chunk]))) {
          socket.once("drain", writeChunks);
          return;
        }
      }
      if (!settled) { sent = true; socket.write(Buffer.alloc(4)); }
    }
    socket.once("connect", () => {
      if (socket.write("zINSTREAM\0")) writeChunks();
      else socket.once("drain", writeChunks);
    });
    socket.on("data", (part: Buffer) => {
      reply += part.toString("latin1");
      if (reply.length > 4096) return finish(new ScannerError(503));
      const terminator = reply.indexOf("\0");
      if (terminator < 0) return;
      if (terminator !== reply.length - 1) return finish(new ScannerError(503));
      if (reply === "stream: OK\0" && sent) finish();
      else if (reply.startsWith("stream: ") && reply.endsWith(" FOUND\0")) finish(new ScannerError(422));
      else finish(new ScannerError(503));
    });
    socket.once("error", () => finish(new ScannerError(503)));
    socket.once("close", () => finish(new ScannerError(503)));
  });
}
