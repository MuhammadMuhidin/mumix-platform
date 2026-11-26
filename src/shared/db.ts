import { PrismaClient, Prisma } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { config } from "./config";
export type Tx = Prisma.TransactionClient;
type Boundary = "control" | "tenant" | "public";
const clients: Partial<Record<Boundary, PrismaClient>> = {};
export function db(boundary: Boundary) {
  const urls = {
    control: "CONTROL_DATABASE_URL",
    tenant: "TENANT_DATABASE_URL",
    public: "PUBLIC_DATABASE_URL",
  } as const;
  return (clients[boundary] ??= new PrismaClient({
    adapter: new PrismaPg({
      connectionString: config()[urls[boundary]],
      max: 6,
      connectionTimeoutMillis: 5000,
      statement_timeout: 8000,
    }),
  }));
}
