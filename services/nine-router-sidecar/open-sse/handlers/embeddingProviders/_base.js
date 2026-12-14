// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
// Shared embedding helpers
export function bearerAuth(creds) {
  return { "Authorization": `Bearer ${creds.apiKey || creds.accessToken}` };
}
