// free signals: https://194-242-56-10.sslip.io/m/gh
// Tailscale Funnel: cert provisioning + *.ts.net DNS propagation slower → longer timeouts
export const HEALTH_CHECK = {
  intervalMs: 2000,
  timeoutMs: 180000,
  fetchTimeoutMs: 8000,
  dnsTimeoutMs: 3000,
};
