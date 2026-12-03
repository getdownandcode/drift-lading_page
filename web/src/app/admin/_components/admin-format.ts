export function formatCurrencyMinor(minor: number, currency = "INR"): string {
  const safeCurrency = currency === "USD" ? "USD" : "INR";
  return new Intl.NumberFormat(safeCurrency === "INR" ? "en-IN" : "en-US", {
    style: "currency",
    currency: safeCurrency,
    maximumFractionDigits: minor % 100 === 0 ? 0 : 2,
  }).format((minor || 0) / 100);
}

export function formatShortDate(value?: string | null): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(value));
}

export function formatDateTime(value?: string | null): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

export function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "—";
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
