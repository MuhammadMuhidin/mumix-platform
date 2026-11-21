export function storeContact() {
  const phone = process.env.ADMIN_WA;
  return phone && /^[1-9]\d{6,14}$/.test(phone)
    ? `https://wa.me/${phone}`
    : undefined;
}
