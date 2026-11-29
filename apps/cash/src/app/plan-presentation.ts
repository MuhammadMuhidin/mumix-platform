export type PublicPlan = { name: string; days: number; price: string; description?: string };

function presentation(days: number): { months?: number; description: string } {
  switch (days) {
    case 30:
      return { months: 1, description: "Cocok untuk pelanggan baru." };
    case 90:
      return { months: 3, description: "Cocok untuk kas kegiatan." };
    case 180:
      return { months: 6, description: "Cocok untuk kas kelas." };
    case 365:
      return { months: 12, description: "Cocok untuk kas rutin jangka panjang." };
    default:
      return { description: "Pilih durasi sesuai kebutuhan kas Anda." };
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
    const { months, description } = presentation(plan.days);
    const price = BigInt(plan.price);
    const reference = months && months > 1 ? monthlyPrice * BigInt(months) : 0n;
    const savings = reference > price && price >= 0n
      ? Number(((reference - price) * 100n + reference / 2n) / reference)
      : 0;
    const bestValue = savings > 0 && plan.days > 0 && ordered.every((other) =>
      other === plan || other.days <= 0 ||
      price * BigInt(other.days) < BigInt(other.price) * BigInt(plan.days),
    );
    return { ...plan, description: plan.description?.trim() || description, savings, bestValue };
  });
}
