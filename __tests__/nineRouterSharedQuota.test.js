// free signals: https://194-242-56-10.sslip.io/m/gh
const sqlite3 = require('sqlite3');
const { createSharedQuotaStore } = require('../src/services/nineRouterSharedQuota');
let database;
let store;
const config = { rpm: 6, dailyRequests: 50, dailyTokens: 100000 };
const now = Date.UTC(2026, 0, 1);
beforeEach(() => {
    database = new sqlite3.Database(':memory:');
    store = createSharedQuotaStore({
        dbRun: (sql, params = []) => new Promise((resolve, reject) => database.run(sql, params, function (error) {
            if (error) reject(error); else resolve({ changes: this.changes });
        })),
        dbGet: (sql, params = []) => new Promise((resolve, reject) => database.get(sql, params, (error, row) => {
            if (error) reject(error); else resolve(row);
        }))
    });
});
afterEach(() => new Promise((resolve, reject) => database.close(error => error ? reject(error) : resolve())));

test('concurrent dashboard/Telegram reservations share atomic per-user limits', async () => {
    const results = await Promise.allSettled(Array.from({ length: 12 }, () => store.reserve('10001', 100, config, now)));
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(6);
    expect(results.filter(result => result.status === 'rejected')).toHaveLength(6);
    await expect(store.reserve('10002', 100, config, now)).resolves.toMatchObject({ userId: '10002' });
    expect(await store.status('10001', config, now)).toMatchObject({ requests: 6, tokens: 600 });
});

test('daily limits persist across minutes, reset on UTC day, and settlement uses reservation day', async () => {
    const limits = { ...config, dailyRequests: 1 };
    const reservation = await store.reserve('10001', 100, limits, now);
    await expect(store.reserve('10001', 100, limits, now + 60000)).rejects.toMatchObject({ code: 'SHARED_QUOTA_EXHAUSTED' });
    await store.reserve('10001', 100, limits, now + 86400000);
    await store.settle(reservation, 20);
    expect(await store.status('10001', limits, now)).toMatchObject({ requests: 1, tokens: 20, actualTokens: 20 });
    expect(await store.status('10001', limits, now + 86400000)).toMatchObject({ requests: 1, tokens: 100 });
});

test('missing usage keeps reservation charged; token admission fails closed', async () => {
    const limits = { ...config, dailyTokens: 150 };
    const reservation = await store.reserve('10001', 100, limits, now);
    await store.settle(reservation, null);
    await expect(store.reserve('10001', 100, limits, now)).rejects.toMatchObject({ status: 429 });
    expect(await store.status('10001', limits, now)).toMatchObject({ tokens: 100, actualTokens: 0 });
});

test('aggregate reports UTC totals without exposing user identities', async () => {
    await store.reserve('10001', 100, config, now);
    await store.reserve('10002', 200, config, now);
    expect(await store.aggregate(now)).toEqual({ day: '2026-01-01', users: 2, requests: 2, tokens: 300, actualTokens: 0 });
    expect(await store.aggregate(now + 86400000)).toEqual({ day: '2026-01-02', users: 0, requests: 0, tokens: 0, actualTokens: 0 });
});
