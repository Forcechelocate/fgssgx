// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
'use strict';

const { resolveToken } = require('../services/tokenLookup');
const { isPriceAlertSchedulerEnabled } = require('../core/executionPolicy');
const market = require('../services/onchainos');
const db = require('../../db/core');

async function createThresholdAlert(userId, chatId, { symbol, target_price, direction = 'above' }) {
    if (!isPriceAlertSchedulerEnabled()) throw new Error('Price alert delivery is disabled.');
    if (typeof symbol !== 'string' || !/^[\p{L}\p{N}._$-]{1,40}$/u.test(symbol.trim())) throw new Error('Invalid token symbol.');
    if (!userId || !chatId || !Number.isFinite(Number(target_price)) || Number(target_price) <= 0 ||
        !['above', 'below'].includes(direction)) throw new Error('Invalid price alert.');
    const token = await resolveToken(market, symbol);
    if (!token) throw new Error('Token not found.');
    const result = await db.dbRun(
        'INSERT INTO user_price_alerts (userId, chatId, symbol, chainIndex, tokenAddress, targetPrice, direction) ' +
        'SELECT ?, ?, ?, ?, ?, ?, ? WHERE (SELECT COUNT(*) FROM user_price_alerts WHERE userId = ? AND active = 1) < 5',
        [String(userId), String(chatId), token.symbol, token.chainIndex, token.address, Number(target_price), direction, String(userId)]);
    if (!result.changes) throw new Error('Max 5 active alerts allowed.');
    return { dir: direction, id: result.lastID, symbol: token.symbol };
}

function createThresholdPoller(bot) {
    let cursor = 0;
    return async function poll() {
        if (!isPriceAlertSchedulerEnabled()) return;
        const rows = await db.dbAll('SELECT * FROM user_price_alerts WHERE active = 1 AND id > ? ORDER BY id LIMIT 20', [cursor]);
        cursor = rows.length === 20 ? rows[rows.length - 1].id : 0;
        for (const row of rows) {
            try {
                const token = row.tokenAddress && row.chainIndex
                    ? { address: row.tokenAddress, chainIndex: row.chainIndex }
                    : await resolveToken(market, row.symbol, row.chainIndex);
                if (!token) continue;
                const [quote] = await market.getTokenPriceInfo([{ chainIndex: token.chainIndex, tokenContractAddress: token.address }]);
                const price = Number(quote?.price);
                if (!Number.isFinite(price) || price <= 0 || !(row.targetPrice > 0)) continue;
                if (row.direction === 'below' ? price > row.targetPrice : price < row.targetPrice) continue;
                const claim = await db.dbRun('UPDATE user_price_alerts SET active = 0, triggeredAt = ? WHERE id = ? AND active = 1', [Date.now(), row.id]);
                if (!claim.changes) continue;
                try {
                    await bot.sendMessage(row.chatId, '🔔 ' + row.symbol + ' $' + price +
                        (row.direction === 'below' ? ' ≤ $' : ' ≥ $') + row.targetPrice);
                } catch {
                    await db.dbRun('UPDATE user_price_alerts SET active = 1, triggeredAt = NULL WHERE id = ?', [row.id]);
                }
            } catch {
                require('../core/logger').child('PriceAlerts').warn('Threshold price check failed');
            }
        }
    };
}
module.exports = { createThresholdAlert, createThresholdPoller };
