// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
'use strict';

const crypto = require('crypto');
const { getSharedConfig } = require('./nineRouterSharedConfig');
const { createNineRouterConnection } = require('./nineRouterConnection');
const { createChatOrchestrator } = require('./chatOrchestrator');
const { normalizeTenantId } = require('./nineRouterTenantClient');
const { getSharedQuotaStore } = require('./nineRouterSharedQuota');
const PREFIX = 'shared::';
let modelCache;
const MODEL_CACHE_MS = 60000;

async function discoverSharedModels({ userId, signal, fetchImpl } = {}) {
    const config = getSharedConfig();
    if (!config) return { models: [], upstreams: [] };
    const identity = { userId: normalizeTenantId(userId), tenantId: normalizeTenantId(userId) };
    const cacheKey = crypto.createHash('sha256').update(JSON.stringify(config)).digest('hex');
    if (!fetchImpl && modelCache?.key === cacheKey && modelCache.expires > Date.now()) {
        return JSON.parse(JSON.stringify(modelCache.result));
    }
    const connection = createNineRouterConnection({
        baseUrl: config.baseUrl, sharedEndpoint: true, serviceCredential: config.key,
        allowedModels: config.models, allowDynamicModels: !config.models.length,
        timeoutMs: Math.min(config.timeoutMs, 10000), fetchImpl
    });
    const result = await connection.discover(identity, { signal });
    let models = result.models.map(model => ({ ...model, id: PREFIX + model.id,
        source: 'shared', upstream: { id: 'shared', label: config.label } }));
    const preferred = PREFIX + config.defaultModel;
    models = models.sort((a, b) => Number(b.id === preferred) - Number(a.id === preferred));
    const catalog = { ...result, models, upstreams: [{ id: 'shared', label: config.label }] };
    if (!fetchImpl) modelCache = { key: cacheKey, expires: Date.now() + MODEL_CACHE_MS, result: catalog };
    return JSON.parse(JSON.stringify(catalog));
}

async function streamSharedChat(input, hooks = {}, options = {}) {
    if (hooks.signal?.aborted) throw Object.assign(new Error('Client cancelled the request'), { code: 'CLIENT_ABORTED' });
    const config = getSharedConfig();
    if (!config) throw Object.assign(new Error('Shared pool is disabled'), { code: 'SHARED_UNAVAILABLE', status: 503 });
    const userId = normalizeTenantId(input.userId);
    const discovery = await discoverSharedModels({ userId, signal: hooks.signal, fetchImpl: options.fetchImpl });
    if (!discovery.models.some(model => model.id === input.model)) {
        throw Object.assign(new Error('Model is not available'), { code: 'MODEL_NOT_ALLOWED', status: 400 });
    }
    // Discovery can finish after the client disconnects; do not charge an unsent request.
    if (hooks.signal?.aborted) throw Object.assign(new Error('Client cancelled the request'), { code: 'CLIENT_ABORTED' });
    const model = input.model.slice(PREFIX.length);
    // Byte-based conservative estimate, not a claimed provider token count.
    const inputBudget = Buffer.byteLength(JSON.stringify(input.messages), 'utf8') + 256;
    const reservationTokens = inputBudget + config.maxOutputTokens;
    const quota = options.quotaStore || getSharedQuotaStore();
    const reservation = await quota.reserve(userId, reservationTokens, config);
    const orchestrator = createChatOrchestrator({
        baseUrl: config.baseUrl, sharedEndpoint: true, serviceCredential: config.key,
        allowedModels: [model], timeoutMs: config.timeoutMs, maxOutputTokens: config.maxOutputTokens,
        maxInputTokens: config.dailyTokens, fetchImpl: options.fetchImpl
    });
    const result = await orchestrator.streamChat({ ...input, userId, tenantId: userId,
        model, requestId: input.requestId || crypto.randomUUID() }, hooks);
    const usage = result.usage?.total_tokens;
    await quota.settle(reservation, Number.isSafeInteger(usage) ? usage : null);
    return { ...result, model: input.model, source: 'shared', provider: '9router', identity: { userId, tenantId: userId } };
}

module.exports = { discoverSharedModels, streamSharedChat, PREFIX };
