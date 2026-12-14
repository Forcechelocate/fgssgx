// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
export function assetUrl(assetPath) {
    const baseUrl = String(import.meta.env.BASE_URL || '/').replace(/\/+$/, '/');
    return `${baseUrl}${String(assetPath).replace(/^\/+/, '')}`;
}
