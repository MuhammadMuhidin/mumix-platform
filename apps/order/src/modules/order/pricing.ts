export type PricedLine = { unitPrice: number; quantity: number; additions: readonly number[] };
export type FeePolicy = { serviceBps: number; taxBps: number; taxBase: "SUBTOTAL" | "SUBTOTAL_WITH_SERVICE" };
export type Totals = { subtotal: number; serviceFee: number; tax: number; total: number };
const maxRupiah = 1_000_000_000_000;
function integer(value: number, min: number, max: number): void {
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new RangeError("Invalid integer amount");
}
function money(value: number): bigint {
  integer(value, 0, maxRupiah);
  return BigInt(value);
}
function safe(value: bigint): number {
  if (value > BigInt(maxRupiah)) throw new RangeError("Order limit exceeded");
  return Number(value);
}
function fee(base: bigint, bps: number): bigint {
  integer(bps, 0, 10_000);
  return (base * BigInt(bps) + 5_000n) / 10_000n;
}
// All values must be obtained from server-side catalog snapshots, never submitted prices.
export function calculateTotals(lines: readonly PricedLine[], policy: FeePolicy): Totals {
  if (lines.length < 1 || lines.length > 100) throw new RangeError("Invalid order size");
  let subtotal = 0n;
  for (const line of lines) {
    integer(line.quantity, 1, 100);
    if (line.additions.length > 50) throw new RangeError("Too many additions");
    subtotal += (money(line.unitPrice) + line.additions.reduce((sum, price) => sum + money(price), 0n)) * BigInt(line.quantity);
  }
  const serviceFee = fee(subtotal, policy.serviceBps);
  if (policy.taxBase !== "SUBTOTAL" && policy.taxBase !== "SUBTOTAL_WITH_SERVICE") throw new RangeError("Invalid tax base");
  const tax = fee(policy.taxBase === "SUBTOTAL" ? subtotal : subtotal + serviceFee, policy.taxBps);
  return { subtotal: safe(subtotal), serviceFee: safe(serviceFee), tax: safe(tax), total: safe(subtotal + serviceFee + tax) };
}
export function cashChange(total: number, tendered: number): number {
  const difference = money(tendered) - money(total);
  if (difference < 0n) throw new RangeError("Insufficient payment");
  return safe(difference);
}
