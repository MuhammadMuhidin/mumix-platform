import { S3Client } from "@aws-sdk/client-s3";
import { config } from "./config";

export function storageClient() {
  const c = config();
  return new S3Client({
    region: "us-east-1",
    endpoint: c.STORAGE_ENDPOINT,
    forcePathStyle: true,
    credentials: {
      accessKeyId: c.STORAGE_ACCESS_KEY,
      secretAccessKey: c.STORAGE_SECRET_KEY,
    },
  });
}
