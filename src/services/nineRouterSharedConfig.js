'use strict';

function configError() {
    return Object.assign(new Error('Shared 9Router configuration is invalid'), { code: 'SHARED_CONFIG_INVALID', status: 503 });
}

function positiveInteger(env, key, fallback) {
    const value = env[key] === undefined || env[key] === '' ? fallback : Number(env[key]);
    if (!Number.isSafeInteger(value) || value < 1) throw configError();
    return value;
}

function getSharedConfig(env = process.env) {
    if (env.NINEROUTER_SHARED_ENABLED !== 'true') return null;
    let url;
    try { url = new URL(env.NINEROUTER_SHARED_URL || 'https://xlayerbot.fun/v1'); } catch { throw configError(); }
    const key = String(env.NINEROUTER_SHARED_API_KEY || '').trim();
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || !key || /[\r\n]/.test(key)) throw configError();
    return {
        baseUrl: url.toString().replace(/\/+$/, ''),
        key,
        label: String(env.NINEROUTER_SHARED_LABEL || 'XBot Pool'),
        models: String(env.NINEROUTER_SHARED_MODELS || '').split(',').map(value => value.trim()).filter(Boolean),
        defaultModel: String(env.NINEROUTER_SHARED_DEFAULT_MODEL || '').trim(),
        rpm: positiveInteger(env, 'NINEROUTER_SHARED_RPM', 6),
        dailyRequests: positiveInteger(env, 'NINEROUTER_SHARED_DAILY_REQUESTS', 50),
        dailyTokens: positiveInteger(env, 'NINEROUTER_SHARED_DAILY_TOKENS', 100000),
        maxOutputTokens: positiveInteger(env, 'NINEROUTER_SHARED_MAX_OUTPUT_TOKENS', 2048),
        timeoutMs: positiveInteger(env, 'NINEROUTER_SHARED_TIMEOUT_MS', 60000)
    };
}

// A server-only opt-in, bound to the exact configured URL, not an arbitrary public-URL switch.
function validateSharedUrl(value) {
    const config = getSharedConfig();
    if (!config || String(value).replace(/\/+$/, '') !== config.baseUrl) throw configError();
    return config.baseUrl;
}

module.exports = { getSharedConfig, validateSharedUrl };
