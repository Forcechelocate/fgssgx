// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const express = require('express');

process.env.PUBLIC_BASE_URL = 'https://xbot.xlayer.my';
process.env.ROUTER_URL = 'http://9router:20128';
process.env.ROUTER_SECRET = 'test-router-secret-material-that-is-exactly-long-enough-for-hmac-and-vault';
process.env.DASHBOARD_JWT_SECRET = 'test-dashboard-jwt-secret-that-is-stable-for-this-suite';

const forwarded = [];
jest.mock('../src/services/nineRouterTenantClient', () => {
    const actual = jest.requireActual('../src/services/nineRouterTenantClient');
    return {
        ...actual,
        requestForTenant: jest.fn(async input => {
            forwarded.push(input);
            if (input.data?.input === 'typed-upstream-error') {
                const error = new Error('raw secret must not escape');
                error.response = { status: 410, data: { code: 'UPSTREAM_SERVICE_ENDED', detail: 'raw secret must not escape' } };
                throw error;
            }
            return { status: 200, data: { success: true, connection: { id: 'connection-redacted', provider: input.path.split('/')[3] } }, headers: {} };
        })
    };
});

const { createJWT } = require('../src/server/dashboardAuth');
const { createDashboardRoutes } = require('../src/server/dashboardRoutes');
const { resetTenantActionSecurityStateForTests } = require('../src/server/nineRouterTenantRoutes');

function request(server, { method = 'GET', path, token, origin = 'https://xbot.xlayer.my', csrf, body, rawBody, contentLength }) {
    const address = server.address();
    const payload = rawBody !== undefined ? rawBody : body === undefined ? null : JSON.stringify(body);
    return new Promise((resolve, reject) => {
        const req = http.request({
            hostname: '127.0.0.1', port: address.port, method, path,
            headers: {
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
                ...(origin ? { Origin: origin } : {}),
                ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
                ...(payload !== null ? { 'Content-Type': 'application/json', 'Content-Length': contentLength ?? Buffer.byteLength(payload) } : {})
            }
        }, res => {
            let raw = '';
            res.setEncoding('utf8');
            res.on('data', chunk => { raw += chunk; });
            res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, raw, body: raw ? JSON.parse(raw) : null }));
        });
        req.on('error', reject);
        if (payload !== null) req.write(payload);
        req.end();
    });
}

async function csrf(server, token) {
    const response = await request(server, { path: '/api/dashboard/ai/9router/csrf', token, origin: null });
    expect(response.status).toBe(200);
    return response.body.csrfToken;
}

const secretPath = '/api/dashboard/ai/9router/oauth/cline/manual-secret';
const validSecret = { input: 'body-only-secret-value-12345678901234567890' };

