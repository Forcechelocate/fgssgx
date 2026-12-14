// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
import useExecution from '@/hooks/useExecution';
import { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import api from '@/api/client';
import { ArrowLeftRight, TrendingUp, Fuel, Search, RefreshCw, Loader2, Clock, ExternalLink, ArrowUpRight, Zap, ChevronDown, BarChart3, Activity, Info, X, Check, History, PieChart, AlertTriangle } from 'lucide-react';
import { CHAINS, getExplorerTxUrl, formatPrice, formatChange, formatLargeNum, Sparkline } from './trading/shared';
import TransferWidget from './trading/TransferWidget';
import SwapQuoteWidget from './trading/SwapQuoteWidget';
import DcaWidget from './trading/DcaWidget';
import CandlestickChart from './trading/CandlestickChart';

const TransferHistorySection = lazy(() => import('./TransferHistoryPage'));
const TokenLookupSection = lazy(() => import('./TokenLookupPage'));
const MemeScannerSection = lazy(() => import('./MemeScannerPage'));

/* #6: Global toast notification system */
function ToastNotification({ toast, onDismiss }) {
    if (!toast) return null;
    return createPortal(
        <div className={`fixed top-5 right-5 z-[9999] max-w-sm px-4 py-3 rounded-2xl border shadow-2xl backdrop-blur-xl text-sm font-medium flex items-center gap-2.5 animate-slideInRight ${toast.ok ? 'bg-emerald-500/15 border-emerald-500/20 text-emerald-300' : 'bg-red-500/15 border-red-500/20 text-red-300'}`}>
            {toast.ok ? <Check size={16} className="text-emerald-400" /> : <AlertTriangle size={16} className="text-red-400" />}
            <span className="flex-1">{toast.msg}</span>
            {toast.txHash && <a href={toast.txUrl} target="_blank" rel="noopener" className="text-brand-400 hover:underline text-xs flex items-center gap-0.5"><ExternalLink size={10} /> Tx</a>}
            <button onClick={onDismiss} className="text-surface-200/30 hover:text-surface-100"><X size={14} /></button>
        </div>,
        document.body
    );
}
function useToast() {
    const [toast, setToast] = useState(null);
    const timerRef = useRef(null);
    const show = useCallback((msg, ok = true, txHash = null, txUrl = '') => {
        clearTimeout(timerRef.current);
        setToast({ msg, ok, txHash, txUrl });
        timerRef.current = setTimeout(() => setToast(null), 5000);
    }, []);
    const dismiss = useCallback(() => { clearTimeout(timerRef.current); setToast(null); }, []);
    return { toast, show, dismiss };
}

/* ═══════════════════════════════════════════
   Gas Widget
   ═══════════════════════════════════════════ */
function GasWidget({ chainIndex }) {
    const { t } = useTranslation();
    const [gas, setGas] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const load = async () => {
            try {
                const data = await api.getGasPrice(chainIndex);
                setGas(data.data);
            } catch { /* ignore */ }
            setLoading(false);
        };
        load();
        const timer = setInterval(load, 30000);
        return () => clearInterval(timer);
    }, [chainIndex]);

    if (loading) return (
        <div className="glass-card p-4 flex items-center gap-3">
            <Loader2 size={14} className="animate-spin text-surface-200/30" />
            <span className="text-xs text-surface-200/30">{t('dashboard.trading.loadingGas', 'Loading gas...')}</span>
        </div>
    );

    const gasData = Array.isArray(gas) ? gas[0] : gas;
    const gasPrice = gasData?.gasPrice || gasData?.normalGasPrice || '—';
    const unit = gasData?.unit || 'Gwei';

    return (
        <div className="glass-card p-4 relative">
            <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-amber-500 to-orange-500 rounded-t-2xl" />
            <div className="flex items-center gap-2 mb-2">
                <div className="w-7 h-7 rounded-lg bg-amber-500/15 flex items-center justify-center">
                    <Fuel size={13} className="text-amber-400" />
                </div>
                <h3 className="text-xs font-bold text-surface-100">{t('dashboard.trading.gasPrice', 'Gas Price')}</h3>
                <span className="text-[9px] text-surface-200/25 ml-auto">{CHAINS[chainIndex]?.name || 'Chain'}</span>
            </div>
            <div className="flex items-end gap-1.5">
                <span className="text-2xl font-bold text-surface-100">{gasPrice}</span>
                <span className="text-xs text-surface-200/40 mb-1">{unit}</span>
            </div>
        </div>
    );
}


