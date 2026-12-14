// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
/**
 * xBot AI Router public API.
 */
const router = require('./router');
const providers = require('./providers');
const userKeys = require('./userKeys');

module.exports = {
    ...router,
    ...providers,
    ...userKeys
};