const SYMBOL_RE = /^[A-Z][A-Z0-9.\-]{0,9}$/;

export function normalizeSymbol(input: string): string | null {
  const symbol = input.trim().toUpperCase().replace(/-/g, ".");
  if (!SYMBOL_RE.test(symbol)) return null;
  return symbol;
}

export function yahooSymbol(symbol: string): string {
  return symbol.replace(/\./g, "-");
}

export function displaySymbol(symbol: string): string {
  return symbol.replace(/-/g, ".");
}

export function isSafeHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}