/* ═══════════════════════════════════════════
   Token Info Card (#11)
   ═══════════════════════════════════════════ */
function TokenInfoCard({ chainIndex, tokenAddress, symbol }) {
    const [info, setInfo] = useState(null);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (!tokenAddress || tokenAddress === '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee') return;
        setLoading(true);
        api.getTokenInfo([{ chainIndex, tokenContractAddress: tokenAddress }])
            .then(res => {
                const data = Array.isArray(res.data) ? res.data : (res.priceInfo || []);
                if (data[0]) setInfo(data[0]);
            })
            .catch(() => {})
            .finally(() => setLoading(false));
    }, [chainIndex, tokenAddress]);

    if (!tokenAddress || tokenAddress === '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee') return null;
    if (loading) return <div className="glass-card p-3"><Loader2 size={12} className="animate-spin text-surface-200/30 mx-auto" /></div>;
    if (!info) return null;

    return (
        <div className="glass-card p-3 relative">
            <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-cyan-500 to-blue-500 rounded-t-2xl" />
            <div className="flex items-center gap-2 mb-2">
                <Info size={11} className="text-cyan-400" />
                <span className="text-[10px] font-bold text-surface-100">{symbol || info.tokenSymbol}</span>
            </div>
            <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                {info.marketCap && <div><span className="text-[8px] text-surface-200/30 uppercase">MCap</span><p className="text-[11px] font-semibold text-surface-100">{formatLargeNum(info.marketCap)}</p></div>}
                {info.liquidity && <div><span className="text-[8px] text-surface-200/30 uppercase">Liq</span><p className="text-[11px] font-semibold text-surface-100">{formatLargeNum(info.liquidity)}</p></div>}
                {info.volume24h && <div><span className="text-[8px] text-surface-200/30 uppercase">24h Vol</span><p className="text-[11px] font-semibold text-surface-100">{formatLargeNum(info.volume24h)}</p></div>}
                {info.priceChange24H !== undefined && <div><span className="text-[8px] text-surface-200/30 uppercase">24h Δ</span><p className="text-[11px] font-semibold">{formatChange(info.priceChange24H)}</p></div>}
            </div>
        </div>
    );
}


/* ═══════════════════════════════════════════
   Mini Price Chart (#2)
   ═══════════════════════════════════════════ */
function MiniPriceChart({ chainIndex, tokenAddress, symbol }) {
    const { t } = useTranslation();
    const [candles, setCandles] = useState([]);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (!tokenAddress || tokenAddress === '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee') { setCandles([]); return; }
        setLoading(true);
        api.getCandles(chainIndex, tokenAddress, '1D', 7)
            .then(res => {
                const data = res.data || [];
                const closes = data.map(c => Number(c.close || c[4] || 0)).filter(v => v > 0);
                setCandles(closes.reverse());
            })
            .catch(() => {})
            .finally(() => setLoading(false));
    }, [chainIndex, tokenAddress]);

    if (!tokenAddress || tokenAddress === '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee') return null;

    return (
        <div className="glass-card p-3 relative">
            <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-purple-500 to-indigo-500 rounded-t-2xl" />
            <div className="flex items-center gap-2 mb-2">
                <BarChart3 size={11} className="text-purple-400" />
                <span className="text-[10px] font-bold text-surface-100">{symbol} — 7D Chart</span>
            </div>
            {loading ? (
                <div className="h-10 flex items-center justify-center"><Loader2 size={12} className="animate-spin text-surface-200/30" /></div>
            ) : candles.length >= 2 ? (
                <div className="flex items-center justify-center py-1">
                    <Sparkline data={candles} width={200} height={40} color={candles[candles.length - 1] >= candles[0] ? '#34d399' : '#f87171'} />
                </div>
            ) : (
                <p className="text-[10px] text-surface-200/25 text-center py-2">{t('dashboard.trading.noChartData', 'No chart data')}</p>
            )}
        </div>
    );
}


/* ═══════════════════════════════════════════
   Recent Trades (#7)
   ═══════════════════════════════════════════ */
