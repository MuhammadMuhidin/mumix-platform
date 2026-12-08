// Run from an isolated CI application container (or the Cash development loopback).
import { createConnection } from "node:net";
import assert from "node:assert/strict";

const host = process.env.CLAMAV_HOST || process.env.CLAMD_HOST;
const port = Number(process.env.CLAMAV_PORT || process.env.CLAMD_PORT || 3310);
assert.ok(host, "Scanner hostname is required");

function scan(bytes) {
  return new Promise((resolve, reject) => {
    const socket = createConnection({ host, port });
    const timer = setTimeout(() => socket.destroy(Error("Scanner deadline")), 30_000);
    let reply = "";
    socket.once("connect", () => {
      const size = Buffer.alloc(4);
      size.writeUInt32BE(bytes.length);
      socket.write(Buffer.concat([Buffer.from("zINSTREAM\0"), size, bytes, Buffer.alloc(4)]));
    });
    socket.on("data", data => {
      reply += data.toString("ascii");
      if (reply.length > 4096) socket.destroy(Error("Invalid scanner response"));
      else if (reply.includes("\0")) { resolve(reply); socket.destroy(); }
    });
    socket.once("error", reject);
    socket.once("close", () => { clearTimeout(timer); reject(Error("Incomplete scanner response")); });
  });
}

assert.equal(await scan(Buffer.from("mumix synthetic clean file")), "stream: OK\0");
// EICAR is the standard harmless antivirus detection test, not live malware.
const eicar = Buffer.from("X5O!P%@AP[4\\PZX54(P^)7CC)7}" + "$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*");
assert.match(await scan(eicar), /^stream: [^\x00]+ FOUND\x00$/);
console.log("ClamAV rejected the EICAR test and accepted the clean fixture.");
