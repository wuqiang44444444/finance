export function formatMoney(value: number, digits = 2): string {
  const sign = value < 0 ? "-" : "";
  return `${sign}$${Math.abs(value).toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
}

export function formatCompact(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "—";
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1_000_000_000_000) return `${sign}${(abs / 1_000_000_000_000).toFixed(2)} 万亿美元`;
  if (abs >= 100_000_000) return `${sign}${(abs / 100_000_000).toFixed(0)} 亿美元`;
  if (abs >= 1_000_000) return `${sign}${(abs / 1_000_000).toFixed(1)} 百万美元`;
  return formatMoney(value, 0);
}

export function formatPct(value: number | null | undefined, digits = 2, alreadyPercent = false): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const pct = alreadyPercent ? value : value * 100;
  const sign = pct > 0 ? "+" : "";
  return `${sign}${pct.toFixed(digits)}%`;
}

export function formatNumber(value: number | null | undefined, digits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return value.toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: digits });
}

export function pnlClass(value: number): string {
  if (value > 0) return "up";
  if (value < 0) return "down";
  return "flat";
}

export function marketStateLabel(state: string): string {
  switch (state) {
    case "REGULAR":
      return "交易中";
    case "PRE":
    case "PREPRE":
      return "盘前";
    case "POST":
    case "POSTPOST":
      return "盘后";
    case "CLOSED":
      return "已收盘";
    default:
      return "行情更新";
  }
}

export function formatShanghaiTime(iso: string): string {
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}
