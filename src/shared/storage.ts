import { randomUUID } from "node:crypto";
import { PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { config } from "./config";
import { customerTask } from "@/modules/auth/guards";

// Internal quarantine port. No HTTP upload, download, signed URL or publication in this phase.
export interface PrivateQuarantine {
  stage(session: string | undefined, data: Uint8Array): Promise<string>;
}
export class MinioQuarantine implements PrivateQuarantine {
  async stage(session: string | undefined, data: Uint8Array) {
    const tenantId = await customerTask(
      session,
      true,
      async (_, ctx) => ctx.tenantId,
    );
    const c = config();
    const key = tenantId + "/quarantine/" + randomUUID();
    const client = new S3Client({
      region: "us-east-1",
      endpoint: c.STORAGE_ENDPOINT,
      forcePathStyle: true,
      credentials: {
        accessKeyId: c.STORAGE_ACCESS_KEY,
        secretAccessKey: c.STORAGE_SECRET_KEY,
      },
    });
    try {
      await client.send(
        new PutObjectCommand({
          Bucket: c.STORAGE_BUCKET,
          Key: key,
          Body: data,
          ContentType: "application/octet-stream",
        }),
      );
    } finally {
      client.destroy();
    }
    return key;
  }
}
