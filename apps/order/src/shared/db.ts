import { PrismaClient, Prisma } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { config } from "./config";
export type Tx = Prisma.TransactionClient;
type Boundary = "control"|"tenant";
const clients:Partial<Record<Boundary,PrismaClient>>={};
export function db(boundary:Boundary){
 const env=config();
 return clients[boundary]??=new PrismaClient({adapter:new PrismaPg({
  connectionString:boundary==="control"?env.CONTROL_DATABASE_URL:env.TENANT_DATABASE_URL,
  max:6,connectionTimeoutMillis:5000,statement_timeout:8000,
 })});
}
