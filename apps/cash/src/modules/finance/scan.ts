import { config } from "@/shared/config";
import { Fault } from "@/shared/errors";
import { scanUpload, ScannerError } from "@/shared/scanner";

export async function scan(bytes: Buffer) {
  const { CLAMD_HOST: host, CLAMD_PORT: port } = config();
  try {
    await scanUpload(bytes, host ?? "", port);
  } catch (error) {
    if (error instanceof ScannerError) throw new Fault(error.status, error.message);
    throw error;
  }
}
