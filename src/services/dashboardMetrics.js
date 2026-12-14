'use strict';

// Count only completed HTTP responses. Never store request paths, payloads or identities.
const operations = [
    ['token_lookup', /^\/market\/token\/(search|info)$/],
    ['wallet_balance', /^\/market\/wallets\/[^/]+\/balance$/],
    ['swap_quote', /^\/market\/swap\/quote$/],
    ['swap_submit', /^\/market\/swap\/(execute|batch)$/],
    ['transfer_submit', /^\/market\/transfer\/(execute|batch)$/],
    ['group_alert_send', /^\/user\/groups\/[^/]+\/price-alerts\/[^/]+\/send-now$/],
    ['group_alert_create', /^\/(owner\/alerts|user\/groups\/[^/]+\/price-alerts)$/],
];
const counters = new Map();

function countDashboardOperation(req, res, next) {
    const operation = operations.find(([, pattern]) => pattern.test(req.path))?.[0];
    if (operation && (operation !== 'group_alert_create' || req.method === 'POST')) {
        res.once('finish', () => {
            const outcome = res.statusCode >= 200 && res.statusCode < 300 ? 'ok' : 'error';
            const key = 'operation="' + operation + '",outcome="' + outcome + '"';
            counters.set(key, (counters.get(key) || 0) + 1);
        });
    }
    next();
}

function renderDashboardMetrics() {
    const lines = ['# HELP dashboard_operations_total Selected dashboard HTTP responses by operation and outcome',
        '# TYPE dashboard_operations_total counter'];
    for (const [labels, count] of counters) lines.push('dashboard_operations_total{' + labels + '} ' + count);
    return lines.join('\n');
}
module.exports = { countDashboardOperation, renderDashboardMetrics };
