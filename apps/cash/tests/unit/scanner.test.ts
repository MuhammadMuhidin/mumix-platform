import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:net";
import { scanUpload, ScannerError } from "../../src/shared/scanner.ts";

test("scanner accepts only complete clean responses and rejects infections and truncated responses", async () => {
  for (const [reply, status] of [["stream: OK\0", 0], ["stream: test FOUND\0", 422], ["stream: OK", 503], ["stream: ERROR\0", 503], ["stream: OK\0junk", 503]] as const) {
    const server = createServer(socket => {
      let received = Buffer.alloc(0);
      socket.on("data", part => {
        if (!Buffer.isBuffer(part)) throw Error("Expected raw TCP bytes");
        received = Buffer.concat([received, part]);
        if (received.length === 19) {
          assert.equal(received.subarray(0, 10).toString(), "zINSTREAM\0");
          assert.equal(received.readUInt32BE(10), 1);
          assert.equal(received[14], 65);
          assert.equal(received.readUInt32BE(15), 0);
          socket.end(reply);
        }
      });
    });
    await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    try {
      const address = server.address();
      if (!address || typeof address === "string") throw Error("Test server unavailable");
      const result = scanUpload(Buffer.from("A"), "127.0.0.1", address.port);
      if (status) await assert.rejects(result, (error: unknown) => error instanceof ScannerError && error.status === status);
      else await result;
    } finally {
      await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    }
  }
});
test("missing scanner is never treated as clean", async () => {
  await assert.rejects(scanUpload(Buffer.from("A"), "", 3310), (error: unknown) => error instanceof ScannerError && error.status === 503);
});
