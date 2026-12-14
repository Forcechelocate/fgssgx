// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
'use strict';

process.env.XBOT_DB_PATH = ':memory:';
process.env.PRICE_ALERT_SCHEDULER_ENABLED = 'true';

const http = require('http');
const express = require('express');
const db = require('../db');
const service = require('../src/services/onchainos');
const policy = require('../src/core/executionPolicy');
const { executeWebToolCall } = require('../src/server/webToolExecutor');
const { createThresholdPoller } = require('../src/features/thresholdAlerts');
const register = require('../src/server/priceAlertRoutes');
const send = jest.fn();
let server;
let price;
const call = (name, args = {}) => executeWebToolCall({ name, args }, { userId: '11' });

beforeAll(async () => {
    await require('../db/schema').init();
    await db.dbRun("INSERT INTO group_profiles(chatId, title) VALUES ('-42','A'),('-43','B')");
    const router = express.Router();
    router.use(express.json());
    router.use((req, res, next) => {
        req.dashboardUser = { userId: req.get('test-user') || '11' };
        next();
    });
    register({ router, db, sendGroupAlert: send, log: { info: jest.fn() }, logGroupActivity: jest.fn(),
        ownerGuard: (req, res, next) => req.dashboardUser.userId === '11' ? next() : res.sendStatus(403),
        userGroupGuard: (req, res, next) => { req.groupChatId = req.params.chatId; next(); } });
    const app = express();
    app.use(router);
    server = http.createServer(app);
    await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
});
beforeEach(() => {
    policy.setPriceAlertSchedulerRunning(true);
    price = jest.spyOn(service, 'getTokenPriceInfo').mockResolvedValue([{ price: '12' }]);
});
afterEach(() => jest.restoreAllMocks());
afterAll(async () => {
    if (server) await new Promise(resolve => server.close(resolve));
    await new Promise(resolve => db.db.close(resolve));
});

async function request(path, method = 'GET', data, user = '11') {
    const response = await fetch('http://127.0.0.1:' + server.address().port + path, {
        method, headers: { 'content-type': 'application/json', 'test-user': user, connection: 'close' },
        body: JSON.stringify(data)
    });
    return { status: response.status, ...await response.json().catch(() => ({})) };
}

test('web market tools resolve actual exports and handle missing quotes', async () => {
    jest.spyOn(service, 'getMarketCandles').mockResolvedValue([]);
    jest.spyOn(service, 'getMarketTrades').mockResolvedValue([]);
    jest.spyOn(service, 'getWalletBalances').mockResolvedValue([{ tokenAssets: [
        { tokenSymbol: 'OKB', holdingAmount: '2', tokenPrice: '3' }
    ] }]);
    jest.spyOn(service, 'getTokenBasicInfo').mockResolvedValue([{ tokenSymbol: 'OKB' }]);
    jest.spyOn(service, 'getTransactionDetail').mockResolvedValueOnce([{ txHash: 'abc' }]).mockResolvedValue([]);
    expect(await call('analyze_token', { symbol: 'OKB' })).toMatchObject({ success: true });
    expect(await call('compare_tokens', { symbols: ['ETH', 'OKB'] })).toMatchObject({ success: true });
    expect(await call('check_wallet_balance_direct', { address: 'abc' })).toMatchObject({ wallet: { totalValueUSD: '$6.00' } });
    expect(await call('lookup_contract', { address: 'contract' })).toMatchObject({ contract: { tokenSymbol: 'OKB' } });
    expect(service.getTokenBasicInfo).toHaveBeenCalledWith([{ chainIndex: '196', tokenContractAddress: 'contract' }]);
    expect(await call('lookup_transaction', { txhash: 'abc' })).toMatchObject({ transaction: { txHash: 'abc' } });
    expect(await call('lookup_transaction', { txhash: 'bad' })).toMatchObject({ success: false });
    expect(await call('add_favorite_token', { symbol: 'OKB' })).toMatchObject({ success: true });
    expect(await call('check_favorite_prices')).toMatchObject({ favorites: [{ price: '$12.00' }] });
    price.mockResolvedValue([]);
    expect(await call('analyze_token', { symbol: 'OKB' })).toMatchObject({ success: false });
});

test('personal threshold checks price, respects scope, retries a failed send and fires once', async () => {
    const bot = { sendMessage: jest.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({}) };
    const poll = createThresholdPoller(bot);
    expect(await call('set_price_alert', { symbol: 'OKB', target_price: 14 })).toMatchObject({ success: true });
    const { alerts } = await request('/user/alerts');
    expect(alerts).toHaveLength(1);
    expect((await request('/user/alerts/' + alerts[0].id, 'DELETE', undefined, '12')).status).toBe(404);
    await poll();
    expect(bot.sendMessage).not.toHaveBeenCalled();
    price.mockResolvedValue([{ price: '15' }]);
    await poll();
    await Promise.all([poll(), poll()]);
    await poll();
    expect(bot.sendMessage).toHaveBeenCalledTimes(2);
    expect(bot.sendMessage).toHaveBeenCalledWith('11', expect.stringContaining('OKB'));
    expect((await request('/user/alerts')).alerts).toHaveLength(0);
});

