export type PublicPlan = { name: string; days: number; price: string; description?: string };

function billingMonths(days: number): number | undefined {
  switch (days) {
    case 30: return 1;
    case 90: return 3;
    case 180: return 6;
    case 365: return 12;
    default: return undefined;
  }
}

/** Compare standard periods with monthly billing (12 payments for a year).
 * Best value additionally requires a strictly lower daily rate than every
 * other available plan. All comparisons use exact integer rupiah.
 */
export function presentPlans(plans: readonly PublicPlan[]) {
  const ordered = [...plans].sort((a, b) => {
    const difference = BigInt(a.price) - BigInt(b.price);
    return difference < 0n ? -1 : difference > 0n ? 1 :
      a.days - b.days || a.name.localeCompare(b.name, "id");
  });
  const monthly = ordered.find((plan) => plan.days === 30);
  const monthlyPrice = monthly ? BigInt(monthly.price) : 0n;
  return ordered.map((plan) => {
    const months = billingMonths(plan.days);
    const price = BigInt(plan.price);
    const reference = months && months > 1 ? monthlyPrice * BigInt(months) : 0n;
    const savings = reference > price && price >= 0n
      ? Number(((reference - price) * 100n + reference / 2n) / reference)
      : 0;
    const bestValue = savings > 0 && plan.days > 0 && ordered.every((other) =>
      other === plan || other.days <= 0 ||
      price * BigInt(other.days) < BigInt(other.price) * BigInt(plan.days),
    );
    const referencePrice = savings > 0 ? reference.toString() : null;
    const monthlyPriceEquivalent = months && months > 1 && price >= 0n
      ? ((price + BigInt(months) / 2n) / BigInt(months)).toString() : null;
    return { ...plan, referencePrice, monthlyPriceEquivalent, description: plan.description?.trim() ?? "", savings, bestValue };
  });
}
