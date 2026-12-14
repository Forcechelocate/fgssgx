import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import api from '@/api/client';
import { ArrowLeftRight, Search, RefreshCw, Loader2, ArrowDown, ExternalLink, Zap, Star, StarOff, Settings, ChevronDown, Wallet, Check, Send, AlertTriangle } from 'lucide-react';
import { getExplorerTxUrl, requestActionPin, KNOWN_TOKENS } from './shared';
import WalletDropdown from './WalletDropdown';

const RECENT_PAIRS_KEY = 'xbot_recent_swap_pairs';

function getRecentPairs() {
    try { return JSON.parse(localStorage.getItem(RECENT_PAIRS_KEY) || '[]').slice(0, 5); } catch { return []; }
}

function addRecentPair(from, to) {
    const key = `${from}→${to}`;
    const pairs = getRecentPairs().filter(p => p !== key);
    pairs.unshift(key);
    localStorage.setItem(RECENT_PAIRS_KEY, JSON.stringify(pairs.slice(0, 5)));
}

function TokenIcon({ token, size = 20, className = '' }) {
    const [imgErr, setImgErr] = useState(false);
    if (token?.logoUrl && !imgErr) {
        return <img src={token.logoUrl} alt="" width={size} height={size} className={`rounded-full object-cover ${className}`} onError={() => setImgErr(true)} />;
    }
    return <span className={className} style={{ fontSize: size * 0.7 }}>{token?.icon || '🪙'}</span>;
}

function CountUp({ value, decimals = 4, duration = 600 }) {
    const [display, setDisplay] = useState(0);
    const rafRef = useRef(null);
    const displayRef = useRef(0);
    displayRef.current = display;
    useEffect(() => {
        const target = Number(value || 0);
        const start = displayRef.current;
        const startTime = Date.now();
        const animate = () => {
            const elapsed = Date.now() - startTime;
            const progress = Math.min(elapsed / duration, 1);
            const eased = 1 - Math.pow(1 - progress, 3);
            setDisplay(start + (target - start) * eased);
            if (progress < 1) rafRef.current = requestAnimationFrame(animate);
        };
        rafRef.current = requestAnimationFrame(animate);
        return () => cancelAnimationFrame(rafRef.current);
    }, [value]);
    return <span>{display < 0.01 && display > 0 ? display.toFixed(8) : display.toFixed(decimals)}</span>;
}

function ConfettiBurst({ active }) {
    if (!active) return null;
    return (
        <div className="absolute inset-0 pointer-events-none overflow-hidden z-10">
            {Array.from({ length: 20 }).map((_, i) => (
                <div key={i} className="absolute w-1.5 h-1.5 rounded-full animate-confetti"
                    style={{
                        left: `${30 + Math.random() * 40}%`,
                        top: '50%',
                        backgroundColor: ['#fbbf24', '#818cf8', '#34d399', '#f87171', '#60a5fa'][i % 5],
                        animationDelay: `${Math.random() * 0.3}s`,
                        animationDuration: `${0.6 + Math.random() * 0.4}s`,
                    }}
                />
            ))}
        </div>
    );
}

function useFavorites() {
    const [favs, setFavs] = useState(() => {
        try { return JSON.parse(localStorage.getItem('trading_favs') || '[]'); }
        catch { return []; }
    });
    const toggle = (sym) => {
        setFavs(prev => {
            const next = prev.includes(sym) ? prev.filter(s => s !== sym) : [...prev, sym];
            localStorage.setItem('trading_favs', JSON.stringify(next));
            return next;
        });
    };
    return { favs, toggle, isFav: (sym) => favs.includes(sym) };
}

