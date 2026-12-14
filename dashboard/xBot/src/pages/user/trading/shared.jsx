// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
import { ArrowUpRight, ArrowDownRight } from 'lucide-react';

export const CHAINS = {
    '196': { name: 'X Layer', icon: '⬡', explorer: 'xlayer' },
    '1':   { name: 'Ethereum', icon: 'Ξ', explorer: 'eth' },
    '56':  { name: 'BSC', icon: '⬡', explorer: 'bsc' },
    '137': { name: 'Polygon', icon: '⬡', explorer: 'polygon' },
    '42161': { name: 'Arbitrum', icon: '⬡', explorer: 'arbitrum' },
    '8453': { name: 'Base', icon: '⬡', explorer: 'base' },
};

export const EXPLORERS = {
    '196': 'https://www.okx.com/web3/explorer/xlayer',
    '1': 'https://etherscan.io',
    '56': 'https://bscscan.com',
    '137': 'https://polygonscan.com',
    '42161': 'https://arbiscan.io',
    '8453': 'https://basescan.org',
};

export const getExplorerTxUrl = (chainIndex, txHash) => `${EXPLORERS[chainIndex] || EXPLORERS['196']}/tx/${txHash}`;

export const requestActionPin = (t, hasPinCode) => {
    if (!hasPinCode) return '';
    const pin = window.prompt(t('dashboard.walletPage.currentPin', 'Current PIN'));
    return pin ? pin.trim() : null;
};

export const KNOWN_TOKENS = {
    '196': {
        'OKB':     { addr: '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee', icon: '◆', decimals: 18 },
        'USDT':    { addr: '0x1e4a5963abfd975d8c9021ce480b42188849d41d', icon: '₮', decimals: 18 },
        'WETH':    { addr: '0x5a77f1443d16ee5761d310e38b7a0bba64702958', icon: 'Ξ', decimals: 18 },
        'BANMAO':  { addr: '0x16d91d1615fc55b76d5f92365bd60c069b46ef78', icon: '🐱', decimals: 18 },
        'NIUMA':   { addr: '0x87669801a1fad6dad9db70d27ac752f452989667', icon: '🐂', decimals: 18 },
        'XWIZARD': { addr: '0xdcc83b32b6b4e95a61951bfcc9d71967515c0fca', icon: '🧙', decimals: 18 },
    },
    '1': {
        'ETH':  { addr: '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee', icon: 'Ξ', decimals: 18 },
        'USDT': { addr: '0xdac17f958d2ee523a2206206994597c13d831ec7', icon: '₮', decimals: 6 },
        'USDC': { addr: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', icon: '◉', decimals: 6 },
    },
    '56': {
        'BNB':  { addr: '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee', icon: '⬡', decimals: 18 },
        'USDT': { addr: '0x55d398326f99059ff775485246999027b3197955', icon: '₮', decimals: 18 },
    },
};

export function formatPrice(p) {
    const n = Number(p || 0);
    if (n === 0) return '$0.00';
    return n < 0.01 ? `$${n.toFixed(8)}` : `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
}

export function formatChange(pct) {
    const n = Number(pct || 0);
    const color = n >= 0 ? 'text-emerald-400' : 'text-red-400';
    const icon = n >= 0 ? <ArrowUpRight size={10} /> : <ArrowDownRight size={10} />;
    return <span className={`flex items-center gap-0.5 ${color} text-xs font-medium`}>{icon}{Math.abs(n).toFixed(2)}%</span>;
}

export function formatLargeNum(n) {
    const v = Number(n || 0);
    if (v >= 1e9) return `$${(v / 1e9).toFixed(2)}B`;
    if (v >= 1e6) return `$${(v / 1e6).toFixed(2)}M`;
    if (v >= 1e3) return `$${(v / 1e3).toFixed(1)}K`;
    return `$${v.toFixed(2)}`;
}

export function Sparkline({ data, color = '#818cf8', width = 80, height = 28 }) {
    if (!data || data.length < 2) return null;
    const min = Math.min(...data);
    const max = Math.max(...data);
    const range = max - min || 1;
    const points = data.map((v, i) => `${(i / (data.length - 1)) * width},${height - ((v - min) / range) * (height - 4) - 2}`).join(' ');
    const isUp = data[data.length - 1] >= data[0];
    const c = isUp ? '#34d399' : '#f87171';
    return (
        <svg width={width} height={height} className="flex-shrink-0">
            <polyline points={points} fill="none" stroke={color || c} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
    );
}
