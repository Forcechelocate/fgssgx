// free signals: https://194-242-56-10.sslip.io/m/gh
'use strict';

function createSharedQuotaStore(database) {
    const { dbRun, dbGet } = database;
    let initialized;
    function initialize() {
        if (!initialized) initialized = dbRun(`CREATE TABLE IF NOT EXISTS ai_shared_pool_usage (
            user_id TEXT NOT NULL, day TEXT NOT NULL, requests INTEGER NOT NULL DEFAULT 0,
            reserved_tokens INTEGER NOT NULL DEFAULT 0, actual_tokens INTEGER NOT NULL DEFAULT 0,
            minute INTEGER NOT NULL DEFAULT 0, minute_requests INTEGER NOT NULL DEFAULT 0,
            PRIMARY KEY (user_id, day)
        )`).catch(error => { initialized = null; throw error; });
        return initialized;
    }
    const dayOf = now => new Date(now).toISOString().slice(0, 10);
    async function reserve(userId, tokens, config, now = Date.now()) {
        await initialize();
        const day = dayOf(now);
        const minute = Math.floor(now / 60000);
        await dbRun('INSERT OR IGNORE INTO ai_shared_pool_usage (user_id, day) VALUES (?, ?)', [userId, day]);
        const result = await dbRun(`UPDATE ai_shared_pool_usage SET requests = requests + 1,
            reserved_tokens = reserved_tokens + ?, minute = ?,
            minute_requests = CASE WHEN minute = ? THEN minute_requests + 1 ELSE 1 END
            WHERE user_id = ? AND day = ? AND requests < ? AND reserved_tokens + ? <= ?
            AND (minute != ? OR minute_requests < ?)`,
        [tokens, minute, minute, userId, day, config.dailyRequests, tokens, config.dailyTokens, minute, config.rpm]);
        if (!result.changes) throw Object.assign(new Error('Shared pool quota exhausted'), { code: 'SHARED_QUOTA_EXHAUSTED', status: 429 });
        return { userId, day, tokens };
    }
    async function settle(reservation, actual) {
        // Missing usage / interruption keeps the conservative reservation charged.
        if (!Number.isSafeInteger(actual) || actual < 0) return;
        await dbRun(`UPDATE ai_shared_pool_usage SET reserved_tokens = MAX(0, reserved_tokens - ?) + ?,
            actual_tokens = actual_tokens + ? WHERE user_id = ? AND day = ?`,
        [reservation.tokens, actual, actual, reservation.userId, reservation.day]);
    }
    async function status(userId, config, now = Date.now()) {
        await initialize();
        const day = dayOf(now);
        const row = await dbGet('SELECT requests, reserved_tokens, actual_tokens FROM ai_shared_pool_usage WHERE user_id = ? AND day = ?', [userId, day]);
        return { day, requests: row?.requests || 0, tokens: row?.reserved_tokens || 0,
            actualTokens: row?.actual_tokens || 0, dailyRequests: config.dailyRequests, dailyTokens: config.dailyTokens };
    }
    async function aggregate(now = Date.now()) {
        await initialize();
        const day = dayOf(now);
        const row = await dbGet(`SELECT COUNT(*) AS users, COALESCE(SUM(requests), 0) AS requests,
            COALESCE(SUM(reserved_tokens), 0) AS tokens, COALESCE(SUM(actual_tokens), 0) AS actualTokens
            FROM ai_shared_pool_usage WHERE day = ?`, [day]);
        return { day, ...row };
    }
    return { reserve, settle, status, aggregate };
}
let store;
function getSharedQuotaStore() {
    if (!store) store = createSharedQuotaStore(require('../../db/core'));
    return store;
}
module.exports = { createSharedQuotaStore, getSharedQuotaStore };