test('owner CRUD works across groups and delivery requires Telegram success', async () => {
    const path = '/owner/alerts';
    const payload = { useMainChat: true, tokenLabel: 'TEST', tokenAddress: '0xabc' };
    expect((await request(path, 'GET', undefined, '12')).status).toBe(403);
    expect((await request(path, 'POST', payload)).status).toBe(400);
    const a = await request(path, 'POST', { ...payload, chatId: '-42' });
    const b = await request(path, 'POST', { ...payload, chatId: '-43' });
    expect((await request(path)).alerts).toHaveLength(2);
    expect((await request(path + '/' + b.id, 'PUT', { enabled: false })).token.enabled).toBe(0);
    const route = '/user/groups/-42/price-alerts/' + a.id + '/send-now';
    policy.setPriceAlertSchedulerRunning(false);
    expect((await request(route, 'POST')).status).toBe(503);
    expect(send).not.toHaveBeenCalled();
    policy.setPriceAlertSchedulerRunning(true);
    send.mockResolvedValueOnce({ succeeded: 0 }).mockResolvedValueOnce({ succeeded: 1, failed: 0 });
    expect((await request(route, 'POST')).status).toBe(502);
    expect(await request(route, 'POST')).toMatchObject({ sent: 1, success: true });
    expect((await request(path + '/' + a.id, 'DELETE')).status).toBe(200);
    expect((await request(path + '/' + a.id, 'DELETE')).status).toBe(404);
    expect((await request(path)).alerts).toMatchObject([{ chatId: '-43' }]);
});

test.each(['gas_refresh', 'portfolio_refresh:'])('refresh %s reuses Telegram access checks and thread', async key => {
    const handlers = {};
    const on = (k, fn) => { handlers[k] = fn; };
    const bot = { answerCallbackQuery: jest.fn().mockResolvedValue({}), editMessageText: jest.fn() };
    const deps = { cbRouter: { on, onPrefix: on }, bot, db, getLang: () => 'en', t: (_, k) => k,
        shortenAddress: x => x, sendReply: jest.fn().mockResolvedValue({ message_id: 2 }),
        enforceBanForMessage: jest.fn().mockResolvedValueOnce(true).mockResolvedValue(false),
        enforceOwnerCommandLimit: jest.fn().mockResolvedValue(false) };
    jest.spyOn(service, 'getGasPrice').mockResolvedValue([{ gasPrice: '1' }]);
    jest.spyOn(service, 'getWalletTotalValue').mockResolvedValue([{ totalValue: '3' }]);
    jest.spyOn(service, 'getWalletBalances').mockResolvedValue([{ tokenAssets: [] }]);
    require('../src/bot/handlers/marketRefresh')(deps);
    const run = () => handlers[key]({ message: { chat: { id: 11 }, message_thread_id: 8 }, from: { id: 11 } },
        '0x' + 'b'.repeat(40), { queryId: 'abc' });
    await run();
    expect(deps.sendReply).not.toHaveBeenCalled();
    await run();
    expect(deps.sendReply).toHaveBeenCalledWith(expect.objectContaining({ message_thread_id: 8 }), expect.any(String), expect.any(Object));
    expect(bot.editMessageText).toHaveBeenCalled();
});

test('personal alerts are private, validated and unavailable during a scheduler outage', async () => {
    const payload = { symbol: 'OKB', targetPrice: 3, direction: 'below', chatId: '11' };
    const route = '/user/alerts';
    policy.setPriceAlertSchedulerRunning(false);
    expect((await request(route, 'POST', payload)).status).toBe(503);
    policy.setPriceAlertSchedulerRunning(true);
    expect((await request(route, 'POST', { ...payload, targetPrice: -3 })).status).toBe(400);
    const created = await request(route, 'POST', payload, '12');
    expect(created.status).toBe(201);
    const stored = await db.dbGet('SELECT chatId FROM user_price_alerts WHERE id = ?', [created.alert.id]);
    expect(stored.chatId).toBe('12');
    expect((await request(route)).alerts).toHaveLength(0);
    expect((await request(route + '/' + created.alert.id, 'DELETE', undefined, '12')).status).toBe(200);
});

test('dashboard counters record only allowlisted operations and HTTP outcomes', () => {
    const { EventEmitter } = require('events');
    const { countDashboardOperation, renderDashboardMetrics } = require('../src/services/dashboardMetrics');
    const res = Object.assign(new EventEmitter(), { statusCode: 502 });
    countDashboardOperation({ method: 'POST', path: '/user/groups/-1234/price-alerts/77/send-now' }, res, jest.fn());
    res.emit('finish');
    res.emit('finish');
    expect(renderDashboardMetrics()).toContain('operation="group_alert_send",outcome="error"} 1');
    expect(renderDashboardMetrics()).not.toMatch(/1234|77|send-now/);
});

test('attachment deletes respect the target group', async () => {
    const token = await db.upsertPriceAlertToken('-42', { tokenAddress: 'example' });
    const title = await db.addPriceAlertTitle(token.id, '-42', 'Example');
    expect(await db.deletePriceAlertTitle(title.id, '-43')).toBe(false);
    expect(await db.deletePriceAlertTitle(title.id, '-42')).toBe(true);
});

test('old dashboard placeholder rows cannot starve legitimate reports', async () => {
    const placeholder = await db.upsertPriceAlertToken('__dashboard__', { tokenAddress: 'invalid', nextRunAt: 1 });
    const token = await db.upsertPriceAlertToken('-42', { tokenAddress: 'valid', nextRunAt: 2 });
    const due = await db.listDuePriceAlertTokens(1, 3);
    expect(due.map(row => row.id)).toEqual([token.id]);
    expect(await db.findPriceAlertById(placeholder.id)).toBeTruthy();
});