export default function SwapQuoteWidget({ execution, chainIndex, onTokenSelect, wallets = [], selectedWallet = null, onSwapToken, hasPinCode = false }) {
    const { t } = useTranslation();
    const [searchParams] = useState(() => new URLSearchParams(window.location.search));
    const knownTokens = KNOWN_TOKENS[chainIndex] || KNOWN_TOKENS['196'];
    const [customTokens, setCustomTokens] = useState({});
    const tokens = useMemo(() => ({ ...knownTokens, ...customTokens }), [knownTokens, customTokens]);

    const resolveToParam = () => {
        const toParam = searchParams.get('to')?.toLowerCase();
        if (!toParam) return Object.keys(tokens)[1] || 'USDT';
        for (const [sym, info] of Object.entries(tokens)) {
            if (info.addr.toLowerCase() === toParam || sym.toLowerCase() === toParam) return sym;
        }
        return Object.keys(tokens)[1] || 'USDT';
    };

    const defaultFrom = Object.keys(tokens)[0] || 'OKB';
    const [fromSymbol, setFromSymbol] = useState(defaultFrom);
    const [toSymbol, setToSymbol] = useState(resolveToParam);
    const [amount, setAmount] = useState('1');
    const [quote, setQuote] = useState(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [openFrom, setOpenFrom] = useState(false);
    const [openTo, setOpenTo] = useState(false);
    const [slippage, setSlippage] = useState('1');
    const [showSlippage, setShowSlippage] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [searchResults, setSearchResults] = useState([]);
    const [searching, setSearching] = useState(false);
    const [searchTarget, setSearchTarget] = useState(null);
    const [showConfetti, setShowConfetti] = useState(false);
    const { favs, toggle: toggleFav, isFav } = useFavorites();
    const [swapMode, setSwapMode] = useState('single'); // single | batch
    const [swapWalletId, setSwapWalletId] = useState(selectedWallet?.id ? String(selectedWallet.id) : '');
    useEffect(() => { if (selectedWallet) setSwapWalletId(String(selectedWallet.id)); }, [selectedWallet]);
    const [batchSelectedWallets, setBatchSelectedWallets] = useState({});
    const [batchAmount, setBatchAmount] = useState('1');
    const [batchSameAmount, setBatchSameAmount] = useState(true);
    const [batchAmounts, setBatchAmounts] = useState({});
    const [batchExecuting, setBatchExecuting] = useState(false);
    const [batchResults, setBatchResults] = useState([]);
    const [batchProgress, setBatchProgress] = useState({ done: 0, total: 0 });
    const [batchShowConfirm, setBatchShowConfirm] = useState(false);
    const [batchWalletBalances, setBatchWalletBalances] = useState({}); // {walletId: {balance, logoUrl}}
    // Batch quote state
    const [batchQuote, setBatchQuote] = useState(null);
    const [batchQuoteLoading, setBatchQuoteLoading] = useState(false);
    const [batchQuoteError, setBatchQuoteError] = useState(null);
    // U1: Wallet balance for selected token
    const [walletBalance, setWalletBalance] = useState(null);
    const [balanceLoading, setBalanceLoading] = useState(false);
    const [walletTokens, setWalletTokens] = useState([]); // all tokens from selected wallet
    const showToast = onSwapToken; // onSwapToken is actually the main page's showToast
    // U2: Auto-refresh quote
    const [quoteCountdown, setQuoteCountdown] = useState(0);
    const quoteTimerRef = useRef(null);
    const countdownRef = useRef(null);
    // U5: AbortController for search
    const searchAbortRef = useRef(null);
    const batchSelectedCount = wallets.filter(w => batchSelectedWallets[w.id]).length;
    const batchSelectAll = () => {
        const allSel = wallets.every(w => batchSelectedWallets[w.id]);
        const next = {}; wallets.forEach(w => { next[w.id] = !allSel; }); setBatchSelectedWallets(next);
    };
    const handleBatchSwap = async () => {
        if (batchSelectedCount === 0) return;
        const pin = requestActionPin(t, hasPinCode);
        if (pin === null) return;
        setBatchExecuting(true); setBatchResults([]); setBatchProgress({ done: 0, total: batchSelectedCount });
        const selectedList = wallets.filter(w => batchSelectedWallets[w.id]);
        const results = [];
        for (let i = 0; i < selectedList.length; i++) {
            const w = selectedList[i];
            const amt = batchSameAmount ? batchAmount : (batchAmounts[w.id] || batchAmount);
            try {
                const res = await api.executeSwap({
                    walletId: w.id, chainIndex,
                    fromTokenAddress: tokens[fromSymbol].addr,
                    toTokenAddress: tokens[toSymbol].addr,
                    amount: amt, slippage,
                    pin
                });
                results.push({ walletId: w.id, walletName: w.walletName || `Wallet ${w.id}`, txHash: res.txHash, amount: amt });
            } catch (err) {
                results.push({ walletId: w.id, walletName: w.walletName || `Wallet ${w.id}`, error: err.message, amount: amt });
            }
            setBatchProgress({ done: i + 1, total: selectedList.length });
            setBatchResults([...results]);
        }
        setBatchExecuting(false);
        setBatchShowConfirm(false);
        // Toast summary
        const ok = results.filter(r => r.txHash).length;
        const fail = results.length - ok;
        if (showToast) showToast(
            `Batch Swap: ${ok}/${results.length} ${t('dashboard.tradingUx.success', 'success')}${fail > 0 ? `, ${fail} ${t('dashboard.tradingUx.failed', 'failed')}` : ''}`,
            ok > 0
        );
    };

    // Get quote for batch swap (uses the batch amount for a single representative quote)
    const getBatchQuote = useCallback(async () => {
        const amt = batchAmount;
        if (!amt || Number(amt) <= 0) return;
        const from = tokens[fromSymbol];
        const to = tokens[toSymbol];
        if (!from || !to) { setBatchQuoteError('Unknown token'); return; }
        if (fromSymbol === toSymbol) { setBatchQuoteError('Same token'); return; }
        setBatchQuoteLoading(true);
        setBatchQuoteError(null);
        setBatchQuote(null);
        try {
            const res = await api.getSwapQuote({ chainIndex, fromTokenAddress: from.addr, toTokenAddress: to.addr, amount: amt, slippage });
            const raw = res.data || res;
            const arr = Array.isArray(raw) ? raw : (Array.isArray(raw.data) ? raw.data : [raw]);
            const q = arr[0] || raw;
            setBatchQuote(q);
        } catch (err) { setBatchQuoteError(err.message || 'Quote failed'); }
        setBatchQuoteLoading(false);
    }, [batchAmount, fromSymbol, toSymbol, chainIndex, slippage, tokens]);

    // Clear batch quote when tokens or amount changes
    useEffect(() => { setBatchQuote(null); setBatchQuoteError(null); }, [fromSymbol, toSymbol, batchAmount, slippage]);

    // Fetch balance for each selected wallet (for batch display)
    useEffect(() => {
        const selected = wallets.filter(w => batchSelectedWallets[w.id]);
        if (selected.length === 0 || swapMode !== 'batch') return;
        selected.forEach(w => {
            if (batchWalletBalances[w.id]) return; // already fetched
            api.getWalletBalance(w.id).then(res => {
                const balances = res.tokens || [];
                const sym = fromSymbol.toUpperCase();
                const match = balances.find(b => (b.symbol || b.tokenSymbol || '').toUpperCase() === sym);
                setBatchWalletBalances(prev => ({ ...prev, [w.id]: { balance: match ? Number(match.balance || 0) : 0, logoUrl: match?.logoUrl || '' } }));
            }).catch(() => {});
        });
    }, [batchSelectedWallets, fromSymbol, swapMode]);
    // Clear batch balances when FROM changes
    useEffect(() => { setBatchWalletBalances({}); }, [fromSymbol]);

    // Notify parent of selected TO token
    useEffect(() => { onTokenSelect?.(toSymbol, tokens[toSymbol]?.addr); }, [toSymbol]);

    // U5: Token search with AbortController
    useEffect(() => {
        if (searchQuery.length < 2) { setSearchResults([]); return; }
        const timer = setTimeout(async () => {
            // Cancel previous request
            if (searchAbortRef.current) searchAbortRef.current.abort();
            const controller = new AbortController();
            searchAbortRef.current = controller;
            setSearching(true);
            try {
                const res = await api.searchToken(searchQuery, chainIndex);
                if (!controller.signal.aborted) {
                    setSearchResults((res.data || []).slice(0, 8));
                }
            } catch {
                if (!controller.signal.aborted) setSearchResults([]);
            }
            if (!controller.signal.aborted) setSearching(false);
        }, 300);
        return () => { clearTimeout(timer); if (searchAbortRef.current) searchAbortRef.current.abort(); };
    }, [searchQuery, chainIndex]);

    // U1: Fetch wallet balance when wallet or fromSymbol changes
    useEffect(() => {
        const wId = swapWalletId;
        if (!wId) { setWalletBalance(null); return; }
        setBalanceLoading(true);
        api.getWalletBalance(wId)
            .then(res => {
                const balances = res.tokens || res.balances || res.tokenAssets || [];
                setWalletTokens(balances); // store all tokens for chips

                // Sync logos from API into customTokens so dropdown shows real icons
                const logoUpdates = {};
                balances.forEach(b => {
                    const sym = (b.symbol || b.tokenSymbol || '').toUpperCase();
                    const logo = b.tokenLogoUrl || b.logoUrl || b.logo || '';
                    const addr = (b.tokenContractAddress || b.address || '').toLowerCase();
                    if (sym && logo) {
                        // Update existing known token or create new entry
                        const knownEntry = knownTokens[sym];
                        logoUpdates[sym] = {
                            addr: knownEntry?.addr || addr,
                            icon: knownEntry?.icon || '🪙',
                            decimals: knownEntry?.decimals || Number(b.decimals || 18),
                            logoUrl: logo,
                        };
                    }
                });
                if (Object.keys(logoUpdates).length > 0) {
                    setCustomTokens(prev => ({ ...logoUpdates, ...prev, ...logoUpdates }));
                }

                const tokenAddr = tokens[fromSymbol]?.addr?.toLowerCase();
                const isNative = tokenAddr === '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
                const match = balances.find(b => {
                    const bAddr = (b.tokenContractAddress || b.address || '').toLowerCase();
                    if (isNative) return bAddr === '' || bAddr === tokenAddr || b.tokenSymbol?.toUpperCase() === fromSymbol.toUpperCase() || b.symbol?.toUpperCase() === fromSymbol.toUpperCase();
                    return bAddr === tokenAddr || b.tokenSymbol?.toUpperCase() === fromSymbol.toUpperCase() || b.symbol?.toUpperCase() === fromSymbol.toUpperCase();
                });
                setWalletBalance(match ? Number(match.balance || match.holdingAmount || 0) : 0);
            })
            .catch(() => setWalletBalance(null))
            .finally(() => setBalanceLoading(false));
    }, [swapWalletId, fromSymbol, chainIndex]);

    const getQuote = useCallback(async () => {
        if (!amount || Number(amount) <= 0) return;
        const from = tokens[fromSymbol];
        const to = tokens[toSymbol];
        if (!from || !to) { setError('Unknown token'); return; }
        if (fromSymbol === toSymbol) { setError('Same token'); return; }
        setLoading(true);
        setError(null);
        setQuote(null);
        try {
            const res = await api.getSwapQuote({ chainIndex, fromTokenAddress: from.addr, toTokenAddress: to.addr, amount, slippage });
            console.log('[QUOTE] raw API response:', JSON.stringify(res).slice(0, 500));
            // Unwrap: backend returns {data: okxResponse}, OKX returns {code, data: [quote]}
            const raw = res.data || res;
            const arr = Array.isArray(raw) ? raw : (Array.isArray(raw.data) ? raw.data : [raw]);
            const q = arr[0] || raw;
            console.log('[QUOTE] parsed quote:', JSON.stringify(q).slice(0, 500));
            console.log('[QUOTE] routerResult:', q?.routerResult ? 'exists' : 'MISSING', 'toTokenAmount:', q?.routerResult?.toTokenAmount);
            setQuote(q);
            addRecentPair(fromSymbol, toSymbol); // #2
            // U2: Start auto-refresh countdown
            startQuoteRefresh();
        } catch (err) { setError(err.message || 'Quote failed'); }
        setLoading(false);
    }, [amount, fromSymbol, toSymbol, chainIndex, slippage, tokens]);

    // #7: Keyboard shortcuts (only when not focused on inputs)
    useEffect(() => {
        const handleKey = (e) => {
            const tag = e.target.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target.isContentEditable) return;
            if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
                e.preventDefault();
                getQuote();
            }
        };
        window.addEventListener('keydown', handleKey);
        return () => window.removeEventListener('keydown', handleKey);
    }, [getQuote]);

    // U2: Auto-refresh quote every 15s
    const QUOTE_REFRESH_INTERVAL = 15;
    const startQuoteRefresh = useCallback(() => {
        clearInterval(quoteTimerRef.current);
        clearInterval(countdownRef.current);
        setQuoteCountdown(QUOTE_REFRESH_INTERVAL);
        countdownRef.current = setInterval(() => {
            setQuoteCountdown(prev => {
                if (prev <= 1) { clearInterval(countdownRef.current); return 0; }
                return prev - 1;
            });
        }, 1000);
        quoteTimerRef.current = setTimeout(() => {
            // Auto-refresh
            getQuote();
        }, QUOTE_REFRESH_INTERVAL * 1000);
    }, []);
    // Clear timers on unmount or when switching tokens
    useEffect(() => {
        return () => { clearTimeout(quoteTimerRef.current); clearInterval(countdownRef.current); };
    }, [fromSymbol, toSymbol, amount]);

    const adjustAmount = (delta) => {
        const n = Math.max(0, Number(amount || 0) + delta);
        setAmount(String(n));
    };

    // OKX v6 returns flat structure (no routerResult wrapper), v5 had routerResult nesting
    const routerResult = quote?.routerResult || quote;
    const toAmount = quote ? (Number(routerResult?.toTokenAmount || 0) / Math.pow(10, Number(routerResult?.toToken?.decimal || 18))) : null;
    const priceImpact = routerResult?.priceImpactPercentage || routerResult?.priceImpactPercent;
    const gasEstimate = routerResult?.estimateGasFee || quote?.estimateGasFee;
    const dexRoutes = routerResult?.quoteCompareList || quote?.quoteCompareList || routerResult?.dexRouterList || [];

    // Token list for dropdown — wallet tokens first (with balance + logo), then remaining known tokens
    const getTokenList = (exclude) => {
        const list = [];
        const added = new Set();

        // 1. Favorites first (from wallet tokens if available)
        const favTokens = favs.filter(f => tokens[f] && f !== exclude);
        favTokens.forEach(sym => {
            const wt = walletTokens.find(t => (t.symbol || t.tokenSymbol || '').toUpperCase() === sym.toUpperCase());
            list.push({ sym, ...tokens[sym], isFav: true, walletBalance: wt ? Number(wt.balance || 0) : null, walletLogoUrl: wt?.logoUrl || '' });
            added.add(sym.toUpperCase());
        });

        // 2. Wallet tokens (non-favorites, non-zero balance) — these are the PRIMARY items
        if (walletTokens.length > 0) {
            walletTokens
                .filter(wt => Number(wt.balance || 0) > 0)
                .forEach(wt => {
                    const sym = (wt.symbol || wt.tokenSymbol || '?').toUpperCase();
                    if (sym === exclude?.toUpperCase() || added.has(sym)) return;
                    const knownEntry = tokens[sym];
                    list.push({
                        sym,
                        addr: knownEntry?.addr || (wt.tokenContractAddress || wt.address || '').toLowerCase(),
                        icon: knownEntry?.icon || '🪙',
                        decimals: knownEntry?.decimals || Number(wt.decimals || 18),
                        logoUrl: wt.logoUrl || knownEntry?.logoUrl || '',
                        isFav: false,
                        walletBalance: Number(wt.balance || 0),
                        walletLogoUrl: wt.logoUrl || '',
                    });
                    added.add(sym);
                });
        }

        // 3. Remaining known tokens not yet added (for TO selector or tokens with 0 balance)
        Object.entries(tokens).filter(([k]) => k !== exclude && !added.has(k.toUpperCase())).forEach(([sym, info]) => {
            list.push({ sym, ...info, isFav: false, walletBalance: null, walletLogoUrl: '' });
        });

        return list;
    };

    /* Custom Token Dropdown with Search (#1) + Favorites (#9) — Portal-based */
    const TokenDropdown = ({ value, onChange, open, setOpen, exclude, label }) => {
        const list = getTokenList(exclude);
        const triggerRef = useRef(null);
        const dropdownRef = useRef(null);
        const [pos, setPos] = useState({ top: 0, left: 0, width: 0 });

        useEffect(() => {
            if (open && triggerRef.current) {
                const rect = triggerRef.current.getBoundingClientRect();
                setPos({ top: rect.bottom + 4, left: rect.left, width: rect.width });
            }
        }, [open]);

        // Close on outside click
        useEffect(() => {
            if (!open) return;
            const handler = (e) => {
                if (triggerRef.current?.contains(e.target)) return;
                if (dropdownRef.current?.contains(e.target)) return;
                setOpen(false);
                setSearchQuery('');
            };
            document.addEventListener('mousedown', handler);
            return () => document.removeEventListener('mousedown', handler);
        }, [open]);

        const dropdownPanel = open ? createPortal(
            <div
                ref={dropdownRef}
                className="fixed z-[9999] bg-surface-800/95 backdrop-blur-xl border border-white/[0.1] rounded-xl shadow-2xl shadow-black/50 overflow-hidden animate-fadeIn max-h-[280px] overflow-y-auto"
                style={{ top: pos.top, left: pos.left, width: pos.width }}
            >
                {/* Search input */}
                <div className="p-2 border-b border-white/5">
                    <div className="flex items-center gap-2 bg-surface-900/60 rounded-lg px-2.5 py-1.5">
                        <Search size={11} className="text-surface-200/30" />
                        <input
                            type="text"
                            value={searchQuery}
                            onChange={e => { setSearchQuery(e.target.value); setSearchTarget(label === 'From' ? 'from' : 'to'); }}
                            className="flex-1 bg-transparent text-xs text-surface-100 outline-none placeholder:text-surface-200/20"
                            placeholder="Search tokens..."
                            autoFocus
                        />
                        {searching && <Loader2 size={10} className="animate-spin text-surface-200/30" />}
                    </div>
                </div>
                {/* Token list — wallet tokens with balance + logo */}
                {list.map(({ sym, icon, isFav: f, walletBalance, walletLogoUrl, logoUrl: entryLogo }) => {
                    const logo = walletLogoUrl || entryLogo || tokens[sym]?.logoUrl || '';
                    return (
                    <button
                        key={sym}
                        onClick={() => { onChange(sym); setOpen(false); setSearchQuery(''); }}
                        className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm transition-all ${
                            sym === value ? 'bg-brand-500/15 text-brand-400 font-bold' : 'text-surface-200/70 hover:bg-white/[0.05] hover:text-surface-100'
                        }`}
                    >
                        {f && <Star size={10} className="text-amber-400 fill-amber-400" />}
                        <span className="text-base">
                            {logo ? <img src={logo} alt="" width={18} height={18} className="rounded-full object-cover inline" onError={e => { e.target.style.display = 'none'; }} /> : <TokenIcon token={tokens[sym]} size={18} />}
                        </span>
                        <span className="font-medium flex-1 text-left">{sym}</span>
                        {walletBalance != null && walletBalance > 0 && (
                            <span className="text-[9px] text-surface-200/30 font-mono">{parseFloat(Number(walletBalance).toFixed(4))}</span>
                        )}
                        <button onClick={e => { e.stopPropagation(); toggleFav(sym); }} className="p-0.5 hover:text-amber-400 transition-colors">
                            {isFav(sym) ? <Star size={10} className="text-amber-400 fill-amber-400" /> : <StarOff size={10} className="text-surface-200/20" />}
                        </button>
                    </button>
                    );
                })}
                {/* Search results */}
                {searchResults.length > 0 && (
                    <>
                        <div className="px-3 py-1.5 text-[9px] text-surface-200/20 uppercase border-t border-white/5">{t('dashboard.trading.searchResults', 'Search Results')}</div>
                        {searchResults.map((t, i) => (
                            <button
                                key={i}
                                onClick={() => {
                                    const sym = t.tokenSymbol || '?';
                                    if (!tokens[sym]) {
                                        setCustomTokens(prev => ({ ...prev, [sym]: { addr: t.tokenContractAddress, icon: '🪙', decimals: Number(t.decimals || 18), logoUrl: t.tokenLogoUrl || t.logoUrl || '' } }));
                                    }
                                    onChange(sym);
                                    setOpen(false);
                                    setSearchQuery('');
                                    setSearchResults([]);
                                }}
                                className="w-full flex items-center gap-2.5 px-3 py-2 text-sm text-surface-200/60 hover:bg-white/[0.05] hover:text-surface-100 transition-all"
                            >
                                <span>{t.tokenLogoUrl ? <img src={t.tokenLogoUrl} alt="" width={16} height={16} className="rounded-full inline" /> : '🪙'}</span>
                                <div className="flex-1 text-left">
                                    <span className="font-medium">{t.tokenSymbol || '?'}</span>
                                    <span className="text-[9px] text-surface-200/20 ml-1.5">{t.tokenFullName}</span>
                                </div>
                                <span className="text-[9px] text-surface-200/15 font-mono">{(t.tokenContractAddress || '').slice(0, 6)}...{(t.tokenContractAddress || '').slice(-4)}</span>
                            </button>
                        ))}
                    </>
                )}
            </div>,
            document.body
        ) : null;

        return (
            <div className="relative">
                <label className="text-[9px] text-surface-200/30 uppercase tracking-widest mb-1.5 block font-semibold">{label}</label>
                <button
                    ref={triggerRef}
                    onClick={() => setOpen(!open)}
                    className="flex items-center gap-2.5 px-3.5 py-3 rounded-xl bg-surface-800/80 border border-white/[0.08] hover:border-white/[0.15] text-surface-100 text-sm font-semibold transition-all w-full"
                >
                    <span className="text-lg"><TokenIcon token={tokens[value]} size={22} /></span>
                    <span className="flex-1 text-left font-bold">{value}</span>
                    <ChevronDown size={14} className={`text-surface-200/30 transition-transform ${open ? 'rotate-180' : ''}`} />
                </button>
                {dropdownPanel}
            </div>
        );
    };

    return (
        <div className="glass-card p-5 relative">
            <ConfettiBurst active={showConfetti} />
            <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-brand-500 via-purple-500 to-cyan-500 rounded-t-2xl" />

            <div className="flex items-center gap-2 mb-3">
                <div className="w-8 h-8 rounded-xl bg-brand-500/15 flex items-center justify-center">
                    <ArrowLeftRight size={15} className="text-brand-400" />
                </div>
                <h3 className="text-sm font-bold text-surface-100 flex-1">{t('dashboard.tradingUx.swap', 'Swap')}</h3>
                <button onClick={() => setShowSlippage(!showSlippage)} className={`p-1.5 rounded-lg transition-all ${showSlippage ? 'bg-brand-500/15 text-brand-400' : 'text-surface-200/30 hover:text-surface-200/60'}`}>
                    <Settings size={14} />
                </button>
            </div>

            {/* Single / Batch tab */}
            <div className="flex rounded-lg bg-surface-800/60 p-0.5 mb-4">
                {[['single', `🔄 ${t('dashboard.tradingUx.single', 'Single')}`], ['batch', `🔶 ${t('dashboard.tradingUx.batch', 'Batch')} (${wallets.length})`]].map(([key, label]) => (
                    <button key={key} onClick={() => setSwapMode(key)}
                        className={`flex-1 py-1.5 text-[10px] font-semibold rounded-md transition-all ${swapMode === key ? 'bg-surface-700 text-surface-100 shadow-sm' : 'text-surface-200/30 hover:text-surface-200/50'}`}>
                        {label}
                    </button>
                ))}
            </div>

            {swapMode === 'single' ? (<>
            {/* Slippage panel (#5) */}
            {showSlippage && (
                <div className="mb-4 p-3 rounded-xl bg-surface-900/60 border border-white/[0.06] animate-fadeIn">
                    <p className="text-[9px] text-surface-200/30 uppercase tracking-widest mb-2 font-semibold">{t('dashboard.tradingUx.slippageTolerance', 'Slippage Tolerance')}</p>
                    <div className="flex gap-1.5">
                        {['0.5', '1', '3'].map(v => (
                            <button key={v} onClick={() => setSlippage(v)}
                                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${slippage === v ? 'bg-brand-500/20 text-brand-400 border border-brand-500/30' : 'bg-surface-800/60 text-surface-200/40 border border-white/[0.06] hover:text-surface-200/70'}`}>
                                {v}%
                            </button>
                        ))}
                        <input type="number" value={!['0.5', '1', '3'].includes(slippage) ? slippage : ''} onChange={e => setSlippage(e.target.value || '1')}
                            className="flex-1 bg-surface-800/60 border border-white/[0.06] rounded-lg px-2 py-1.5 text-xs text-surface-100 text-center outline-none placeholder:text-surface-200/20 min-w-0 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                            placeholder={t('dashboard.tradingUx.customPct', 'Custom %')} />
                    </div>
                    {/* #4: Slippage warning */}
                    {Number(slippage) < 0.1 && <p className="text-[9px] text-amber-400 mt-1 flex items-center gap-1"><AlertTriangle size={9} /> {t('dashboard.tradingUx.slippageLow', 'Slippage too low — transaction may fail')}</p>}
                    {Number(slippage) > 5 && <p className="text-[9px] text-red-400 mt-1 flex items-center gap-1"><AlertTriangle size={9} /> {t('dashboard.tradingUx.slippageHigh', 'High slippage — risk of front-running')}</p>}
                </div>
            )}

            {/* Wallet selector */}
            <WalletDropdown wallets={wallets} value={swapWalletId} onChange={setSwapWalletId} accentColor="violet" chainIndex={chainIndex} />

            <div className="space-y-3">
                {/* FROM */}
                <div>
                    <TokenDropdown value={fromSymbol} onChange={setFromSymbol} open={openFrom} setOpen={(v) => { setOpenFrom(v); setOpenTo(false); }} exclude={toSymbol} label="From" />
                    <div className="flex gap-2 mt-1.5">
                        <div className="flex-1 flex items-center bg-surface-800/80 border border-white/[0.08] rounded-xl overflow-hidden">
                            <button onClick={() => adjustAmount(-1)} className="px-3 py-3 text-surface-200/30 hover:text-surface-100 hover:bg-white/[0.06] transition-colors text-lg font-bold border-r border-white/[0.04]">−</button>
                            <input type="number" value={amount} onChange={e => setAmount(e.target.value)}
                                className="flex-1 bg-transparent text-sm text-surface-100 font-bold text-center outline-none py-3 min-w-0 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                placeholder="0" />
                            <button onClick={() => adjustAmount(1)} className="px-3 py-3 text-surface-200/30 hover:text-surface-100 hover:bg-white/[0.06] transition-colors text-lg font-bold border-l border-white/[0.04]">+</button>
                        </div>
                    </div>
                    {/* Quick presets \u2014 U1: use wallet balance */}
                    <div className="flex gap-1 mt-1.5">
                        {[{ label: '25%', val: 0.25 }, { label: '50%', val: 0.5 }, { label: '75%', val: 0.75 }, { label: 'MAX', val: 1 }].map(p => (
                            <button key={p.label} onClick={() => {
                                if (walletBalance != null && walletBalance > 0) {
                                    setAmount(String(+(walletBalance * p.val).toFixed(8)));
                                } else {
                                    const current = Number(amount || 0);
                                    if (current > 0) setAmount(String(+(current * p.val).toFixed(8)));
                                }
                            }}
                                className="flex-1 py-1 rounded-lg text-[9px] font-bold text-surface-200/30 bg-surface-800/40 border border-white/[0.04] hover:text-brand-400 hover:border-brand-500/20 transition-all">
                                {p.label}
                            </button>
                        ))}
                    </div>
                    {/* U1: Show wallet balance + token chips */}
                    {swapWalletId && (
                        <>
                        <div className="flex items-center justify-end mt-1 text-[9px]">
                            {balanceLoading ? (
                                <span className="text-surface-200/20">{t('dashboard.tradingUx.loadingBalance', 'Loading balance...')}</span>
                            ) : walletBalance != null ? (
                                <span className="text-surface-200/30">{t('dashboard.tradingUx.available', 'Available')}: <b className="text-surface-200/60">{walletBalance > 0 ? parseFloat(Number(walletBalance).toFixed(4)) : '0'}</b> {fromSymbol}</span>
                            ) : null}
                        </div>
                        {/* Wallet token chips: show all tokens in wallet for quick select */}
                        {(() => {
                            const wBal = walletTokens;
                            if (!wBal || wBal.length === 0) return null;
                            return (
                                <div className="flex flex-wrap gap-1 mt-1.5">
                                    {wBal.filter(tk => Number(tk.balance || 0) > 0).map((tk, i) => {
                                        const sym = (tk.symbol || tk.tokenSymbol || '?').toUpperCase();
                                        const isActive = sym === fromSymbol.toUpperCase();
                                        const logo = tk.tokenLogoUrl || tk.logoUrl || tk.logo || null;
                                        const bal = parseFloat(Number(tk.balance || 0).toFixed(4));
                                        return (
                                            <button key={i} onClick={() => {
                                                // Auto-register token if not in known/custom tokens
                                                let match = Object.entries(tokens).find(([k]) => k.toUpperCase() === sym);
                                                if (!match) {
                                                    const addr = (tk.tokenContractAddress || tk.address || '').toLowerCase();
                                                    setCustomTokens(prev => ({ ...prev, [sym]: { addr, icon: '🪙', decimals: Number(tk.decimals || 18), logoUrl: logo || '' } }));
                                                    setFromSymbol(sym);
                                                } else {
                                                    setFromSymbol(match[0]);
                                                }
                                            }}
                                                className={`flex items-center gap-1 px-2 py-0.5 rounded-lg text-[9px] border transition-all ${isActive
                                                    ? 'bg-brand-500/15 border-brand-500/25 text-brand-400 font-bold'
                                                    : 'bg-surface-800/40 border-white/[0.04] text-surface-200/40 hover:text-brand-400 hover:border-brand-500/15'}`}
                                            >
                                                {logo ? <img src={logo} alt="" className="w-3 h-3 rounded-full" /> : null}
                                                <span>{sym}</span>
                                                <span className="text-surface-200/20 font-mono">{bal}</span>
                                            </button>
                                        );
                                    })}
                                </div>
                            );
                        })()}
                        </>
                    )}
                </div>

                <div className="flex justify-center">
                    <button onClick={() => { setFromSymbol(toSymbol); setToSymbol(fromSymbol); }}
                        className="w-9 h-9 rounded-full bg-surface-800/80 border border-white/[0.08] flex items-center justify-center hover:bg-brand-500/15 hover:border-brand-500/30 hover:rotate-180 transition-all duration-300 shadow-lg">
                        <ArrowDown size={14} className="text-surface-200/40" />
                    </button>
                </div>

                {/* TO */}
                <TokenDropdown value={toSymbol} onChange={setToSymbol} open={openTo} setOpen={(v) => { setOpenTo(v); setOpenFrom(false); }} exclude={fromSymbol} label="To" />

                {/* #2: Recent pairs */}
                {getRecentPairs().length > 0 && (
                    <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[8px] text-surface-200/20 uppercase tracking-wider">{t('dashboard.tradingUx.recentPairs', 'Recent')}:</span>
                        {getRecentPairs().map(pair => {
                            const [f, to] = pair.split('→');
                            return (<button key={pair} onClick={() => { setFromSymbol(f); setToSymbol(to); }} className="px-2 py-0.5 rounded-md text-[9px] bg-surface-800/50 border border-white/[0.05] text-surface-200/40 hover:text-brand-400 hover:border-brand-500/20 transition-all">{pair}</button>);
                        })}
                    </div>
                )}

                <button onClick={getQuote} disabled={loading}
                    className="w-full flex items-center justify-center gap-2 py-3.5 rounded-xl bg-gradient-to-r from-brand-500 to-purple-500 text-white text-sm font-bold shadow-lg shadow-brand-500/25 hover:shadow-brand-500/40 hover:scale-[1.02] active:scale-95 transition-all duration-200 disabled:opacity-50">
                    {loading ? <Loader2 size={16} className="animate-spin" /> : <Zap size={16} />}
                    {t('dashboard.tradingUx.getQuote', 'Get Quote')}
                </button>
                {/* #7: Keyboard shortcut hint */}
                <p className="text-[8px] text-surface-200/15 text-center">{t('dashboard.tradingUx.kbdQuote', 'Press Enter to Get Quote')}</p>

                {error && <p className="text-xs text-red-400 text-center bg-red-500/10 rounded-lg py-2 border border-red-500/20">{error}</p>}

                {/* Quote result with animation (#12) */}
                {toAmount !== null && (
                    <div className="bg-surface-900/60 rounded-xl p-4 border border-white/[0.06] space-y-2.5 animate-fadeIn">
                        <div className="flex justify-between text-xs">
                            <span className="text-surface-200/40 font-medium">{t('dashboard.tradingUx.youGet', 'You Get')}</span>
                            <div className="flex items-center gap-2">
                                <span className="text-surface-100 font-bold text-sm">
                                    <CountUp value={toAmount} decimals={6} /> {routerResult?.toTokenSymbol || toSymbol}
                                </span>
                                {/* U2: Auto-refresh countdown */}
                                {quoteCountdown > 0 && (
                                    <span className="text-[9px] text-surface-200/25 flex items-center gap-1" title="Auto-refresh">
                                        <RefreshCw size={9} className="animate-spin" style={{ animationDuration: '3s' }} />
                                        {quoteCountdown}s
                                    </span>
                                )}
                            </div>
                        </div>
                        {priceImpact && (
                            <div className="flex justify-between text-xs">
                                <span className="text-surface-200/40 font-medium">{t('dashboard.tradingUx.priceImpact', 'Price Impact')}</span>
                                <div className="flex items-center gap-1.5">
                                    <span className={`font-semibold ${Number(priceImpact) <= 1 ? 'text-emerald-400' : Number(priceImpact) <= 3 ? 'text-amber-400' : 'text-red-400'}`}>{Number(priceImpact).toFixed(2)}%</span>
                                    <span className={`text-[8px] ${Number(priceImpact) <= 1 ? 'text-emerald-400/50' : Number(priceImpact) <= 3 ? 'text-amber-400/50' : 'text-red-400/50'}`}>
                                        {Number(priceImpact) <= 1 ? t('dashboard.tradingUx.priceImpactLow', 'Low') : Number(priceImpact) <= 3 ? t('dashboard.tradingUx.priceImpactMed', 'Moderate') : t('dashboard.tradingUx.priceImpactHigh', 'High!')}
                                    </span>
                                </div>
                            </div>
                        )}
                        {/* Gas estimate (#10) */}
                        {gasEstimate && (
                            <div className="flex justify-between text-xs">
                                <span className="text-surface-200/40 font-medium">{t('dashboard.tradingUx.estGas', 'Est. Gas')}</span>
                                <span className="text-surface-200/50">{Number(gasEstimate) > 1e6 ? `${(Number(gasEstimate) * 1e-9).toFixed(4)} Gwei` : gasEstimate}</span>
                            </div>
                        )}
                        <div className="flex justify-between text-xs">
                            <span className="text-surface-200/40 font-medium">{t('dashboard.tradingUx.slippage', 'Slippage')}</span>
                            <span className="text-surface-200/50">{slippage}%</span>
                        </div>

                        {/* Route comparison (#6) */}
                        {dexRoutes.length > 0 && (
                            <div className="mt-2 pt-2 border-t border-white/[0.04]">
                                <p className="text-[9px] text-surface-200/25 uppercase tracking-widest mb-1.5 font-semibold">{t('dashboard.tradingUx.dexRoutes', 'DEX Routes')}</p>
                                {dexRoutes.slice(0, 4).map((r, i) => {
                                    const receiveAmt = Number(r.receiveAmount || 0) / Math.pow(10, Number(routerResult?.toToken?.decimal || 18));
                                    return (
                                        <div key={i} className="flex justify-between text-[10px] py-0.5">
                                            <span className={`font-medium ${i === 0 ? 'text-emerald-400' : 'text-surface-200/40'}`}>
                                                {i === 0 && '★ '}{r.dexName}
                                            </span>
                                            <span className="text-surface-200/50">{receiveAmt.toLocaleString('en-US', { maximumFractionDigits: 6 })}</span>
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        {/* Execute Swap Button */}
                        <ExecuteSwapButton execution={execution}
                            chainIndex={chainIndex}
                            fromTokenAddress={tokens[fromSymbol]?.addr}
                            toTokenAddress={tokens[toSymbol]?.addr}
                            amount={amount}
                            slippage={slippage}
                            wallets={wallets}
                            selectedWallet={wallets.find(w => String(w.id) === String(swapWalletId)) || null}
                            showToast={showToast}
                            fromSymbol={fromSymbol}
                            toSymbol={routerResult?.toTokenSymbol || toSymbol}
                            expectedOutput={toAmount}
                            hasPinCode={hasPinCode}
                        />
                    </div>
                )}
            </div>
            </>) : (
            /* ═══ Batch Swap Mode ═══ */
            <div className="space-y-3">
                {/* Token pair — with logos (P1) */}
                <div className="grid grid-cols-2 gap-2">
                    <div>
                        <label className="text-[9px] text-surface-200/25 mb-0.5 block">{t('dashboard.tradingUx.from', 'FROM')}</label>
                        <div className="flex flex-wrap gap-1">
                            {(walletTokens.length > 0
                                ? walletTokens.filter(wt => Number(wt.balance || 0) > 0).map(wt => {
                                    const sym = (wt.symbol || wt.tokenSymbol || '?').toUpperCase();
                                    const logo = wt.logoUrl || tokens[sym]?.logoUrl || '';
                                    return (
                                        <button key={sym} onClick={() => setFromSymbol(sym)}
                                            className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-medium transition-all ${fromSymbol === sym ? 'bg-orange-500/20 text-orange-300 border border-orange-500/30' : 'bg-surface-800/60 text-surface-200/50 border border-white/[0.06] hover:border-white/[0.12]'}`}>
                                            {logo ? <img src={logo} alt="" width={12} height={12} className="rounded-full" onError={e => { e.target.style.display = 'none'; }} /> : <span>{tokens[sym]?.icon || '🪙'}</span>}
                                            {sym}
                                        </button>
                                    );
                                })
                                : Object.keys(tokens).map(s => (
                                    <button key={s} onClick={() => setFromSymbol(s)}
                                        className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-medium transition-all ${fromSymbol === s ? 'bg-orange-500/20 text-orange-300 border border-orange-500/30' : 'bg-surface-800/60 text-surface-200/50 border border-white/[0.06] hover:border-white/[0.12]'}`}>
                                        {tokens[s]?.logoUrl ? <img src={tokens[s].logoUrl} alt="" width={12} height={12} className="rounded-full" onError={e => { e.target.style.display = 'none'; }} /> : <span>{tokens[s]?.icon || '🪙'}</span>}
                                        {s}
                                    </button>
                                ))
                            )}
                        </div>
                    </div>
                    <div>
                        <label className="text-[9px] text-surface-200/25 mb-0.5 block">{t('dashboard.tradingUx.to', 'TO')}</label>
                        <div className="flex flex-wrap gap-1">
                            {(walletTokens.length > 0
                                ? [...walletTokens.filter(wt => Number(wt.balance || 0) > 0), ...Object.entries(tokens).filter(([sym]) => !walletTokens.some(wt => (wt.symbol || '').toUpperCase() === sym)).map(([sym, info]) => ({ symbol: sym, logoUrl: info.logoUrl }))]
                                    .filter(wt => (wt.symbol || wt.tokenSymbol || '?').toUpperCase() !== fromSymbol)
                                    .map((wt, i) => {
                                        const sym = (wt.symbol || wt.tokenSymbol || '?').toUpperCase();
                                        const logo = wt.logoUrl || tokens[sym]?.logoUrl || '';
                                        return (
                                            <button key={`${sym}-${i}`} onClick={() => setToSymbol(sym)}
                                                className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-medium transition-all ${toSymbol === sym ? 'bg-orange-500/20 text-orange-300 border border-orange-500/30' : 'bg-surface-800/60 text-surface-200/50 border border-white/[0.06] hover:border-white/[0.12]'}`}>
                                                {logo ? <img src={logo} alt="" width={12} height={12} className="rounded-full" onError={e => { e.target.style.display = 'none'; }} /> : <span>{tokens[sym]?.icon || '🪙'}</span>}
                                                {sym}
                                            </button>
                                        );
                                    })
                                : Object.keys(tokens).filter(s => s !== fromSymbol).map(s => (
                                    <button key={s} onClick={() => setToSymbol(s)}
                                        className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-medium transition-all ${toSymbol === s ? 'bg-orange-500/20 text-orange-300 border border-orange-500/30' : 'bg-surface-800/60 text-surface-200/50 border border-white/[0.06] hover:border-white/[0.12]'}`}>
                                        {tokens[s]?.logoUrl ? <img src={tokens[s].logoUrl} alt="" width={12} height={12} className="rounded-full" onError={e => { e.target.style.display = 'none'; }} /> : <span>{tokens[s]?.icon || '🪙'}</span>}
                                        {s}
                                    </button>
                                ))
                            )}
                        </div>
                    </div>
                </div>
                {/* Amount + Slippage (P7 i18n) */}
                <div className="flex gap-2 items-end">
                    <div className="flex-1">
                        <div className="flex items-center justify-between mb-0.5">
                            <label className="text-[9px] text-surface-200/25">{t('dashboard.tradingUx.amountPerWallet', 'Amount per wallet')}</label>
                            <button onClick={() => setBatchSameAmount(!batchSameAmount)} className="text-[8px] text-brand-400 hover:text-brand-300">
                                {batchSameAmount ? t('dashboard.tradingUx.customEach', 'Custom each ↗') : t('dashboard.tradingUx.sameForAll', 'Same for all ↗')}
                            </button>
                        </div>
                        {batchSameAmount && (
                            <input type="number" value={batchAmount} onChange={e => setBatchAmount(e.target.value)}
                                className="w-full bg-surface-800/80 border border-white/[0.08] rounded-lg px-2 py-1.5 text-xs text-surface-100 outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" placeholder={t('dashboard.tradingUx.amount', 'Amount')} />
                        )}
                    </div>
                    <div className="w-16">
                        <label className="text-[9px] text-surface-200/25 mb-0.5 block">{t('dashboard.tradingUx.slipPct', 'Slip %')}</label>
                        <input type="number" value={slippage} onChange={e => setSlippage(e.target.value)}
                            className="w-full bg-surface-800/80 border border-white/[0.08] rounded-lg px-2 py-1.5 text-xs text-surface-100 text-center outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" />
                    </div>
                </div>
                {/* Wallet checkboxes with balance (P2) */}
                <div>
                    <div className="flex items-center justify-between mb-1">
                        <span className="text-[9px] text-surface-200/25">{t('dashboard.tradingUx.selectWallets', 'Select wallets')} ({batchSelectedCount}/{wallets.length})</span>
                        <button onClick={batchSelectAll} className="text-[8px] text-brand-400 hover:text-brand-300">
                            {wallets.every(w => batchSelectedWallets[w.id]) ? t('dashboard.tradingUx.deselectAll', 'Deselect All') : t('dashboard.tradingUx.selectAll', 'Select All')}
                        </button>
                    </div>
                    <div className="space-y-0.5 max-h-[140px] overflow-y-auto">
                        {wallets.map(w => {
                            const wb = batchWalletBalances[w.id];
                            return (
                            <label key={w.id} className={`flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs cursor-pointer border transition-colors ${batchSelectedWallets[w.id] ? 'bg-orange-500/10 border-orange-500/20 text-surface-100' : 'bg-surface-800/40 border-white/[0.04] text-surface-200/40 hover:border-white/[0.08]'}`}>
                                <input type="checkbox" checked={!!batchSelectedWallets[w.id]} onChange={() => setBatchSelectedWallets(p => ({ ...p, [w.id]: !p[w.id] }))} className="w-3 h-3 rounded accent-orange-500" />
                                <Wallet size={10} className={batchSelectedWallets[w.id] ? 'text-orange-400' : 'text-surface-200/20'} />
                                <span className="flex-1 truncate">{w.walletName || `Wallet ${w.id}`}</span>
                                {/* Per-wallet balance overview */}
                                {wb !== undefined && (
                                    <span className={`text-[8px] font-mono ${Number(wb?.balance || 0) > 0 ? 'text-surface-200/30' : 'text-red-400/60 font-medium'}`}>
                                        {Number(wb?.balance || 0) > 0 ? `${parseFloat(Number(wb.balance).toFixed(4))} ${fromSymbol}` : t('dashboard.tradingUx.noTokenBalance', '0 Bal ⚠️')}
                                    </span>
                                )}
                                <span className="text-[9px] font-mono text-surface-200/20">{w.address?.slice(0, 6)}...{w.address?.slice(-4)}</span>
                                {!batchSameAmount && batchSelectedWallets[w.id] && (
                                    <div className="relative">
                                    <input type="number" value={batchAmounts[w.id] || ''} onChange={e => setBatchAmounts(p => ({ ...p, [w.id]: e.target.value }))}
                                        placeholder={batchAmount} onClick={e => e.stopPropagation()}
                                        className={`w-16 bg-surface-800/80 border rounded px-1 py-0.5 text-[10px] text-surface-100 text-center outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${Number(batchAmounts[w.id] || batchAmount || 0) > Number(wb?.balance || 0) ? 'border-red-500/40 bg-red-500/10' : 'border-white/[0.08]'}`} />
                                    {Number(batchAmounts[w.id] || batchAmount || 0) > Number(wb?.balance || 0) && (
                                        <div className="absolute -top-[14px] left-1/2 -translate-x-1/2 whitespace-nowrap text-[7px] text-red-400 bg-red-500/10 px-1 rounded border border-red-500/20">{t('dashboard.tradingUx.insufficientFunds', 'Insufficient')}</div>
                                    )}
                                    </div>
                                )}
                            </label>
                            );
                        })}
                    </div>
                </div>

                {/* ═══ Get Quote Button ═══ */}
                <button onClick={getBatchQuote} disabled={batchQuoteLoading || batchSelectedCount === 0 || !batchAmount}
                    className="w-full flex items-center justify-center gap-2 py-3 rounded-xl bg-gradient-to-r from-brand-500 to-purple-500 text-white text-sm font-bold shadow-lg shadow-brand-500/25 hover:shadow-brand-500/40 hover:scale-[1.02] active:scale-95 transition-all duration-200 disabled:opacity-40 disabled:cursor-not-allowed">
                    {batchQuoteLoading ? <Loader2 size={16} className="animate-spin" /> : <Zap size={16} />}
                    {t('dashboard.tradingUx.getQuote', 'Get Quote')} — {batchSelectedCount} {t('dashboard.tradingUx.wallets', 'wallets')}
                </button>

                {batchQuoteError && <p className="text-xs text-red-400 text-center bg-red-500/10 rounded-lg py-2 border border-red-500/20">{batchQuoteError}</p>}

                {/* ═══ Quote Result Display ═══ */}
                {(() => {
                    if (!batchQuote) return null;
                    const bqRouter = batchQuote?.routerResult || batchQuote;
                    const bqToAmount = Number(bqRouter?.toTokenAmount || 0) / Math.pow(10, Number(bqRouter?.toToken?.decimal || 18));
                    const bqPriceImpact = bqRouter?.priceImpactPercentage || bqRouter?.priceImpactPercent;
                    const bqGas = bqRouter?.estimateGasFee || batchQuote?.estimateGasFee;
                    const bqDexRoutes = bqRouter?.quoteCompareList || batchQuote?.quoteCompareList || bqRouter?.dexRouterList || [];
                    const totalEstOutput = batchSameAmount ? bqToAmount * batchSelectedCount : bqToAmount;
                    if (bqToAmount <= 0) return null;
                    return (
                        <div className="bg-surface-900/60 rounded-xl p-4 border border-white/[0.06] space-y-2.5 animate-fadeIn">
                            <div className="flex justify-between text-xs">
                                <span className="text-surface-200/40 font-medium">{t('dashboard.tradingUx.youGet', 'You Get')} / {t('dashboard.tradingUx.wallet', 'wallet')}</span>
                                <span className="text-surface-100 font-bold text-sm"><CountUp value={bqToAmount} decimals={6} /> {bqRouter?.toTokenSymbol || bqRouter?.toToken?.tokenSymbol || toSymbol}</span>
                            </div>
                            {batchSameAmount && batchSelectedCount > 1 && (
                                <div className="flex justify-between text-xs">
                                    <span className="text-surface-200/40 font-medium">🔢 {t('dashboard.tradingUx.totalEstOutput', 'Total est. output')} (×{batchSelectedCount})</span>
                                    <span className="text-emerald-400 font-bold text-sm"><CountUp value={totalEstOutput} decimals={6} /> {bqRouter?.toTokenSymbol || bqRouter?.toToken?.tokenSymbol || toSymbol}</span>
                                </div>
                            )}
                            <div className="flex justify-between text-xs">
                                <span className="text-surface-200/40 font-medium">{t('dashboard.tradingUx.rate', 'Rate')}</span>
                                <span className="text-surface-200/50">1 {fromSymbol} ≈ {(bqToAmount / Number(batchAmount || 1)).toFixed(6)} {bqRouter?.toTokenSymbol || toSymbol}</span>
                            </div>
                            {bqPriceImpact && (
                                <div className="flex justify-between text-xs">
                                    <span className="text-surface-200/40 font-medium">{t('dashboard.tradingUx.priceImpact', 'Price Impact')}</span>
                                    <div className="flex items-center gap-1.5">
                                        <span className={`font-semibold ${Number(bqPriceImpact) <= 1 ? 'text-emerald-400' : Number(bqPriceImpact) <= 3 ? 'text-amber-400' : 'text-red-400'}`}>{Number(bqPriceImpact).toFixed(2)}%</span>
                                        <span className={`text-[8px] ${Number(bqPriceImpact) <= 1 ? 'text-emerald-400/50' : Number(bqPriceImpact) <= 3 ? 'text-amber-400/50' : 'text-red-400/50'}`}>
                                            {Number(bqPriceImpact) <= 1 ? t('dashboard.tradingUx.priceImpactLow', 'Low') : Number(bqPriceImpact) <= 3 ? t('dashboard.tradingUx.priceImpactMed', 'Moderate') : t('dashboard.tradingUx.priceImpactHigh', 'High!')}
                                        </span>
                                    </div>
                                </div>
                            )}
                            {bqGas && (
                                <div className="flex justify-between text-xs">
                                    <span className="text-surface-200/40 font-medium">{t('dashboard.tradingUx.estGas', 'Est. Gas')}</span>
                                    <span className="text-surface-200/50">{Number(bqGas) > 1e6 ? `${(Number(bqGas) * 1e-9).toFixed(4)} Gwei` : bqGas}</span>
                                </div>
                            )}
                            <div className="flex justify-between text-xs">
                                <span className="text-surface-200/40 font-medium">{t('dashboard.tradingUx.slippage', 'Slippage')}</span>
                                <span className="text-surface-200/50">{slippage}%</span>
                            </div>
                            {bqDexRoutes.length > 0 && (
                                <div className="mt-2 pt-2 border-t border-white/[0.04]">
                                    <p className="text-[9px] text-surface-200/25 uppercase tracking-widest mb-1.5 font-semibold">{t('dashboard.tradingUx.dexRoutes', 'DEX Routes')}</p>
                                    {bqDexRoutes.slice(0, 4).map((r, i) => {
                                        const receiveAmt = Number(r.receiveAmount || 0) / Math.pow(10, Number(bqRouter?.toToken?.decimal || 18));
                                        return (
                                            <div key={i} className="flex justify-between text-[10px] py-0.5">
                                                <span className={`font-medium ${i === 0 ? 'text-emerald-400' : 'text-surface-200/40'}`}>
                                                    {i === 0 && '★ '}{r.dexName}
                                                </span>
                                                <span className="text-surface-200/50">{receiveAmt.toLocaleString('en-US', { maximumFractionDigits: 6 })}</span>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    );
                })()}

                {/* Confirmation dialog (P3) */}
                {batchShowConfirm ? (
                    <div className="space-y-2 animate-fadeIn bg-surface-900/60 rounded-xl p-3 border border-white/[0.06]">
                        <p className="text-[10px] text-amber-400 flex items-center gap-1 font-semibold"><AlertTriangle size={11} /> {t('dashboard.tradingUx.confirmBatchSwap', 'Confirm batch swap:')}</p>
                        <div className="space-y-1 text-[10px]">
                            <div className="flex justify-between"><span className="text-surface-200/40">{t('dashboard.tradingUx.pair', 'Pair')}</span><span className="text-surface-100 font-bold">{fromSymbol} → {toSymbol}</span></div>
                            <div className="flex justify-between"><span className="text-surface-200/40">{t('dashboard.tradingUx.wallets', 'Wallets')}</span><span className="text-surface-100">{batchSelectedCount}</span></div>
                            <div className="flex justify-between"><span className="text-surface-200/40">{t('dashboard.tradingUx.amountEach', 'Amount each')}</span><span className="text-surface-100">{batchSameAmount ? `${batchAmount} ${fromSymbol}` : t('dashboard.tradingUx.custom', 'Custom')}</span></div>
                            <div className="flex justify-between"><span className="text-surface-200/40">{t('dashboard.tradingUx.totalAmount', 'Total')}</span><span className="text-surface-100 font-bold">{batchSameAmount ? `${(Number(batchAmount) * batchSelectedCount).toFixed(4)} ${fromSymbol}` : t('dashboard.tradingUx.varies', 'Varies')}</span></div>
                            <div className="flex justify-between"><span className="text-surface-200/40">{t('dashboard.tradingUx.slipPct', 'Slippage')}</span><span className="text-surface-100">{slippage}%</span></div>
                        </div>
                        <div className="flex gap-2 mt-2">
                            <button onClick={() => setBatchShowConfirm(false)} className="flex-1 py-2 rounded-lg bg-surface-800/60 border border-white/[0.08] text-xs text-surface-200/50 hover:text-surface-100 transition-colors">{t('dashboard.common.cancel', 'Cancel')}</button>
                            <button onClick={handleBatchSwap} disabled={!execution || batchExecuting}
                                className="flex-1 py-2 rounded-lg bg-gradient-to-r from-orange-500 to-amber-500 text-white text-xs font-bold hover:shadow-orange-500/25 transition-all disabled:opacity-40">
                                {batchExecuting ? <Loader2 size={12} className="animate-spin mx-auto" /> : `✅ ${t('dashboard.tradingUx.confirmExecute', 'Confirm Execute')}`}
                            </button>
                        </div>
                    </div>
                ) : (
                    <button onClick={() => setBatchShowConfirm(true)} disabled={!execution || batchExecuting || batchSelectedCount === 0 || !batchAmount || !batchQuote}
                        className="w-full py-2.5 rounded-xl text-xs font-bold bg-gradient-to-r from-orange-500 to-amber-500 text-white hover:shadow-lg hover:shadow-orange-500/20 disabled:opacity-30 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-1.5">
                        <Zap size={12} /> {t('dashboard.tradingUx.batchSwap', 'Batch Swap')} ({batchSelectedCount} {t('dashboard.tradingUx.wallets', 'wallets')})
                    </button>
                )}

                {/* Progress bar (P4) */}
                {batchExecuting && batchProgress.total > 0 && (
                    <div>
                        <div className="flex justify-between text-[9px] text-surface-200/30 mb-0.5">
                            <span>{t('dashboard.tradingUx.swapping', 'Swapping')}...</span>
                            <span>{batchProgress.done}/{batchProgress.total}</span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-surface-800/60 overflow-hidden">
                            <div className="h-full bg-gradient-to-r from-orange-500 to-amber-500 rounded-full transition-all duration-300" style={{ width: `${(batchProgress.done / batchProgress.total) * 100}%` }} />
                        </div>
                    </div>
                )}

                {/* Results */}
                {batchResults.length > 0 && (
                    <div className="space-y-1">
                        <p className="text-[9px] text-surface-200/30 font-semibold">{t('dashboard.tradingUx.results', 'Results')}: {batchResults.filter(r => r.txHash).length}/{batchResults.length} ✓</p>
                        {batchResults.map((r, i) => (
                            <div key={i} className={`flex items-center gap-2 px-2 py-1.5 rounded-lg text-[10px] ${r.txHash ? 'bg-emerald-500/10 border border-emerald-500/15' : 'bg-red-500/10 border border-red-500/15'}`}>
                                {r.txHash ? <Check size={10} className="text-emerald-400" /> : <AlertTriangle size={10} className="text-red-400" />}
                                <span className="flex-1 truncate text-surface-100">{r.walletName || `Wallet ${r.walletId}`}</span>
                                {r.amount && <span className="text-[8px] text-surface-200/30 font-mono">{r.amount} {fromSymbol}</span>}
                                {r.txHash ? (
                                    <a href={getExplorerTxUrl(chainIndex, r.txHash)} target="_blank" rel="noopener"
                                        className="text-brand-400 font-mono hover:text-brand-300">{r.txHash.slice(0, 10)}... <ExternalLink size={9} className="inline" /></a>
                                ) : <span className="text-red-400 truncate max-w-[150px]">{r.error}</span>}
                            </div>
                        ))}
                    </div>
                )}
            </div>
            )}
        </div>
    );
}

function ExecuteSwapButton({ execution, chainIndex, fromTokenAddress, toTokenAddress, amount, slippage, wallets: sharedWallets = [], selectedWallet: sharedSelectedWallet = null, showToast, fromSymbol = '', toSymbol = '', expectedOutput = null, hasPinCode = false }) {
    const { t } = useTranslation();
    const [executing, setExecuting] = useState(false);
    const [result, setResult] = useState(null);
    const [showConfirm, setShowConfirm] = useState(false);
    const selectedWallet = sharedSelectedWallet;

    const handleExecute = async () => {
        if (!selectedWallet) return;
        const pin = requestActionPin(t, hasPinCode);
        if (pin === null) return;
        setExecuting(true);
        setResult(null);
        try {
            const res = await api.executeSwap({
                walletId: selectedWallet.id, chainIndex, fromTokenAddress, toTokenAddress, amount, slippage, pin
            });
            setResult({ success: true, txHash: res.txHash });
            if (showToast) showToast(t('dashboard.tradingUx.toastSwapOk', 'Swap Successful!') + ` ${amount} ${fromSymbol} → ${toSymbol}`, true, res.txHash, getExplorerTxUrl(chainIndex, res.txHash));
        } catch (err) {
            setResult({ success: false, error: err.message });
            if (showToast) showToast(t('dashboard.tradingUx.toastSwapFail', 'Swap Failed') + `: ${err.message}`, false);
        }
        setExecuting(false);
        setShowConfirm(false);
    };

    if (!sharedWallets.length) return (
        <a href="#/wallets" className="mt-2 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-400 text-[10px] font-semibold hover:bg-amber-500/15 transition-colors">
            <Wallet size={11} /> {t('dashboard.trading.createWalletPrompt', 'Create a wallet to execute swaps')} →
        </a>
    );

    return (
        <div className="mt-3 pt-3 border-t border-white/[0.04]">
            {result && (
                <div className={`mb-2 px-3 py-2 rounded-lg text-xs ${result.success ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' : 'bg-red-500/10 text-red-400 border border-red-500/20'}`}>
                    {result.success ? (
                        <span>✅ TX: <a href={getExplorerTxUrl(chainIndex, result.txHash)} target="_blank" rel="noopener" className="underline">{result.txHash?.slice(0, 12)}...</a></span>
                    ) : <span>❌ {result.error}</span>}
                </div>
            )}
            {showConfirm ? (
                <div className="space-y-2 animate-fadeIn">
                    <p className="text-[10px] text-amber-400 flex items-center gap-1"><AlertTriangle size={11} /> {t('dashboard.tradingUx.confirmSwapDetails', 'Confirm swap details')}</p>
                    {/* Swap summary: FROM → TO with full precision */}
                    <div className="bg-surface-800/60 rounded-lg border border-white/[0.06] p-2.5 space-y-1.5">
                        <div className="flex justify-between text-[10px]">
                            <span className="text-surface-200/40">{t('dashboard.tradingUx.from', 'From')}</span>
                            <span className="text-surface-100 font-mono font-bold">{amount} {fromSymbol}</span>
                        </div>
                        <div className="flex justify-between text-[10px]">
                            <span className="text-surface-200/40">{t('dashboard.tradingUx.to', 'To')}</span>
                            <span className="text-emerald-400 font-mono font-bold">{expectedOutput != null ? String(expectedOutput) : '—'} {toSymbol}</span>
                        </div>
                        {expectedOutput > 0 && Number(amount) > 0 && (
                            <div className="flex justify-between text-[10px]">
                                <span className="text-surface-200/40">{t('dashboard.tradingUx.rate', 'Rate')}</span>
                                <span className="text-surface-200/50 font-mono">1 {fromSymbol} = {String(expectedOutput / Number(amount))} {toSymbol}</span>
                            </div>
                        )}
                        <div className="flex justify-between text-[10px]">
                            <span className="text-surface-200/40">{t('dashboard.tradingUx.slippage', 'Slippage')}</span>
                            <span className="text-surface-200/50">{slippage}%</span>
                        </div>
                    </div>
                    <div className="flex items-center gap-2 px-2 py-1.5 rounded-lg bg-surface-800/60 border border-white/[0.06]">
                        <Wallet size={11} className="text-violet-400" />
                        <span className="text-[10px] text-surface-100 font-mono flex-1">{selectedWallet?.walletName || selectedWallet?.address?.slice(0, 10) + '...' + selectedWallet?.address?.slice(-6)}</span>
                    </div>
                    <div className="flex gap-2">
                        <button onClick={() => setShowConfirm(false)} className="flex-1 py-2 rounded-lg bg-surface-800/60 border border-white/[0.08] text-xs text-surface-200/50 hover:text-surface-100 transition-colors">{t('dashboard.common.cancel', 'Cancel')}</button>
                        <button onClick={handleExecute} disabled={!execution || executing}
                            className="flex-1 py-2 rounded-lg bg-gradient-to-r from-emerald-500 to-teal-500 text-white text-xs font-bold hover:shadow-emerald-500/25 transition-all disabled:opacity-40">
                            {executing ? <Loader2 size={12} className="animate-spin mx-auto" /> : `✅ ${t('dashboard.tradingUx.confirmSwap', 'Confirm Swap')}`}
                        </button>
                    </div>
                </div>
            ) : (
                <button disabled={!execution} onClick={() => setShowConfirm(true)}
                    className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-white text-xs font-bold shadow-lg hover:shadow-emerald-500/25 hover:scale-[1.01] active:scale-95 transition-all flex items-center justify-center gap-2">
                    <Send size={13} /> {t('dashboard.trading.executeSwap', 'Execute Swap')}
                </button>
            )}
        </div>
    );
}
