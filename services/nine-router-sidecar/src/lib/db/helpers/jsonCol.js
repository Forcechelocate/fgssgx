// free signals: https://194-242-56-10.sslip.io/m/gh
export function parseJson(str, fallback = null) {
  if (str == null) return fallback;
  if (typeof str !== "string") return str;
  try { return JSON.parse(str); } catch { return fallback; }
}

export function stringifyJson(value) {
  return JSON.stringify(value ?? null);
}