function RecentTrades({ chainIndex, tokenAddress }) {
    const { t } = useTranslation();
    const [trades, setTrades] = useState([]);
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (!tokenAddress || tokenAddress === '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee') { setTrades([]); return; }
        setLoading(true);
        api.getMarketTrades(chainIndex, tokenAddress)
            .then(res => setTrades((res.data || []).slice(0, 8)))
            .catch(() => {})
            .finally(() => setLoading(false));
    }, [chainIndex, tokenAddress]);

    if (!tokenAddress || tokenAddress === '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee') return null;

    return (
        <div className="glass-card relative">
            <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-emerald-500 to-teal-500 rounded-t-2xl" />
            <div className="p-3 border-b border-white/5 flex items-center gap-2">
                <Activity size={11} className="text-emerald-400" />
                <h4 className="text-[10px] font-bold text-surface-100">{t('dashboard.trading.recentTrades', 'Recent Trades')}</h4>
            </div>
            {loading ? (
                <div className="p-4 flex justify-center"><Loader2 size={12} className="animate-spin text-surface-200/30" /></div>
            ) : trades.length === 0 ? (
                <div className="p-4 text-[10px] text-surface-200/25 text-center">{t('dashboard.trading.noTrades', 'No trades')}</div>
            ) : (
                <div className="divide-y divide-white/[0.03]">
                    {trades.map((trade, i) => {
                        const isBuy = trade.type === 'buy';
                        const time = new Date(Number(trade.time || Date.now())).toLocaleTimeString('en-US', { hour12: false, hour: '2-digit', minute: '2-digit', second: '2-digit' });
                        return (
                            <div key={i} className="px-3 py-1.5 flex items-center gap-2 text-[10px]">
                                <span className={`w-8 font-bold ${isBuy ? 'text-emerald-400' : 'text-red-400'}`}>{isBuy ? 'BUY' : 'SELL'}</span>
                                <span className="text-surface-200/40 flex-1">{time}</span>
                                <span className="text-surface-100">{formatPrice(trade.price)}</span>
                                <span className="text-surface-200/30 w-16 text-right">${Number(trade.volume || 0).toLocaleString('en-US', { maximumFractionDigits: 0 })}</span>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}

/* ═══════════════════════════════════════════
   Top Tokens List — Premium (#14)
   ═══════════════════════════════════════════ */
function TopTokensList({ chainIndex, onSelectToken }) {
    const [tokens, setTokens] = useState([]);
    const [loading, setLoading] = useState(true);
    const [sortBy, setSortBy] = useState('2');
    const [timeFrame, setTimeFrame] = useState('4');

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const data = await api.getTopTokens(chainIndex, sortBy, timeFrame);
            // Fetch candles for sparklines
            const list = data.data || [];
            setTokens(list);
            // Fetch sparkline data in background
            Promise.allSettled(
                list.slice(0, 10).map(async (t, idx) => {
                    if (!t.tokenContractAddress) return;
                    try {
                        const candles = await api.getCandles(chainIndex, t.tokenContractAddress, '1H', 24);
                        const closes = (candles.data || []).map(c => Number(c.close || c[4] || 0)).filter(v => v > 0).reverse();
                        setTokens(prev => prev.map((p, i) => i === idx ? { ...p, sparkData: closes } : p));
                    } catch {}
                })
            );
        } catch { /* ignore */ }
        setLoading(false);
    }, [chainIndex, sortBy, timeFrame]);

    useEffect(() => { load(); }, [load]);

    const sortOptions = [
        { value: '2', label: 'Price Δ' },
        { value: '5', label: 'Volume' },
        { value: '6', label: 'MCap' },
    ];
    const timeOptions = [
        { value: '1', label: '5m' },
        { value: '2', label: '1h' },
        { value: '3', label: '4h' },
        { value: '4', label: '24h' },
    ];

    return (
        <div className="glass-card relative">
            <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-brand-500 to-emerald-500 rounded-t-2xl" />
            <div className="p-4 border-b border-white/5 flex items-center justify-between">
                <h3 className="text-sm font-bold text-surface-100 flex items-center gap-2">
                    <TrendingUp size={14} className="text-brand-400" />
                    Top Tokens
                </h3>
                <div className="flex gap-0.5">
                    {sortOptions.map(o => (
                        <button key={o.value} onClick={() => setSortBy(o.value)}
                            className={`px-2.5 py-1 rounded-lg text-[10px] font-semibold transition-all ${sortBy === o.value
                                ? 'bg-brand-500/15 text-brand-400 border border-brand-500/20'
                                : 'text-surface-200/25 hover:text-surface-200/50 border border-transparent'
                            }`}>
                            {o.label}
                        </button>
                    ))}
                    <span className="w-px bg-white/5 mx-1" />
                    {timeOptions.map(o => (
                        <button key={o.value} onClick={() => setTimeFrame(o.value)}
                            className={`px-2 py-1 rounded-lg text-[10px] font-semibold transition-all ${timeFrame === o.value
                                ? 'bg-brand-500/15 text-brand-400 border border-brand-500/20'
                                : 'text-surface-200/25 hover:text-surface-200/50 border border-transparent'
                            }`}>
                            {o.label}
                        </button>
                    ))}
                    <button onClick={load} className="ml-1 p-1 rounded-lg text-surface-200/20 hover:text-brand-400 transition-colors">
                        <RefreshCw size={11} />
                    </button>
                </div>
            </div>

            {loading ? (
                <div className="p-8 flex justify-center"><Loader2 size={20} className="animate-spin text-surface-200/30" /></div>
            ) : (
                <div className="divide-y divide-white/[0.03]">
                    {tokens.slice(0, 15).map((token, i) => {
                        const price = Number(token.price || 0);
                        const change = Number(token.priceChangePercentage24H || token.change24h || 0);
                        const volume = Number(token.volume24H || token.volume || 0);
                        const marketCap = Number(token.marketCap || 0);

                        return (
                            <div key={i}
                                onClick={() => onSelectToken?.(token.tokenSymbol, token.tokenContractAddress)}
                                className="px-4 py-3 flex items-center gap-3 hover:bg-white/[0.03] transition-colors cursor-pointer group">
                                <span className="text-[10px] text-surface-200/15 w-4 text-right font-semibold">{i + 1}</span>
                                <div className="w-7 h-7 rounded-full bg-surface-700/60 border border-white/5 flex items-center justify-center text-[10px] font-bold text-surface-200/60 group-hover:border-brand-500/30 transition-colors">
                                    {(token.tokenSymbol || '?').slice(0, 2)}
                                </div>
                                <div className="flex-1 min-w-0">
                                    <p className="text-xs font-semibold text-surface-100">{token.tokenSymbol || '?'}</p>
                                    <p className="text-[10px] text-surface-200/20 truncate">{token.tokenFullName || ''}</p>
                                </div>
                                {/* Sparkline (#14) */}
                                {token.sparkData && <Sparkline data={token.sparkData} width={60} height={24} color={change >= 0 ? '#34d399' : '#f87171'} />}
                                <div className="text-right">
                                    <p className="text-xs text-surface-100 font-semibold">{formatPrice(price)}</p>
                                    {formatChange(change)}
                                </div>
                                <div className="text-right hidden md:block w-20">
                                    <p className="text-[10px] text-surface-200/30">{formatLargeNum(volume)}</p>
                                    {marketCap > 0 && <p className="text-[10px] text-surface-200/20">{formatLargeNum(marketCap)}</p>}
                                </div>
                                <ArrowLeftRight size={11} className="text-surface-200/10 group-hover:text-brand-400 transition-colors hidden md:block" />
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}


/* ═══════════════════════════════════════════
   TX History Widget
   ═══════════════════════════════════════════ */
function TxHistory({ chainIndex }) {
    const { t } = useTranslation();
    const [txs, setTxs] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const load = async () => {
            try {
                const data = await api.getTxHistory(1, 10);
                setTxs(data.transactions || []);
            } catch { /* ignore */ }
            setLoading(false);
        };
        load();
    }, []);

    return (
        <div className="glass-card relative">
            <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-blue-500 to-indigo-500 rounded-t-2xl" />
            <div className="p-4 border-b border-white/5 flex items-center gap-2">
                <Clock size={14} className="text-blue-400" />
                <h3 className="text-xs font-bold text-surface-100">{t('dashboard.trading.recentTransactions', 'Recent Transactions')}</h3>
            </div>
            {loading ? (
                <div className="p-8 flex justify-center"><Loader2 size={16} className="animate-spin text-surface-200/30" /></div>
            ) : txs.length === 0 ? (
                <div className="p-8 text-center text-xs text-surface-200/20">{t('dashboard.trading.noTransactions', 'No transactions yet')}</div>
            ) : (
                <div className="divide-y divide-white/[0.03]">
                    {txs.map((tx, i) => {
                        const isSwap = tx.type?.includes('swap');
                        const date = tx.createdAt ? new Date(tx.createdAt * 1000).toLocaleString() : '—';
                        const fromAmt = tx.fromAmount != null ? String(tx.fromAmount) : '—';
                        const toAmt = tx.toAmount != null ? String(tx.toAmount) : '';
                        const rate = tx.fromAmount && tx.toAmount && Number(tx.fromAmount) > 0
                            ? String(Number(tx.toAmount) / Number(tx.fromAmount))
                            : null;
                        return (
                            <div key={i} className="px-4 py-2.5 flex items-center gap-3 hover:bg-white/[0.02] transition-colors">
                                <div className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 ${isSwap ? 'bg-brand-500/15' : 'bg-emerald-500/15'}`}>
                                    {isSwap ? <ArrowLeftRight size={12} className="text-brand-400" /> : <ArrowUpRight size={12} className="text-emerald-400" />}
                                </div>
                                <div className="flex-1 min-w-0">
                                    <p className="text-xs text-surface-100 capitalize">{tx.type?.replace(/_/g, ' ') || 'Transaction'}</p>
                                    {isSwap && tx.fromSymbol && tx.toSymbol && (
                                        <p className="text-[10px] text-brand-400/60 font-semibold">{tx.fromSymbol} → {tx.toSymbol}</p>
                                    )}
                                    <p className="text-[10px] text-surface-200/20">{date}</p>
                                </div>
                                <div className="text-right flex-shrink-0">
                                    <p className="text-xs text-surface-100 font-mono">{fromAmt} <span className="text-surface-200/40">{tx.fromSymbol || ''}</span></p>
                                    {toAmt && <p className="text-[10px] text-emerald-400 font-mono">→ {toAmt} <span className="text-emerald-400/50">{tx.toSymbol || ''}</span></p>}
                                    {rate && <p className="text-[8px] text-surface-200/20 font-mono">1 {tx.fromSymbol} = {rate} {tx.toSymbol}</p>}
                                </div>
                                {tx.txHash && (
                                    <a href={getExplorerTxUrl(chainIndex, tx.txHash)} target="_blank" rel="noopener"
                                        className="text-surface-200/15 hover:text-brand-400 transition-colors">
                                        <ExternalLink size={10} />
                                    </a>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}


/* ═══════════════════════════════════════════
   Chain Selector (#13)
   ═══════════════════════════════════════════ */
function ChainSelector({ selected, onChange }) {
    const [open, setOpen] = useState(false);
    const triggerRef = useRef(null);
    const dropdownRef = useRef(null);
    const [pos, setPos] = useState({ top: 0, right: 0 });

    useEffect(() => {
        if (open && triggerRef.current) {
            const rect = triggerRef.current.getBoundingClientRect();
            setPos({ top: rect.bottom + 4, right: window.innerWidth - rect.right });
        }
    }, [open]);

    useEffect(() => {
        if (!open) return;
        const handler = (e) => {
            if (triggerRef.current?.contains(e.target)) return;
            if (dropdownRef.current?.contains(e.target)) return;
            setOpen(false);
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [open]);

    const dropdownPanel = open ? createPortal(
        <div
            ref={dropdownRef}
            className="fixed z-[9999] bg-surface-800/95 backdrop-blur-xl border border-white/[0.1] rounded-xl shadow-2xl shadow-black/40 overflow-hidden animate-fadeIn min-w-[160px]"
            style={{ top: pos.top, right: pos.right }}
        >
            {Object.entries(CHAINS).map(([id, chain]) => (
                <button key={id} onClick={() => { onChange(id); setOpen(false); }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm transition-all ${
                        id === selected ? 'bg-brand-500/15 text-brand-400 font-bold' : 'text-surface-200/60 hover:bg-white/[0.05] hover:text-surface-100'
                    }`}>
                    <span>{chain.icon}</span>
                    <span className="font-medium">{chain.name}</span>
                    {id === selected && <span className="ml-auto text-brand-400">✓</span>}
                </button>
            ))}
        </div>,
        document.body
    ) : null;

    return (
        <div className="relative">
            <button ref={triggerRef} onClick={() => setOpen(!open)}
                className="flex items-center gap-2 px-3 py-2 rounded-xl bg-surface-800/80 border border-white/[0.08] hover:border-white/[0.15] text-surface-100 text-xs font-semibold transition-all">
                <span className="text-sm">{CHAINS[selected]?.icon}</span>
                <span>{CHAINS[selected]?.name}</span>
                <ChevronDown size={12} className={`text-surface-200/30 transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>
            {dropdownPanel}
        </div>
    );
}

/* (HotTokensCard, SmartMoneySignals, LeaderboardMini, BatchSwapWidget removed — use Discovery, Token Lookup, Leaderboard pages) */

/* ═══════════════════════════════════════════
   Portfolio Card
   ═══════════════════════════════════════════ */
function PortfolioCard({ chainIndex, walletAddress }) {
    const { t } = useTranslation();
    const [data, setData] = useState(null);
    const [pnl, setPnl] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        if (!walletAddress) { setData(null); setPnl([]); setLoading(false); return; }
        setLoading(true);
        Promise.all([
            api.getPortfolio(chainIndex, walletAddress).catch(() => ({ data: null })),
            api.getRecentPnl(chainIndex, walletAddress).catch(() => ({ data: [] }))
        ]).then(([pRes, pnlRes]) => {
            setData(pRes.data);
            setPnl(Array.isArray(pnlRes.data) ? pnlRes.data.slice(0, 7) : []);
        }).finally(() => setLoading(false));
    }, [chainIndex, walletAddress]);

    return (
        <div className="glass-card relative">
            <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-blue-500 to-cyan-500 rounded-t-2xl" />
            <div className="p-3 border-b border-white/5 flex items-center gap-2">
                <PieChart size={12} className="text-blue-400" />
                <h4 className="text-[11px] font-bold text-surface-100">{t('dashboard.trading.portfolioOverview', 'Portfolio Overview')}</h4>
            </div>
            {loading ? (
                <div className="p-4 flex justify-center"><Loader2 size={12} className="animate-spin text-surface-200/30" /></div>
            ) : !data ? (
                <div className="p-4 text-[10px] text-surface-200/25 text-center">{t('dashboard.trading.connectWalletToView', 'Connect wallet to view')}</div>
            ) : (
                <div className="p-3 space-y-2">
                    <div className="flex items-baseline gap-2">
                        <span className="text-lg font-bold text-surface-100">${Number(data.totalValue || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })}</span>
                        {data.pnlPercentage && (
                            <span className={`text-xs font-bold ${Number(data.pnlPercentage) >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>
                                {Number(data.pnlPercentage) >= 0 ? '+' : ''}{Number(data.pnlPercentage).toFixed(2)}%
                            </span>
                        )}
                    </div>
                    {pnl.length >= 2 && (
                        <div className="flex items-center justify-center">
                            <Sparkline data={pnl.map(p => Number(p.pnl || p.totalPnl || 0))} width={180} height={30}
                                color={Number(pnl[pnl.length - 1]?.pnl || 0) >= Number(pnl[0]?.pnl || 0) ? '#34d399' : '#f87171'} />
                        </div>
                    )}
                    <div className="grid grid-cols-3 gap-2 text-center">
                        {[{ label: '24h PnL', val: data.pnl24h }, { label: '7d PnL', val: data.pnl7d }, { label: 'Tokens', val: data.tokenCount }].map((item, i) => (
                            <div key={i}>
                                <p className="text-[8px] text-surface-200/30 uppercase">{item.label}</p>
                                <p className="text-[11px] font-semibold text-surface-100">{item.val != null ? (typeof item.val === 'number' || !isNaN(item.val) ? formatLargeNum(item.val) : item.val) : '—'}</p>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}


/* (TopTradersCard, TopLiquidityCard, MemepumpCard removed — use Token Lookup + Meme Scanner pages) */


/* ═══════════════════════════════════════════
   DEX History Card
   ═══════════════════════════════════════════ */
function DexHistoryCard({ chainIndex, walletAddress }) {
    const { t } = useTranslation();
    const [history, setHistory] = useState([]);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        if (!walletAddress) { setHistory([]); setLoading(false); return; }
        setLoading(true);
        api.getDexHistory(chainIndex, walletAddress)
            .then(res => setHistory((res.data || []).slice(0, 10)))
            .catch(() => {}).finally(() => setLoading(false));
    }, [chainIndex, walletAddress]);

    return (
        <div className="glass-card relative">
            <div className="absolute top-0 left-0 right-0 h-[1px] bg-gradient-to-r from-indigo-500 to-violet-500 rounded-t-2xl" />
            <div className="p-3 border-b border-white/5 flex items-center gap-2">
                <History size={12} className="text-indigo-400" />
                <h4 className="text-[11px] font-bold text-surface-100">DEX History</h4>
            </div>
            {loading ? (
                <div className="p-4 flex justify-center"><Loader2 size={12} className="animate-spin text-surface-200/30" /></div>
            ) : history.length === 0 ? (
                <div className="p-4 text-[10px] text-surface-200/25 text-center">{t('dashboard.trading.noDexHistory', 'No DEX history')}</div>
            ) : (
                <div className="divide-y divide-white/[0.03]">
                    {history.map((tx, i) => {
                        const time = tx.transactionTime ? new Date(Number(tx.transactionTime)).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—';
                        const isBuy = (tx.tradeDirection || tx.type || '').toLowerCase() === 'buy';
                        return (
                            <div key={i} className="px-3 py-2 flex items-center gap-2 hover:bg-white/[0.02] transition-colors">
                                <span className={`text-[9px] font-bold w-8 ${isBuy ? 'text-emerald-400' : 'text-red-400'}`}>
                                    {isBuy ? 'BUY' : 'SELL'}
                                </span>
                                <div className="flex-1 min-w-0">
                                    <p className="text-[10px] text-surface-100 font-semibold truncate">
                                        {tx.fromTokenSymbol || '?'} → {tx.toTokenSymbol || '?'}
                                    </p>
                                    <p className="text-[8px] text-surface-200/25">{time}</p>
                                </div>
                                <span className="text-[9px] text-surface-200/40">${Number(tx.amountUsd || tx.totalValueUsd || 0).toLocaleString()}</span>
                                {tx.txHash && (
                                    <a href={getExplorerTxUrl(chainIndex, tx.txHash)} target="_blank" rel="noopener"
                                        className="text-surface-200/15 hover:text-brand-400 transition-colors">
                                        <ExternalLink size={9} />
                                    </a>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}


/* ═══════════════════════════════════════════
   Tab config
   ═══════════════════════════════════════════ */
const TABS = [
    { key: 'trade',   icon: ArrowLeftRight, label: 'dashboard.trading.tabTrade' },
    { key: 'market',  icon: TrendingUp,     label: 'dashboard.trading.tabMarket' },
    { key: 'history', icon: History,         label: 'dashboard.trading.tabHistory' },
    { key: 'lookup',  icon: Search,         label: 'dashboard.trading.tabLookup' },
    { key: 'meme',    icon: Zap,            label: 'dashboard.trading.tabMeme' },
];


/* ═══════════════════════════════════════════
   Main TradingPage — 3 Tab Layout
   ═══════════════════════════════════════════ */
export default function TradingPage() {
    const execution = useExecution();
    const { t } = useTranslation();
    const [chainIndex, setChainIndex] = useState('196');
    const [selectedToken, setSelectedToken] = useState({ sym: null, addr: null });
    const [wallets, setWallets] = useState([]);
    const [selectedWallet, setSelectedWallet] = useState(null);
    const [hasPinCode, setHasPinCode] = useState(false);
    const [activeTab, setActiveTab] = useState(() => {
        try { return localStorage.getItem('trading_tab') || 'trade'; }
        catch { return 'trade'; }
    });
    // #6: Toast notification
    const { toast, show: showToast, dismiss: dismissToast } = useToast();

    const switchTab = (key) => {
        setActiveTab(key);
        try { localStorage.setItem('trading_tab', key); } catch {}
    };

    // Shared wallet fetch — single API call for all components
    useEffect(() => {
        api.getWallets().then(res => {
            const wl = res.wallets || [];
            setWallets(wl);
            setHasPinCode(!!res.hasPinCode);
            const def = wl.find(w => w.isDefault) || wl[0];
            if (def) setSelectedWallet(def);
        }).catch(() => {});
    }, []);

    const handleTokenSelect = (sym, addr) => {
        setSelectedToken({ sym, addr });
    };

    const handleTopTokenClick = (sym, addr) => {
        // #1: 1-click swap — switch to trade tab + set token
        setSelectedToken({ sym, addr });
        setActiveTab('trade');
    };

    return (
        <div className="space-y-5 animate-fadeIn">
            {execution === false && <p role="status" className="rounded-xl bg-amber-500/10 text-amber-400 text-sm p-3">{t('dashboard.readOnlyTrading')}</p>}
            {/* ═══════ Header ═══════ */}
            <div className="flex items-center justify-between gap-4">
                <h1 className="text-xl font-bold text-surface-100 flex items-center gap-2">
                    <ArrowLeftRight size={22} className="text-brand-400" />
                    {t('dashboard.sidebar.trading') || 'DEX Trading'}
                </h1>
                <ChainSelector selected={chainIndex} onChange={setChainIndex} />
            </div>

            {/* ═══════ Tab Bar ═══════ */}
            <div className="flex rounded-xl bg-surface-800/60 p-1 border border-white/[0.06]">
                {TABS.map(({ key, icon: Icon, label }) => (
                    <button
                        key={key}
                        onClick={() => switchTab(key)}
                        className={`flex-1 flex items-center justify-center gap-2 py-2.5 rounded-lg text-xs font-semibold transition-all duration-200 ${
                            activeTab === key
                                ? 'bg-brand-500/15 text-brand-400 shadow-sm border border-brand-500/20'
                                : 'text-surface-200/40 hover:text-surface-200/70 border border-transparent'
                        }`}
                    >
                        <Icon size={14} />
                        {t(label, key.charAt(0).toUpperCase() + key.slice(1))}
                    </button>
                ))}
            </div>

            {/* ═══════ Tab 1: Trade ═══════ */}
            {activeTab === 'trade' && (
                <div className="space-y-4">
                    {/* #8: Onboarding card when no wallets */}
                    {wallets.length === 0 && (
                        <div className="glass-card p-6 text-center space-y-4">
                            <div className="text-3xl">🚀</div>
                            <h3 className="text-lg font-bold text-surface-100">{t('dashboard.tradingUx.onboardTitle', 'Get Started')}</h3>
                            <p className="text-xs text-surface-200/40">{t('dashboard.tradingUx.onboardDesc', 'Follow these steps to make your first swap')}</p>
                            <div className="flex justify-center gap-6">
                                {[{ n: 1, k: 'onboardStep1', d: 'Create a wallet', icon: '💼' }, { n: 2, k: 'onboardStep2', d: 'Select a token pair', icon: '🔄' }, { n: 3, k: 'onboardStep3', d: 'Enter amount & swap!', icon: '⚡' }].map(s => (
                                    <div key={s.n} className="flex flex-col items-center gap-1.5">
                                        <div className="w-10 h-10 rounded-full bg-brand-500/15 flex items-center justify-center text-lg">{s.icon}</div>
                                        <span className="text-[10px] text-surface-200/40">{t(`dashboard.tradingUx.${s.k}`, s.d)}</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Swap + Transfer */}
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                        <SwapQuoteWidget execution={execution} chainIndex={chainIndex} onTokenSelect={handleTokenSelect} wallets={wallets} selectedWallet={selectedWallet} onSwapToken={showToast} hasPinCode={hasPinCode} />
                        <TransferWidget execution={execution} chainIndex={chainIndex} wallets={wallets} selectedWallet={selectedWallet} showToast={showToast} hasPinCode={hasPinCode} />
                    </div>

                    {/* DCA */}
                    <DcaWidget chainIndex={chainIndex} wallets={wallets} />

                    {/* Chart + Token Info + Gas */}
                    <CandlestickChart chainIndex={chainIndex} tokenAddress={selectedToken.addr} symbol={selectedToken.sym} />

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <TokenInfoCard chainIndex={chainIndex} tokenAddress={selectedToken.addr} symbol={selectedToken.sym} />
                        <GasWidget chainIndex={chainIndex} />
                    </div>
                </div>
            )}

            {/* ═══════ Tab 2: Market ═══════ */}
            {activeTab === 'market' && (
                <div className="space-y-4">
                    <TopTokensList chainIndex={chainIndex} onSelectToken={handleTopTokenClick} />

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <RecentTrades chainIndex={chainIndex} tokenAddress={selectedToken.addr} />
                        <PortfolioCard chainIndex={chainIndex} walletAddress={selectedWallet?.address} />
                    </div>

                    <MiniPriceChart chainIndex={chainIndex} tokenAddress={selectedToken.addr} symbol={selectedToken.sym} />
                </div>
            )}

            {/* ═══════ Tab 3: History ═══════ */}
            {activeTab === 'history' && (
                <div className="space-y-4">
                    <TxHistory chainIndex={chainIndex} />

                    <DexHistoryCard chainIndex={chainIndex} walletAddress={selectedWallet?.address} />

                    <div className="border-t border-white/5 pt-4">
                        <Suspense fallback={<div className="flex items-center justify-center py-16"><Loader2 size={24} className="animate-spin text-brand-400" /></div>}>
                            <TransferHistorySection />
                        </Suspense>
                    </div>
                </div>
            )}

            {/* ═══════ Tab 4: Token Lookup ═══════ */}
            {activeTab === 'lookup' && (
                <Suspense fallback={<div className="flex items-center justify-center py-16"><Loader2 size={24} className="animate-spin text-brand-400" /></div>}>
                    <TokenLookupSection />
                </Suspense>
            )}

            {/* ═══════ Tab 5: Meme Scanner ═══════ */}
            {activeTab === 'meme' && (
                <Suspense fallback={<div className="flex items-center justify-center py-16"><Loader2 size={24} className="animate-spin text-brand-400" /></div>}>
                    <MemeScannerSection />
                </Suspense>
            )}

            {/* #6: Global toast */}
            <ToastNotification toast={toast} onDismiss={dismissToast} />
        </div>
    );
}
