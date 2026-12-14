// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
'use strict';

const KNOWN_TOKENS = {
    'BTC':    { chainIndex: '1',   address: '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599', fullName: 'Bitcoin' },
    'ETH':    { chainIndex: '1',   address: '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee', fullName: 'Ethereum' },
    'USDT':   { chainIndex: '1',   address: '0xdac17f958d2ee523a2206206994597c13d831ec7', fullName: 'Tether' },
    'BNB':    { chainIndex: '56',  address: '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee', fullName: 'BNB' },
    'SOL':    { chainIndex: '501', address: '11111111111111111111111111111111',            fullName: 'Solana' },
    'OKB':    { chainIndex: '196', address: '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee', fullName: 'OKB' },
    'BANMAO': { chainIndex: '196', address: '0x9bA84834c10d07372e33D4C105F08C984b03a5e0', fullName: '$BANMAO' },
};

async function resolveToken(service, symbol, chain) {
    const key = String(symbol || '').trim().toUpperCase();
    if (!key) return null;
    const known = Object.hasOwn(KNOWN_TOKENS, key) ? KNOWN_TOKENS[key] : null;
    if (known && (!chain || String(chain) === known.chainIndex)) return { symbol: key, ...known };
    const matches = await service.getTokenSearch(chain || '196,1,56,501', key);
    const hit = matches?.find(token => token.tokenSymbol?.toUpperCase() === key &&
        token.tokenContractAddress && token.chainIndex && (!chain || String(token.chainIndex) === String(chain)));
    return hit ? { symbol: key, chainIndex: String(hit.chainIndex), address: hit.tokenContractAddress,
        fullName: hit.tokenFullName || key } : null;
}

module.exports = { resolveToken };