describe('tenant provider action HTTP security', () => {
    let server;
    const tokenA = createJWT({ userId: '10001', role: 'user' });
    const tokenB = createJWT({ userId: '20002', role: 'user' });

    beforeAll(done => {
        process.env.NODE_ENV = 'test';
        const app = express();
        app.use(express.json({ limit: '300kb' }));
        app.use('/api/dashboard', createDashboardRoutes());
        server = app.listen(0, '127.0.0.1', done);
    });

    beforeEach(() => {
        forwarded.length = 0;
        resetTenantActionSecurityStateForTests();
        jest.restoreAllMocks();
    });

    afterAll(done => {
        server.closeAllConnections?.();
        server.close(done);
    });

    test.each([
        ['manual-secret', secretPath, validSecret],
        ['free-enable', '/api/dashboard/ai/9router/oauth/opencode/free-enable', {}],
        ['service-probe', '/api/dashboard/ai/9router/oauth/mimo-free/service-probe', {}]
    ])('requires dashboard authentication and same-origin for %s', async (_action, actionPath, body) => {
        expect((await request(server, { method: 'POST', path: actionPath, body })).status).toBe(401);
        const token = await csrf(server, tokenA);
        expect((await request(server, { method: 'POST', path: actionPath, token: tokenA, origin: 'https://evil.invalid', csrf: token, body })).status).toBe(403);
        expect(forwarded).toHaveLength(0);
    });

    test.each([
        ['manual-secret', secretPath, validSecret],
        ['free-enable', '/api/dashboard/ai/9router/oauth/opencode/free-enable', {}],
        ['service-probe', '/api/dashboard/ai/9router/oauth/mimo-free/service-probe', {}]
    ])('requires one-time tenant/session-bound CSRF for %s and rejects absent, wrong, replayed, expired, and cross-session tokens', async (_action, actionPath, body) => {
        expect((await request(server, { method: 'POST', path: actionPath, token: tokenA, body })).body.code).toBe('CSRF_INVALID');
        expect((await request(server, { method: 'POST', path: actionPath, token: tokenA, csrf: 'x'.repeat(43), body })).body.code).toBe('CSRF_INVALID');

        const once = await csrf(server, tokenA);
        expect((await request(server, { method: 'POST', path: actionPath, token: tokenA, csrf: once, body })).status).toBe(200);
        expect((await request(server, { method: 'POST', path: actionPath, token: tokenA, csrf: once, body })).body.code).toBe('CSRF_INVALID');

        const crossSession = await csrf(server, tokenA);
        expect((await request(server, { method: 'POST', path: actionPath, token: tokenB, csrf: crossSession, body })).body.code).toBe('CSRF_INVALID');

        const expired = await csrf(server, tokenA);
        const now = Date.now();
        jest.spyOn(Date, 'now').mockReturnValue(now + 5 * 60 * 1000 + 1);
        expect((await request(server, { method: 'POST', path: actionPath, token: tokenA, csrf: expired, body })).body.code).toBe('CSRF_INVALID');
    });

    test.each([
        ['manual-secret', secretPath, validSecret],
        ['free-enable', '/api/dashboard/ai/9router/oauth/opencode/free-enable', {}],
        ['service-probe', '/api/dashboard/ai/9router/oauth/mimo-free/service-probe', {}]
    ])('rate-limits %s independently per tenant and provider', async (_action, path, body) => {
        for (let index = 0; index < 5; index += 1) {
            expect((await request(server, { method: 'POST', path, token: tokenA, csrf: await csrf(server, tokenA), body })).status).toBe(200);
        }
        const limited = await request(server, { method: 'POST', path, token: tokenA, csrf: await csrf(server, tokenA), body });
        expect(limited).toMatchObject({ status: 429, body: { code: 'PROVIDER_ACTION_RATE_LIMITED' } });
        expect(limited.headers['retry-after']).toBe('60');
        expect((await request(server, { method: 'POST', path, token: tokenB, csrf: await csrf(server, tokenB), body })).status).toBe(200);
    });

    test('rejects oversized, control-character, and invalid-schema imports before forwarding', async () => {
        const oversized = await request(server, {
            method: 'POST', path: secretPath, token: tokenA, csrf: await csrf(server, tokenA),
            body: { input: 'x'.repeat(21 * 1024) }
        });
        expect(oversized.status).toBe(413);

        for (const body of [{ input: 'valid-looking-secret-1234567890\u0000' }, { input: 'value', extra: true }, {}, { input: 123 }]) {
            const response = await request(server, { method: 'POST', path: secretPath, token: tokenA, csrf: await csrf(server, tokenA), body });
            expect(response).toMatchObject({ status: 400, body: { code: 'PROVIDER_ACTION_INVALID' } });
        }
        expect(forwarded).toHaveLength(0);
    });

    test('keeps secret body-only and redacts typed upstream errors and logs', async () => {
        const secret = 'typed-upstream-error';
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
        const response = await request(server, { method: 'POST', path: secretPath, token: tokenA, csrf: await csrf(server, tokenA), body: { input: secret } });
        expect(response).toMatchObject({ status: 410, body: { code: 'UPSTREAM_SERVICE_ENDED' } });
        expect(response.raw).not.toContain(secret);
        expect(forwarded[0].path).not.toContain(secret);
        expect(forwarded[0].query).toEqual({});
        expect(forwarded[0].data).toEqual({ input: secret });
        expect(JSON.stringify(warn.mock.calls)).not.toContain(secret);
    });

    test('management methods and administrative settings fail closed', async () => {
        const base = '/api/dashboard/ai/9router';
        expect((await request(server, { method: 'DELETE', path: `${base}/providers/catalog`, token: tokenA })).status).toBe(404);
        expect((await request(server, { method: 'PATCH', path: `${base}/settings`, token: tokenA, body: { outboundProxyUrl: 'http://127.0.0.1' } })).status).toBe(400);
        expect(forwarded).toHaveLength(0);
        const settings = await request(server, { path: `${base}/settings`, token: tokenA });
        expect(settings.body).toEqual({});
        expect(settings.headers['cache-control']).toBe('no-store');
    });

    test('pool status is nonfatal, authenticated and does not expose configuration', async () => {
        const prior = process.env.NINEROUTER_SHARED_ENABLED;
        process.env.NINEROUTER_SHARED_ENABLED = 'false';
        try {
            expect((await request(server, { path: '/api/dashboard/ai/pool-status' })).status).toBe(401);
            const response = await request(server, { path: '/api/dashboard/ai/pool-status', token: tokenA });
            expect(response.status).toBe(200);
            expect(response.body).toEqual({ state: 'disabled' });
            expect(response.headers['cache-control']).toBe('no-store');
        } finally {
            if (prior === undefined) delete process.env.NINEROUTER_SHARED_ENABLED;
            else process.env.NINEROUTER_SHARED_ENABLED = prior;
        }
    });

    test.each(['user', 'owner'])('pool status scopes quota and aggregate for %s', async role => {
        const config = { label: 'Pool', key: 'never-return-this', rpm: 6, maxOutputTokens: 2048 };
        const quota = {
            status: jest.fn(async () => ({ requests: 2, tokens: 12 })),
            aggregate: jest.fn(async () => ({ users: 2, requests: 4, tokens: 24 }))
        };
        jest.spyOn(require('../src/services/nineRouterSharedConfig'), 'getSharedConfig').mockReturnValue(config);
        jest.spyOn(require('../src/services/nineRouterSharedQuota'), 'getSharedQuotaStore').mockReturnValue(quota);
        const token = createJWT({ userId: '10001', role });
        const response = await request(server, { path: '/api/dashboard/ai/pool-status?userId=20002&role=owner', token });
        expect(response.status).toBe(200);
        expect(response.body.state).toBe('configured');
        expect(quota.status).toHaveBeenCalledWith('10001', config);
        expect(response.raw).not.toContain(config.key);
        expect(response.headers['cache-control']).toBe('no-store');
        if (role === 'owner') {
            expect(quota.aggregate).toHaveBeenCalledTimes(1);
            expect(response.body.aggregate).toEqual({ users: 2, requests: 4, tokens: 24 });
        } else {
            expect(quota.aggregate).not.toHaveBeenCalled();
            expect(response.body).not.toHaveProperty('aggregate');
        }
    });

    test('pool status hides quota-store failures without failing chat status', async () => {
        jest.spyOn(require('../src/services/nineRouterSharedConfig'), 'getSharedConfig').mockReturnValue({ label: 'Pool' });
        jest.spyOn(require('../src/services/nineRouterSharedQuota'), 'getSharedQuotaStore').mockReturnValue({
            status: jest.fn(async () => { throw new Error('secret database details'); })
        });
        const response = await request(server, { path: '/api/dashboard/ai/pool-status', token: tokenA });
        expect(response.status).toBe(200);
        expect(response.body).toEqual({ state: 'unavailable' });
        expect(response.headers['cache-control']).toBe('no-store');
    });

    test.each([
        { comboStrategy: 'random' },
        { comboStickyRoundRobinLimit: 0 },
        { comboStickyRoundRobinLimit: 1.5 },
        { comboStickyRoundRobinLimit: 1001 },
        { comboStrategies: [] },
        { comboStrategies: { constructor: { fallbackStrategy: 'fallback' } } },
        { comboStrategies: { safe: { fallbackStrategy: 'fallback', proxy: 'http://localhost' } } }
    ])('rejects invalid combo settings %j before forwarding', async body => {
        const response = await request(server, { method: 'PATCH', path: '/api/dashboard/ai/9router/settings', token: tokenA, body });
        expect(response.status).toBe(400);
        expect(response.body.code).toBe('SETTING_INVALID');
        expect(forwarded).toHaveLength(0);
    });

    test('accepts supported combo settings and filters administrative response fields', async () => {
        const body = { comboStrategy: 'round-robin', comboStickyRoundRobinLimit: 3,
            comboStrategies: { safe: { fallbackStrategy: 'fallback' } } };
        const client = require('../src/services/nineRouterTenantClient');
        client.requestForTenant.mockResolvedValueOnce({ status: 200, headers: {}, data: { ...body, apiKey: 'secret', outboundProxyUrl: 'http://localhost' } });
        const response = await request(server, { method: 'PATCH', path: '/api/dashboard/ai/9router/settings', token: tokenA, body });
        expect(response.status).toBe(200);
        expect(response.body).toEqual(body);
    });

    test('dashboard source and production bundle do not persist imported provider secrets in browser storage', () => {
        const sourcePath = path.join(__dirname, '..', 'dashboard', 'xBot', 'src', 'components', 'chat', 'NineRouterSettings.jsx');
        const source = fs.readFileSync(sourcePath, 'utf8');
        expect(source).not.toMatch(/(?:localStorage|sessionStorage)\s*\.\s*setItem\s*\([^\n]*(?:secretInput|cursorMachineId|manualInput)/);

        const dist = path.join(__dirname, '..', 'dashboard', 'dist');
        if (fs.existsSync(dist)) {
            const files = [];
            const visit = dir => fs.readdirSync(dir, { withFileTypes: true }).forEach(entry => {
                const full = path.join(dir, entry.name);
                if (entry.isDirectory()) visit(full);
                else if (/\.(?:js|html|css)$/.test(entry.name)) files.push(full);
            });
            visit(dist);
            const bundle = files.map(file => fs.readFileSync(file, 'utf8')).join('\n');
            expect(bundle).not.toContain('body-only-secret-value-12345678901234567890');
            expect(bundle).not.toContain('typed-upstream-error');
        }
    });
});
