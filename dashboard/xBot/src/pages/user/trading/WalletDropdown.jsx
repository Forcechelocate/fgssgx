import { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import api from '@/api/client';
import { Loader2, ChevronDown, Wallet } from 'lucide-react';

export default function WalletDropdown({ wallets = [], value, onChange, accentColor = 'violet', chainIndex = '196' }) {
    const { t } = useTranslation();
    const [open, setOpen] = useState(false);
    const [balances, setBalances] = useState({}); // { [walletId]: { totalValue, tokens } }
    const [loadingBal, setLoadingBal] = useState({});
    const [showTokens, setShowTokens] = useState(false);
    const triggerRef = useRef(null);
    const panelRef = useRef(null);
    const [pos, setPos] = useState({ top: 0, left: 0, width: 0 });

    const selected = wallets.find(w => String(w.id) === String(value)) || null;
    const colorMap = { violet: 'text-violet-400', cyan: 'text-cyan-400', brand: 'text-brand-400' };
    const bgMap = { violet: 'bg-violet-500/15', cyan: 'bg-cyan-500/15', brand: 'bg-brand-500/15' };
    const accentText = colorMap[accentColor] || colorMap.violet;
    const accentBg = bgMap[accentColor] || bgMap.violet;

    // Use refs to avoid stale closures in fetchBalance
    const balancesRef = useRef(balances);
    balancesRef.current = balances;
    const loadingRef = useRef(loadingBal);
    loadingRef.current = loadingBal;

    // Reset cache when chainIndex changes
    const prevChain = useRef(chainIndex);
    useEffect(() => {
        if (prevChain.current !== chainIndex) {
            setBalances({}); setLoadingBal({});
            prevChain.current = chainIndex;
        }
    }, [chainIndex]);

    // Fetch balance for a wallet
    const fetchBalance = useCallback(async (wId) => {
        if (balancesRef.current[wId] || loadingRef.current[wId]) return;
        setLoadingBal(p => ({ ...p, [wId]: true }));
        try {
            const res = await api.getWalletBalance(wId);
            setBalances(p => ({ ...p, [wId]: { totalValue: res.totalValue || '0', tokens: res.tokens || [] } }));
        } catch { setBalances(p => ({ ...p, [wId]: { totalValue: '0', tokens: [] } })); }
        setLoadingBal(p => ({ ...p, [wId]: false }));
    }, []);

    // Fetch balance for selected wallet
    useEffect(() => { if (value) fetchBalance(value); }, [value, chainIndex, fetchBalance]);

    // Fetch all wallet balances when dropdown opens
    useEffect(() => { if (open) wallets.forEach(w => fetchBalance(w.id)); }, [open, fetchBalance]);

    // Position dropdown + reposition on scroll/resize
    const updatePos = useCallback(() => {
        if (triggerRef.current) {
            const rect = triggerRef.current.getBoundingClientRect();
            setPos({ top: rect.bottom + 4, left: rect.left, width: rect.width });
        }
    }, []);
    useEffect(() => {
        if (!open) return;
        updatePos();
        window.addEventListener('scroll', updatePos, true);
        window.addEventListener('resize', updatePos);
        return () => { window.removeEventListener('scroll', updatePos, true); window.removeEventListener('resize', updatePos); };
    }, [open, updatePos]);

    // Close on outside click
    useEffect(() => {
        if (!open) return;
        const handler = (e) => {
            if (triggerRef.current?.contains(e.target)) return;
            if (panelRef.current?.contains(e.target)) return;
            setOpen(false);
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [open]);

    const formatUsd = (v) => {
        const n = Number(v);
        if (isNaN(n) || n === 0) return '$0.00';
        if (n < 0.01) return `$${n.toFixed(6)}`;
        if (n < 1) return `$${n.toFixed(4)}`;
        if (n < 1000) return `$${n.toFixed(2)}`;
        return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    };
    const formatQty = (v) => {
        const n = Number(v);
        if (isNaN(n) || n === 0) return '0';
        if (n < 0.0001) return n.toFixed(8);
        if (n < 1) return n.toFixed(6);
        if (n < 1000) return n.toFixed(4);
        return n.toLocaleString('en-US', { maximumFractionDigits: 4 });
    };

    const selectedBal = selected ? balances[selected.id] : null;

    const dropdownPanel = open ? createPortal(
        <div
            ref={panelRef}
            className="fixed z-[9999] bg-surface-800/95 backdrop-blur-xl border border-white/[0.1] rounded-xl shadow-2xl shadow-black/50 overflow-hidden animate-fadeIn"
            style={{ top: pos.top, left: pos.left, width: Math.max(pos.width, 280) }}
        >
            <div className="px-3 py-2 border-b border-white/5">
                <p className="text-[9px] text-surface-200/30 uppercase tracking-widest font-semibold">{t('dashboard.trading.selectWallet', 'Select Wallet')}</p>
            </div>
            <div className="max-h-[220px] overflow-y-auto">
                {wallets.map(w => {
                    const wb = balances[w.id];
                    const isSelected = String(w.id) === String(value);
                    return (
                        <button
                            key={w.id}
                            onClick={() => { onChange(String(w.id)); setOpen(false); }}
                            className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-left transition-all ${isSelected ? `${accentBg} ${accentText} font-bold` : 'text-surface-200/70 hover:bg-white/[0.05] hover:text-surface-100'}`}
                        >
                            <div className={`w-7 h-7 rounded-lg ${isSelected ? accentBg : 'bg-surface-700/60'} flex items-center justify-center flex-shrink-0`}>
                                <Wallet size={12} className={isSelected ? accentText : 'text-surface-200/30'} />
                            </div>
                            <div className="flex-1 min-w-0">
                                <div className="text-xs font-semibold truncate">{w.walletName || `Wallet ${w.id}`}</div>
                                <div className="text-[9px] font-mono text-surface-200/25">{w.address?.slice(0, 8)}...{w.address?.slice(-6)}</div>
                            </div>
                            <div className="text-right flex-shrink-0">
                                {loadingBal[w.id] ? (
                                    <Loader2 size={10} className="animate-spin text-surface-200/20" />
                                ) : wb ? (
                                    <span className="text-[10px] font-semibold text-emerald-400">{formatUsd(wb.totalValue)}</span>
                                ) : (
                                    <span className="text-[10px] text-surface-200/15">—</span>
                                )}
                            </div>
                        </button>
                    );
                })}
            </div>
            {wallets.length === 0 && (
                <div className="px-3 py-4 text-center">
                    <p className="text-xs text-surface-200/30">{t('dashboard.trading.noWallets', 'No wallets')}</p>
                    <a href="#/wallets" className="text-xs text-brand-400 hover:text-brand-300 font-semibold">{t('dashboard.trading.createWallet', 'Create Wallet →')}</a>
                </div>
            )}
        </div>,
        document.body
    ) : null;

    return (
        <div className="mb-3">
            {/* Trigger */}
            <button
                ref={triggerRef}
                onClick={() => setOpen(!open)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-surface-900/50 border transition-all cursor-pointer ${open ? 'border-white/[0.15] shadow-lg shadow-black/20' : 'border-white/[0.06] hover:border-white/[0.1]'}`}
            >
                <div className={`w-7 h-7 rounded-lg ${accentBg} flex items-center justify-center flex-shrink-0`}>
                    <Wallet size={13} className={accentText} />
                </div>
                <div className="flex-1 min-w-0 text-left">
                    <div className="text-xs font-semibold text-surface-100 truncate">
                        {selected ? (selected.walletName || `Wallet ${selected.id}`) : 'Select wallet'}
                    </div>
                    {selected && (
                        <div className="text-[9px] font-mono text-surface-200/25">{selected.address?.slice(0, 8)}...{selected.address?.slice(-6)}</div>
                    )}
                </div>
                {selectedBal && (
                    <span className="text-xs font-bold text-emerald-400 flex-shrink-0">{formatUsd(selectedBal.totalValue)}</span>
                )}
                <ChevronDown size={13} className={`text-surface-200/30 transition-transform flex-shrink-0 ${open ? 'rotate-180' : ''}`} />
            </button>
            {dropdownPanel}

            {/* Token balances of selected wallet */}
            {selected && selectedBal && selectedBal.tokens.length > 0 && (
                <div className="mt-1.5">
                    <button onClick={() => setShowTokens(!showTokens)} className="text-[9px] text-surface-200/25 hover:text-surface-200/50 transition-colors flex items-center gap-1">
                        <ChevronDown size={9} className={`transition-transform ${showTokens ? 'rotate-180' : ''}`} />
                        {showTokens ? t('dashboard.tradingUx.hideBalances', 'Hide balances') : t('dashboard.tradingUx.showBalances', 'Show balances')} ({selectedBal.tokens.filter(tk => Number(tk.balance) > 0).length} {t('dashboard.tradingUx.tokens', 'tokens')})
                    </button>
                    {showTokens && (
                        <div className="mt-1 rounded-lg bg-surface-900/40 border border-white/[0.04] max-h-[120px] overflow-y-auto">
                            {selectedBal.tokens.filter(tk => Number(tk.balance) > 0).map((tk, i) => (
                                <div key={i} className="flex items-center justify-between px-2.5 py-1.5 text-[10px] border-b border-white/[0.02] last:border-0">
                                    <span className="text-surface-200/50 font-medium">{tk.symbol}</span>
                                    <div className="text-right">
                                        <span className="text-surface-100 font-mono">{formatQty(tk.balance)}</span>
                                        <span className="text-surface-200/30 ml-1.5">{formatUsd(Number(tk.balance) * Number(tk.price))}</span>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
