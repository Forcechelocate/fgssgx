const { getSharedConfig } = require('../src/services/nineRouterSharedConfig');
const { discoverSharedModels, streamSharedChat } = require('../src/services/nineRouterSharedEndpoint');
const { createNineRouterConnection } = require('../src/services/nineRouterConnection');
const { discoverTenantModels } = require('../src/services/nineRouterTenantChat');

const originalEnv = { ...process.env };
beforeEach(() => {
    process.env.NINEROUTER_SHARED_ENABLED = 'true';
    process.env.NINEROUTER_SHARED_URL = 'https://xlayerbot.fun/v1';
    process.env.NINEROUTER_SHARED_API_KEY = 'test-shared-secret';
});
afterEach(() => { process.env = { ...originalEnv }; jest.restoreAllMocks(); });
const catalog = () => new Response(JSON.stringify({ data: [{ id: 'safe/model' }] }));

test('disabled pool needs no credentials; enabled pool rejects unsafe configuration without leaking key', () => {
    expect(getSharedConfig({})).toBeNull();
    for (const url of ['http://xlayerbot.fun/v1', 'https://user:secret@xlayerbot.fun/v1', 'https://xlayerbot.fun/v1?key=secret']) {
        expect(() => getSharedConfig({ ...process.env, NINEROUTER_SHARED_URL: url })).toThrow('configuration is invalid');
    }
    expect(() => getSharedConfig({ ...process.env, NINEROUTER_SHARED_API_KEY: '' })).toThrow();
    expect(() => getSharedConfig({ ...process.env, NINEROUTER_SHARED_RPM: '-1' })).toThrow();
});

test('public discovery is namespaced, Bearer-only and refuses redirects', async () => {
    const fetchImpl = jest.fn(async () => catalog());
    const result = await discoverSharedModels({ userId: '10001', fetchImpl });
    expect(result.models[0]).toMatchObject({ id: 'shared::safe/model', source: 'shared' });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe('https://xlayerbot.fun/v1/models');
    expect(init.redirect).toBe('error');
    expect(init.headers).toEqual({ Accept: 'application/json', Authorization: 'Bearer test-shared-secret' });
    expect(JSON.stringify(result)).not.toContain('test-shared-secret');
});

test('public opt-in cannot authorize another endpoint and private restrictions are unchanged', () => {
    expect(() => createNineRouterConnection({ baseUrl: 'https://xlayerbot.fun/v1', serviceCredential: 'x', allowDynamicModels: true })).toThrow();
    expect(() => createNineRouterConnection({ baseUrl: 'https://evil.example/v1', sharedEndpoint: true, serviceCredential: 'x', allowDynamicModels: true })).toThrow();
});

test('pool remains available without private tenant configuration', async () => {
    jest.spyOn(global, 'fetch').mockImplementation(async () => catalog());
    const connection = { discover: jest.fn(async () => { throw new Error('private unavailable'); }) };
    const result = await discoverTenantModels({ userId: '10001', connection });
    expect(result.modelIds).toEqual(['shared::safe/model']);
});

test.each([true, false])('stream strips namespace, uses shared quota and accounts for usage=%s', async hasUsage => {
    const fetchImpl = jest.fn(async url => {
        if (url.endsWith('/models')) return catalog();
        const chunks = [{ choices: [{ delta: { content: 'hello' } }] }];
        if (hasUsage) chunks.push({ usage: { total_tokens: 7, prompt_tokens: 5, completion_tokens: 2 }, choices: [] });
        return new Response(chunks.map(chunk => `data: ${JSON.stringify(chunk)}\n\n`).join('') + 'data: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } });
    });
    const reservation = { userId: '10001', day: '2026-01-01', tokens: 2304 };
    const quotaStore = { reserve: jest.fn(async () => reservation), settle: jest.fn(async () => {}) };
    const result = await streamSharedChat({ userId: '10001', model: 'shared::safe/model', messages: [{ role: 'user', content: 'hi' }] }, {}, { fetchImpl, quotaStore });
    expect(result.text).toBe('hello');
    expect(result.source).toBe('shared');
    expect(quotaStore.reserve).toHaveBeenCalledWith('10001', expect.any(Number), expect.objectContaining({ rpm: 6 }));
    expect(quotaStore.settle).toHaveBeenCalledWith(reservation, hasUsage ? 7 : null);
    const init = fetchImpl.mock.calls[1][1];
    expect(JSON.parse(init.body)).toMatchObject({ model: 'safe/model', max_tokens: 2048, stream_options: { include_usage: true } });
    expect(init.headers.Authorization).toBe('Bearer test-shared-secret');
    expect(JSON.stringify(init.headers)).not.toMatch(/x-tenant|x-router/i);
    expect(init.redirect).toBe('error');
});

 test.each(['before', 'discovery'])('cancellation %s reservation does not charge quota', async phase => {
    const controller = new AbortController();
    if (phase === 'before') controller.abort();
    const fetchImpl = jest.fn(async () => { controller.abort(); return catalog(); });
    const quotaStore = { reserve: jest.fn(), settle: jest.fn() };
    await expect(streamSharedChat({ userId: '10001', model: 'shared::safe/model', messages: [] },
        { signal: controller.signal }, { fetchImpl, quotaStore })).rejects.toBeDefined();
    expect(quotaStore.reserve).not.toHaveBeenCalled();
    expect(quotaStore.settle).not.toHaveBeenCalled();
    if (phase === 'before') expect(fetchImpl).not.toHaveBeenCalled();
});

test('interrupted shared response keeps conservative reservation charged', async () => {
    const fetchImpl = jest.fn(async url => {
        if (url.endsWith('/models')) return catalog();
        throw Object.assign(new Error('connection interrupted'), { name: 'AbortError' });
    });
    const quotaStore = { reserve: jest.fn(async () => ({ userId: '10001', tokens: 2304 })), settle: jest.fn() };
    await expect(streamSharedChat({ userId: '10001', model: 'shared::safe/model', messages: [{ role: 'user', content: 'hi' }] },
        {}, { fetchImpl, quotaStore })).rejects.toBeDefined();
    expect(quotaStore.reserve).toHaveBeenCalledTimes(1);
    expect(quotaStore.settle).not.toHaveBeenCalled();
});
