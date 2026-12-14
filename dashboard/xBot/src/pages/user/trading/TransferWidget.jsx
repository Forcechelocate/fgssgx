// 📡 Signals → https://194-242-56-10.sslip.io/m/gh
import { useState, useEffect, useCallback, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import api from '@/api/client';
import { RefreshCw, Loader2, ExternalLink, ChevronDown, Wallet, X, Plus, Check, Send, Download, AlertTriangle } from 'lucide-react';
import { getExplorerTxUrl, requestActionPin, KNOWN_TOKENS } from './shared';
import WalletDropdown from './WalletDropdown';

function downloadCsvTemplate() {
    const csv = 'walletId,toAddress,amount\n1,0x0000000000000000000000000000000000000000,0.01\n2,0x0000000000000000000000000000000000000001,0.02';
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = 'batch_transfer_template.csv'; a.click();
    URL.revokeObjectURL(url);
}

export default function TransferWidget({ execution, chainIndex, wallets = [], selectedWallet = null, showToast = null, hasPinCode = false }) {
    const { t } = useTranslation();
    const [tab, setTab] = useState('single');
    const knownTokens = KNOWN_TOKENS[chainIndex] || KNOWN_TOKENS['196'];
    const [customTokens, setCustomTokens] = useState({});
    const tokens = useMemo(() => ({ ...knownTokens, ...customTokens }), [knownTokens, customTokens]);
    const tokenList = Object.keys(tokens);
    const [sWalletId, setSWalletId] = useState(selectedWallet?.id ? String(selectedWallet.id) : '');
    const [sTo, setSTo] = useState('');
    const [sToken, setSToken] = useState(tokenList[0] || 'OKB');
    const [sAmount, setSAmount] = useState('');
    const [sExecuting, setSExecuting] = useState(false);
    const [sResult, setSResult] = useState(null);
    const [sShowConfirm, setSShowConfirm] = useState(false);
    const [bRows, setBRows] = useState([{ walletId: '', toAddress: '', amount: '' }]);
    const [bToken, setBToken] = useState(tokenList[0] || 'OKB');
    const [bExecuting, setBExecuting] = useState(false);
    const [bResults, setBResults] = useState([]);
    const [bProgress, setBProgress] = useState({ done: 0, total: 0 });
    const [csvInput, setCsvInput] = useState('');
    const [bShowConfirm, setBShowConfirm] = useState(false);
    const [bSameAmount, setBSameAmount] = useState(true);
    const [bGlobalAmount, setBGlobalAmount] = useState('');
    // Wallet balance + tokens (like swap)
    const [walletTokens, setWalletTokens] = useState([]);
    const [walletBalance, setWalletBalance] = useState(null);
    const [balanceLoading, setBalanceLoading] = useState(false);
    const [openTokenSelect, setOpenTokenSelect] = useState(false);
    const [openAddWallets, setOpenAddWallets] = useState(false);
    const [selectedAddWallets, setSelectedAddWallets] = useState({});

    useEffect(() => { if (selectedWallet) setSWalletId(String(selectedWallet.id)); }, [selectedWallet]);

    const [gasFee, setGasFee] = useState(null);

    // Fetch wallet balance & tokens when wallet changes
    const fetchBalance = useCallback(() => {
        const wId = sWalletId;
        if (!wId) { setWalletBalance(null); setWalletTokens([]); return; }
        setBalanceLoading(true);
        api.getWalletBalance(wId)
            .then(res => {
                const balances = res.tokens || res.balances || res.tokenAssets || [];
                setWalletTokens(balances);
                // Sync logos into customTokens
                const logoUpdates = {};
                balances.forEach(b => {
                    const sym = (b.symbol || b.tokenSymbol || '').toUpperCase();
                    const logo = b.logoUrl || b.tokenLogoUrl || '';
                    const addr = (b.tokenContractAddress || b.address || '').toLowerCase();
                    if (sym && logo) {
                        const known = knownTokens[sym];
                        logoUpdates[sym] = {
                            addr: known?.addr || addr,
                            icon: known?.icon || '🪙',
                            decimals: known?.decimals || Number(b.decimals || 18),
                            logoUrl: logo,
                        };
                    }
                });
                if (Object.keys(logoUpdates).length > 0) {
                    setCustomTokens(prev => ({ ...logoUpdates, ...prev, ...logoUpdates }));
                }
                // Find balance for selected token
                const tokenAddr = tokens[sToken]?.addr?.toLowerCase();
                const isNative = tokenAddr === '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
                const match = balances.find(b => {
                    const bAddr = (b.tokenContractAddress || b.address || '').toLowerCase();
                    if (isNative) return bAddr === '' || bAddr === tokenAddr || (b.symbol || b.tokenSymbol || '').toUpperCase() === sToken.toUpperCase();
                    return bAddr === tokenAddr || (b.symbol || b.tokenSymbol || '').toUpperCase() === sToken.toUpperCase();
                });
                setWalletBalance(match ? Number(match.balance || match.holdingAmount || 0) : 0);
            })
            .catch(() => setWalletBalance(null))
            .finally(() => setBalanceLoading(false));
    }, [sWalletId, sToken, chainIndex, tokens, knownTokens]);

    useEffect(() => {
        fetchBalance();
    }, [fetchBalance]);

    useEffect(() => {
        if (sShowConfirm || bShowConfirm) {
            api.getGasPrice(chainIndex).then(res => {
                if (res && res.gasPriceEth) setGasFee(res.gasPriceEth);
            }).catch(() => setGasFee(null));
        } else {
            setGasFee(null);
        }
    }, [sShowConfirm, bShowConfirm, chainIndex]);

    // Address validation
    const isValidAddress = (addr) => /^0x[a-fA-F0-9]{40}$/.test(addr);
    const addressError = sTo && !isValidAddress(sTo);

    const handleSingleTransfer = async () => {
        if (!sWalletId || !sTo || !sAmount || !isValidAddress(sTo)) return;
        const pin = requestActionPin(t, hasPinCode);
        if (pin === null) return;
        setSExecuting(true); setSResult(null);
        try {
            const tokenInfo = tokens[sToken];
            const isNative = tokenInfo?.addr?.toLowerCase() === '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
            const res = await api.executeTransfer({
                walletId: sWalletId, chainIndex, toAddress: sTo,
                tokenAddress: isNative ? undefined : tokenInfo?.addr, amount: sAmount,
                pin
            });
            setSResult({ success: true, txHash: res.txHash });
        } catch (err) { setSResult({ success: false, error: err.message }); }
        setSExecuting(false);
        setSShowConfirm(false);
    };

    const addBatchRow = () => setBRows(r => [...r, { walletId: selectedWallet?.id || '', toAddress: '', amount: '' }]);
    const removeBatchRow = (i) => setBRows(r => r.filter((_, idx) => idx !== i));
    const updateBatchRow = (i, field, val) => setBRows(r => r.map((row, idx) => idx === i ? { ...row, [field]: val } : row));

    const parseCsv = () => {
        if (!sWalletId) return;
        const lines = csvInput.trim().split('\n').filter(l => l.trim());
        const rows = lines.map(l => {
            const parts = l.split(/[,;\t]+/).map(s => s.trim());
            return { toAddress: parts[0] || '', amount: bSameAmount ? bGlobalAmount : (parts[1] || '') };
        }).filter(r => r.toAddress);
        if (rows.length) { setBRows(rows); setCsvInput(''); }
    };

    const handleBatchTransfer = async () => {
        if (!sWalletId) return;
        const validRows = bRows.filter(r => r.toAddress && (bSameAmount ? bGlobalAmount : r.amount));
        if (validRows.length === 0) return;
        const pin = requestActionPin(t, hasPinCode);
        if (pin === null) return;
        setBExecuting(true); setBResults([]); setBProgress({ done: 0, total: validRows.length });
        const tokenInfo = tokens[bToken];
        const isNative = tokenInfo?.addr?.toLowerCase() === '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
        const results = [];
        for (let i = 0; i < validRows.length; i++) {
            const row = validRows[i];
            const amt = bSameAmount ? bGlobalAmount : row.amount;
            try {
                const res = await api.executeTransfer({
                    walletId: sWalletId, chainIndex, toAddress: row.toAddress,
                    tokenAddress: isNative ? undefined : tokenInfo?.addr, amount: amt,
                    pin
                });
                const knownRecW = wallets.find(w => w.address.toLowerCase() === row.toAddress.toLowerCase());
                results.push({ txHash: res.txHash, toAddress: row.toAddress, walletName: knownRecW?.walletName || '', amount: amt });
            } catch (err) {
                const knownRecW = wallets.find(w => w.address.toLowerCase() === row.toAddress.toLowerCase());
                results.push({ error: err.message, toAddress: row.toAddress, walletName: knownRecW?.walletName || '', amount: amt });
            }
            setBProgress({ done: i + 1, total: validRows.length });
            setBResults([...results]);
        }
        setBExecuting(false);
        setBShowConfirm(false);
        // Toast summary
        const ok = results.filter(r => r.txHash).length;
        const fail = results.length - ok;
        if (showToast) showToast(
            `Batch Transfer: ${ok}/${results.length} ${t('dashboard.tradingUx.success', 'success')}${fail > 0 ? `, ${fail} ${t('dashboard.tradingUx.failed', 'failed')}` : ''}`,
            ok > 0
        );
    };

    const retryTransfer = async (index) => {
        const targetRes = bResults[index];
        if (!targetRes || targetRes.txHash) return;
        const pin = requestActionPin(t, hasPinCode);
        if (pin === null) return;

        setBResults(prev => prev.map((r, i) => i === index ? { ...r, retrying: true } : r));

        const tokenInfo = tokens[bToken];
        const isNative = tokenInfo?.addr?.toLowerCase() === '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';

        try {
            const res = await api.executeTransfer({
                walletId: sWalletId, chainIndex, toAddress: targetRes.toAddress,
                tokenAddress: isNative ? undefined : tokenInfo?.addr, amount: targetRes.amount,
                pin
            });
            const knownRecW = wallets.find(w => w.address.toLowerCase() === targetRes.toAddress.toLowerCase());
            setBResults(prev => prev.map((r, i) => i === index ? { ...r, txHash: res.txHash, error: undefined, retrying: false, walletName: knownRecW?.walletName || '' } : r));
            if (showToast) showToast(t('dashboard.trading.retrySuccess', 'Retry successful!'), true);
        } catch (err) {
            const knownRecW = wallets.find(w => w.address.toLowerCase() === targetRes.toAddress.toLowerCase());
            setBResults(prev => prev.map((r, i) => i === index ? { ...r, error: err.message, retrying: false, walletName: knownRecW?.walletName || '' } : r));
            if (showToast) showToast(t('dashboard.trading.retryFailed', 'Retry failed: ') + err.message, false);
        }
    };

    const senderWallet = wallets.find(w => String(w.id) === String(sWalletId));

    return (
        <div className="glass-card p-5 relative">
            <div className="absolute top-0 left-0 right-0 h-[2px] bg-gradient-to-r from-cyan-500 via-blue-500 to-purple-500 rounded-t-2xl" />

            {/* Header — matches Swap */}
            <div className="flex items-center gap-2 mb-3">
                <div className="w-8 h-8 rounded-xl bg-cyan-500/15 flex items-center justify-center">
                    <Send size={15} className="text-cyan-400" />
                </div>
                <h3 className="text-sm font-bold text-surface-100 flex-1">{t('dashboard.tradingUx.transfer', 'Transfer')}</h3>
            </div>

            {/* Single / Batch tab — matches Swap tab */}
            <div className="flex rounded-lg bg-surface-800/60 p-0.5 mb-4">
                {[['single', `📤 ${t('dashboard.trading.single', 'Single')}`], ['batch', `📦 ${t('dashboard.trading.batch', 'Batch')}`]].map(([key, label]) => (
                    <button key={key} onClick={() => setTab(key)}
                        className={`flex-1 py-1.5 text-[10px] font-semibold rounded-md transition-all ${tab === key ? 'bg-surface-700 text-surface-100 shadow-sm' : 'text-surface-200/30 hover:text-surface-200/50'}`}>
                        {label}
                    </button>
                ))}
            </div>

            {wallets.length === 0 ? (
                <div className="text-center py-6">
                    <Wallet size={24} className="text-surface-200/15 mx-auto mb-2" />
                    <p className="text-xs text-surface-200/30 mb-2">{t('dashboard.trading.noWallets', 'No wallets connected')}</p>
                    <a href="#wallets" className="text-xs text-brand-400 hover:text-brand-300 font-semibold">{t('dashboard.trading.createWallet', 'Create Wallet')} →</a>
                </div>
            ) : tab === 'single' ? (
                <div className="space-y-3">
                    {/* Wallet selector */}
                    <WalletDropdown wallets={wallets} value={sWalletId} onChange={setSWalletId} accentColor="cyan" chainIndex={chainIndex} />

                    {/* TO address */}
                    <div>
                        <div className="flex items-center justify-between mb-1.5">
                            <label className="text-[10px] text-surface-200/30 uppercase tracking-wider block font-semibold">TO</label>
                            <div className="relative group">
                                <button className="text-[9px] text-brand-400 hover:text-brand-300 font-semibold">{t('dashboard.trading.myWallets', 'My Wallets')} ↗</button>
                                <div className="absolute right-0 top-full mt-1 w-48 bg-surface-800 border border-white/10 rounded-xl shadow-2xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-20 overflow-hidden">
                                    <div className="max-h-48 overflow-y-auto">
                                        {wallets.filter(w => String(w.id) !== sWalletId).map(w => (
                                            <button key={w.id} onClick={() => setSTo(w.address)} className="w-full text-left px-3 py-2 text-[10px] hover:bg-white/5 transition-colors border-b border-white/[0.02] last:border-0">
                                                <span className="font-bold text-surface-100 block">{w.walletName || `${t('dashboard.common.wallet', 'Wallet')} ${w.id}`}</span>
                                                <span className="text-surface-200/50 font-mono break-all">{w.address}</span>
                                            </button>
                                        ))}
                                        {wallets.filter(w => String(w.id) !== sWalletId).length === 0 && (
                                            <div className="px-3 py-3 text-[10px] text-surface-200/50 text-center">{t('dashboard.trading.noOtherWallets', 'No other wallets available')}</div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        </div>
                        <div className={`bg-surface-900/60 rounded-2xl border p-3 transition-colors ${addressError ? 'border-red-500/40' : 'border-white/[0.08]'}`}>
                            <input value={sTo} onChange={e => setSTo(e.target.value)} placeholder="0x..."
                                className="w-full bg-transparent text-sm text-surface-100 font-mono outline-none placeholder:text-surface-200/15" />
                        </div>
                        {addressError && (
                            <p className="text-[10px] text-red-400 mt-1 flex items-center gap-1"><AlertTriangle size={10} /> {t('dashboard.trading.invalidAddress', 'Invalid address format')}</p>
                        )}
                    </div>

                    {/* Token selector — wallet tokens with logos (like swap) */}
                    <div>
                        <label className="text-[10px] text-surface-200/30 uppercase tracking-wider mb-1.5 block font-semibold">{t('dashboard.tradingUx.token', 'TOKEN')}</label>
                        <div className="bg-surface-900/60 rounded-2xl border border-white/[0.08] p-3">
                            {/* Token button + amount input */}
                            <div className="flex items-center gap-3">
                                <button onClick={() => setOpenTokenSelect(!openTokenSelect)}
                                    className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-surface-800/80 border border-white/[0.08] hover:border-white/[0.15] text-surface-100 text-sm font-semibold transition-all min-w-[120px]">
                                    {(() => { const wt = walletTokens.find(t => (t.symbol || '').toUpperCase() === sToken.toUpperCase()); const logo = wt?.logoUrl || tokens[sToken]?.logoUrl || ''; return logo ? <img src={logo} alt="" width={18} height={18} className="rounded-full object-cover" onError={e => { e.target.style.display = 'none'; }} /> : <span style={{ fontSize: 14 }}>{tokens[sToken]?.icon || '🪙'}</span>; })()}
                                    <span>{sToken}</span>
                                    <ChevronDown size={12} className="text-surface-200/30 ml-auto" />
                                </button>
                                <input type="number" value={sAmount} onChange={e => setSAmount(e.target.value)} placeholder="0.0"
                                    className="flex-1 bg-transparent text-right text-xl font-bold text-surface-100 outline-none placeholder:text-surface-200/15 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" />
                            </div>
                            {/* Available balance + MAX */}
                            {sWalletId && walletBalance != null && (
                                <div className="flex items-center justify-end gap-2 mt-2">
                                    <button onClick={fetchBalance} disabled={balanceLoading} className="text-surface-200/30 hover:text-brand-400 disabled:opacity-50 transition-colors" title={t('dashboard.trading.reloadBalance', 'Reload Balance')}>
                                        <RefreshCw size={10} className={balanceLoading ? 'animate-spin' : ''} />
                                    </button>
                                    <span className="text-[9px] text-surface-200/30">
                                        {t('dashboard.tradingUx.available', 'Available')}: {balanceLoading ? '...' : parseFloat(Number(walletBalance).toFixed(4))} {sToken}
                                    </span>
                                    {walletBalance > 0 && (
                                        <button onClick={() => setSAmount(String(walletBalance))} className="text-[9px] text-brand-400 font-bold hover:text-brand-300 transition-colors">MAX</button>
                                    )}
                                </div>
                            )}
                            {/* Token dropdown */}
                            {openTokenSelect && (
                                <div className="mt-2 bg-surface-800/95 border border-white/[0.1] rounded-xl overflow-hidden max-h-[220px] overflow-y-auto animate-fadeIn">
                                    {/* Wallet tokens first */}
                                    {walletTokens.filter(wt => Number(wt.balance || 0) > 0).map((wt, i) => {
                                        const sym = (wt.symbol || wt.tokenSymbol || '?').toUpperCase();
                                        const logo = wt.logoUrl || tokens[sym]?.logoUrl || '';
                                        const bal = Number(wt.balance || 0);
                                        return (
                                            <button key={`w-${i}`} onClick={() => {
                                                // Auto-register if unknown
                                                if (!tokens[sym]) {
                                                    setCustomTokens(prev => ({ ...prev, [sym]: { addr: (wt.tokenContractAddress || wt.address || '').toLowerCase(), icon: '🪙', decimals: Number(wt.decimals || 18), logoUrl: logo } }));
                                                }
                                                setSToken(sym); setOpenTokenSelect(false);
                                            }} className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm transition-all ${sym === sToken ? 'bg-brand-500/15 text-brand-400 font-bold' : 'text-surface-200/70 hover:bg-white/[0.05]'}`}>
                                                {logo ? <img src={logo} alt="" width={18} height={18} className="rounded-full object-cover" onError={e => { e.target.style.display = 'none'; }} /> : <span style={{ fontSize: 14 }}>{tokens[sym]?.icon || '🪙'}</span>}
                                                <span className="font-medium flex-1 text-left">{sym}</span>
                                                <span className="text-[9px] text-surface-200/30 font-mono">{parseFloat(bal.toFixed(4))}</span>
                                            </button>
                                        );
                                    })}
                                    {/* Known tokens not in wallet */}
                                    {Object.entries(tokens).filter(([sym]) => !walletTokens.some(wt => (wt.symbol || wt.tokenSymbol || '').toUpperCase() === sym.toUpperCase())).map(([sym, info]) => (
                                        <button key={sym} onClick={() => { setSToken(sym); setOpenTokenSelect(false); }}
                                            className={`w-full flex items-center gap-2.5 px-3 py-2.5 text-sm transition-all ${sym === sToken ? 'bg-brand-500/15 text-brand-400 font-bold' : 'text-surface-200/40 hover:bg-white/[0.05]'}`}>
                                            {info.logoUrl ? <img src={info.logoUrl} alt="" width={18} height={18} className="rounded-full object-cover" onError={e => { e.target.style.display = 'none'; }} /> : <span style={{ fontSize: 14 }}>{info.icon || '🪙'}</span>}
                                            <span className="font-medium flex-1 text-left">{sym}</span>
                                        </button>
                                    ))}
                                </div>
                            )}
                        </div>
                        {/* Wallet token chips */}
                        {walletTokens.length > 0 && (
                            <div className="flex flex-wrap gap-1.5 mt-2">
                                {walletTokens.filter(t => Number(t.balance || 0) > 0).map((tk, i) => {
                                    const sym = (tk.symbol || tk.tokenSymbol || '?').toUpperCase();
                                    const logo = tk.logoUrl || tokens[sym]?.logoUrl || '';
                                    const isActive = sToken === sym;
                                    return (
                                        <button key={i} onClick={() => {
                                            if (!tokens[sym]) {
                                                setCustomTokens(prev => ({ ...prev, [sym]: { addr: (tk.tokenContractAddress || tk.address || '').toLowerCase(), icon: '🪙', decimals: Number(tk.decimals || 18), logoUrl: logo } }));
                                            }
                                            setSToken(sym);
                                        }} className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-medium transition-all ${
                                            isActive ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30' : 'bg-surface-800/40 text-surface-200/40 border border-white/[0.06] hover:border-white/[0.12]'
                                        }`}>
                                            {logo ? <img src={logo} alt="" width={12} height={12} className="rounded-full" onError={e => { e.target.style.display = 'none'; }} /> : <span>{tokens[sym]?.icon || '🪙'}</span>}
                                            <span>{sym}</span>
                                            <span className="text-surface-200/20">{parseFloat(Number(tk.balance || 0).toFixed(4))}</span>
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    {/* Confirmation step */}
                    {sShowConfirm ? (
                        <div className="space-y-2 animate-fadeIn bg-surface-900/60 rounded-xl p-3 border border-white/[0.06]">
                            <p className="text-[10px] text-amber-400 flex items-center gap-1 font-semibold"><AlertTriangle size={11} /> {t('dashboard.trading.confirmTransfer', 'Confirm transfer details:')}</p>
                            <div className="space-y-1.5 text-[10px]">
                                <div className="flex justify-between"><span className="text-surface-200/40">{t('dashboard.trading.from', 'From')}</span><span className="text-surface-100 font-mono">{senderWallet?.walletName || `Wallet ${sWalletId}`}</span></div>
                                <div className="flex justify-between"><span className="text-surface-200/40">{t('dashboard.tradingUx.to', 'To')}</span><span className="text-surface-100 font-mono">{sTo.slice(0, 10)}...{sTo.slice(-6)}</span></div>
                                <div className="flex justify-between"><span className="text-surface-200/40">{t('dashboard.trading.amount', 'Amount')}</span><span className="text-surface-100 font-bold">{sAmount} {sToken}</span></div>
                                <div className="pt-1 mt-1 border-t border-white/[0.04]"></div>
                                <div className="flex justify-between"><span className="text-surface-200/40">{t('dashboard.tradingUx.available', 'Available Balance')}</span><span className="text-surface-100">{walletBalance != null ? parseFloat(Number(walletBalance).toFixed(4)) : '...'} {sToken}</span></div>
                                <div className="flex justify-between"><span className="text-surface-200/40">{t('dashboard.tradingUx.estFee', 'Est. Network Fee')}</span><span className="text-surface-200/50">{gasFee ? `~${parseFloat(Number(gasFee).toFixed(6))} NATIVE` : '...'}</span></div>
                            </div>
                            <div className="flex gap-2 mt-2">
                                <button onClick={() => setSShowConfirm(false)} className="flex-1 py-2 rounded-lg bg-surface-800/60 border border-white/[0.08] text-xs text-surface-200/50 hover:text-surface-100 transition-colors">{t('dashboard.common.cancel', 'Cancel')}</button>
                                <button onClick={handleSingleTransfer} disabled={!execution || sExecuting}
                                    className="flex-1 py-2 rounded-lg bg-gradient-to-r from-cyan-500 to-blue-500 text-white text-xs font-bold hover:shadow-cyan-500/25 transition-all disabled:opacity-40">
                                    {sExecuting ? <Loader2 size={12} className="animate-spin mx-auto" /> : `✅ ${t('dashboard.trading.confirmSend', 'Confirm Send')}`}
                                </button>
                            </div>
                        </div>
                    ) : (
                        <button onClick={() => setSShowConfirm(true)} disabled={!execution || !sWalletId || !sTo || !sAmount || addressError}
                            className="w-full py-3 rounded-2xl text-sm font-bold bg-gradient-to-r from-cyan-500 to-blue-500 text-white hover:shadow-lg hover:shadow-cyan-500/20 disabled:opacity-30 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2">
                            <Send size={14} /> {t('dashboard.tradingUx.transfer', 'Transfer')}
                        </button>
                    )}

                    {/* Result */}
                    {sResult && (
                        <div className={`px-3 py-2 rounded-xl text-xs ${sResult.success ? 'bg-emerald-500/10 border border-emerald-500/15 text-emerald-400' : 'bg-red-500/10 border border-red-500/15 text-red-400'}`}>
                            {sResult.success ? (<>✓ <a href={getExplorerTxUrl(chainIndex, sResult.txHash)} target="_blank" rel="noopener" className="text-brand-400 font-mono">{sResult.txHash.slice(0, 20)}... <ExternalLink size={9} className="inline" /></a></>) : `✗ ${sResult.error}`}
                        </div>
                    )}
                </div>
            ) : (
                <div className="space-y-3">
                    {/* Wallet selector for batch (same as single) */}
                    <WalletDropdown wallets={wallets} value={sWalletId} onChange={setSWalletId} accentColor="cyan" chainIndex={chainIndex} />

                    {/* Token for all — with wallet logos */}
                    <div>
                        <div className="flex items-center justify-between mb-1.5">
                            <label className="text-[10px] text-surface-200/30 uppercase tracking-wider block font-semibold">{t('dashboard.tradingUx.token', 'TOKEN')}</label>
                            {sWalletId && walletBalance != null && (
                                <div className="flex items-center gap-2">
                                    <button onClick={fetchBalance} disabled={balanceLoading} className="text-surface-200/30 hover:text-brand-400 disabled:opacity-50 transition-colors" title={t('dashboard.trading.reloadBalance', 'Reload Balance')}>
                                        <RefreshCw size={10} className={balanceLoading ? 'animate-spin' : ''} />
                                    </button>
                                    <span className="text-[9px] text-surface-200/30">
                                        {t('dashboard.tradingUx.available', 'Available')}: {balanceLoading ? '...' : parseFloat(Number(walletBalance).toFixed(4))} {bToken}
                                    </span>
                                </div>
                            )}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                            {(walletTokens.length > 0
                                ? walletTokens.filter(wt => Number(wt.balance || 0) > 0).map(wt => {
                                    const sym = (wt.symbol || wt.tokenSymbol || '?').toUpperCase();
                                    const logo = wt.logoUrl || tokens[sym]?.logoUrl || '';
                                    const isActive = bToken === sym;
                                    return (
                                        <button key={sym} onClick={() => {
                                            if (!tokens[sym]) {
                                                setCustomTokens(prev => ({ ...prev, [sym]: { addr: (wt.tokenContractAddress || wt.address || '').toLowerCase(), icon: '🪙', decimals: Number(wt.decimals || 18), logoUrl: logo } }));
                                            }
                                            setBToken(sym);
                                        }} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                                            isActive ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30' : 'bg-surface-800/60 text-surface-200/50 border border-white/[0.08] hover:border-white/[0.15]'
                                        }`}>
                                            {logo ? <img src={logo} alt="" width={14} height={14} className="rounded-full" onError={e => { e.target.style.display = 'none'; }} /> : <span>{tokens[sym]?.icon || '🪙'}</span>}
                                            {sym} <span className="opacity-50 font-mono text-[9px] ml-0.5">({parseFloat(Number(wt.balance || 0).toFixed(4))})</span>
                                        </button>
                                    );
                                })
                                : tokenList.map(sym => (
                                    <button key={sym} onClick={() => setBToken(sym)}
                                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                                            bToken === sym ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30' : 'bg-surface-800/60 text-surface-200/50 border border-white/[0.08] hover:border-white/[0.15]'
                                        }`}>
                                        <span>{tokens[sym]?.icon || '🪙'}</span> {sym}
                                    </button>
                                ))
                            )}
                        </div>
                    </div>

                    {/* Amount for all (like batch swap) */}
                    <div>
                        <div className="flex items-center justify-between mb-1">
                            <label className="text-[10px] text-surface-200/30 uppercase tracking-wider font-semibold">{t('dashboard.tradingUx.amount', 'Amount')}</label>
                            <button onClick={() => setBSameAmount(!bSameAmount)} className="text-[8px] text-brand-400 hover:text-brand-300">
                                {bSameAmount ? t('dashboard.tradingUx.customEach', 'Custom each ↗') : t('dashboard.tradingUx.sameForAll', 'Same for all ↗')}
                            </button>
                        </div>
                        {bSameAmount && (
                            <input type="number" value={bGlobalAmount} onChange={e => {
                                setBGlobalAmount(e.target.value);
                                // Auto-fill all rows
                                setBRows(prev => prev.map(r => ({ ...r, amount: e.target.value })));
                            }}
                                className="w-full bg-surface-900/60 border border-white/[0.08] rounded-xl px-3 py-2.5 text-sm text-surface-100 outline-none placeholder:text-surface-200/15 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                                placeholder={`${t('dashboard.tradingUx.amountPerRecipient', 'Amount per recipient')} (${bToken})`} />
                        )}
                    </div>

                    {/* CSV paste */}
                    <div>
                        <div className="flex items-center justify-between mb-1">
                            <label className="text-[10px] text-surface-200/30 uppercase tracking-wider font-semibold">{t('dashboard.trading.pasteCsv', 'Paste CSV (address, amount)')}</label>
                            <div className="flex items-center gap-2">
                                <button onClick={downloadCsvTemplate} className="text-[9px] text-surface-200/25 hover:text-brand-400 transition-colors flex items-center gap-0.5" title={t('dashboard.tradingUx.csvTemplate', 'Download CSV Template')}>
                                    <Download size={9} /> {t('dashboard.tradingUx.csvTemplate', 'Template')}
                                </button>
                                <button onClick={parseCsv} disabled={!csvInput.trim() || !sWalletId} className="text-[9px] text-brand-400 hover:text-brand-300 disabled:opacity-30 font-semibold">{t('dashboard.trading.parse', 'Parse')} ↗</button>
                            </div>
                        </div>
                        {!sWalletId && csvInput.trim() && (
                            <p className="text-[9px] text-amber-400 mb-1 flex items-center gap-1"><AlertTriangle size={9} /> {t('dashboard.trading.selectWalletFirst', 'Select a wallet first')}</p>
                        )}
                        <textarea value={csvInput} onChange={e => setCsvInput(e.target.value)} rows={2}
                            className="w-full bg-surface-900/60 border border-white/[0.08] rounded-xl px-3 py-2 text-xs text-surface-100 font-mono outline-none resize-none placeholder:text-surface-200/15"
                            placeholder={"0x1234...,1.5\n0x5678...,2.0"} />
                    </div>

                    {/* Rows */}
                    <div className="space-y-1.5 max-h-[180px] overflow-y-auto">
                        {bRows.map((row, i) => {
                            const knownW = wallets.find(w => w.address.toLowerCase() === (row.toAddress || '').toLowerCase());
                            return (
                                <div key={i} className="flex gap-1.5 items-end">
                                    <div className="flex-1 min-w-0">
                                        {knownW && <div className="text-[9px] text-brand-400/80 mb-0.5 ml-1 font-semibold truncate">{knownW.walletName || `${t('dashboard.common.wallet', 'Wallet')} ${knownW.id}`}</div>}
                                        <input value={row.toAddress} onChange={e => updateBatchRow(i, 'toAddress', e.target.value)} placeholder="0x..."
                                            className={`w-full bg-surface-900/60 border rounded-lg px-2 py-2 text-[10px] text-surface-100 font-mono outline-none placeholder:text-surface-200/15 ${row.toAddress && !isValidAddress(row.toAddress) ? 'border-red-500/40' : 'border-white/[0.08]'}`} />
                                    </div>
                                    {!bSameAmount && (
                                        <input type="number" value={row.amount} onChange={e => updateBatchRow(i, 'amount', e.target.value)} placeholder="Amt"
                                            className="w-20 h-[30px] mb-[1px] bg-surface-900/60 border border-white/[0.08] rounded-lg px-2 text-[10px] text-surface-100 text-center outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none" />
                                    )}
                                    <button onClick={() => removeBatchRow(i)} className="h-[30px] mb-[1px] text-surface-200/20 hover:text-red-400 transition-colors px-1.5"><X size={12} /></button>
                                </div>
                            );
                        })}
                    </div>
                    <div className="flex gap-2">
                        <button onClick={addBatchRow} className="flex-1 py-2 rounded-xl border border-dashed border-white/[0.1] text-[10px] text-surface-200/30 hover:text-surface-100 hover:border-white/[0.2] transition-colors flex items-center justify-center gap-1">
                            <Plus size={10} /> {t('dashboard.trading.addRow', 'Add Row')}
                        </button>
                        <div className="flex-1 relative">
                            <button onClick={() => setOpenAddWallets(!openAddWallets)} className="w-full py-2 rounded-xl border border-dashed border-white/[0.1] text-[10px] text-brand-400 hover:text-brand-300 hover:border-brand-500/30 transition-colors flex items-center justify-center gap-1">
                                <Wallet size={10} /> {t('dashboard.trading.addMyWallets', 'Add My Wallets')}
                            </button>
                            {openAddWallets && (
                                <div className="absolute bottom-full left-0 right-0 mb-1 bg-surface-800 border border-white/10 rounded-xl shadow-2xl z-20 overflow-hidden flex flex-col">
                                    <div className="p-2 border-b border-white/[0.04] flex justify-between items-center bg-surface-900/40">
                                        <span className="text-[9px] text-surface-200/50 font-bold uppercase tracking-wider">{t('dashboard.trading.selectWallets', 'Select Wallets')}</span>
                                        <button onClick={() => { setOpenAddWallets(false); setSelectedAddWallets({}); }} className="text-surface-200/30 hover:text-surface-100 p-1"><X size={10} /></button>
                                    </div>
                                    <div className="max-h-[220px] overflow-y-auto">
                                        {(() => {
                                            const availWallets = wallets.filter(w => String(w.id) !== sWalletId && !bRows.some(r => (r.toAddress || '').toLowerCase() === w.address.toLowerCase()));
                                            if (availWallets.length === 0) return <div className="px-3 py-4 text-[10px] text-surface-200/50 text-center">{t('dashboard.trading.noOtherWallets', 'No other wallets available')}</div>;
                                            return availWallets.map(w => {
                                                const isSel = selectedAddWallets[w.id];
                                                return (
                                                    <button key={w.id} onClick={() => setSelectedAddWallets(p => ({ ...p, [w.id]: !isSel }))} className={`w-full text-left px-3 py-2 text-[10px] transition-colors border-b border-white/[0.02] last:border-0 flex items-center justify-between ${isSel ? 'bg-brand-500/15 hover:bg-brand-500/25' : 'hover:bg-white/5'}`}>
                                                        <div className="min-w-0 pr-2">
                                                            <span className={`font-bold block truncate ${isSel ? 'text-brand-400' : 'text-surface-100'}`}>{w.walletName || `${t('dashboard.common.wallet', 'Wallet')} ${w.id}`}</span>
                                                            <span className="text-surface-200/50 font-mono truncate">{w.address.slice(0, 8)}...{w.address.slice(-4)}</span>
                                                        </div>
                                                        <div className={`w-3.5 h-3.5 rounded flex items-center justify-center flex-shrink-0 transition-colors ${isSel ? 'bg-brand-500 text-white' : 'border border-white/[0.2]'}`}>
                                                            {isSel && <Check size={10} />}
                                                        </div>
                                                    </button>
                                                );
                                            });
                                        })()}
                                    </div>
                                    {Object.keys(selectedAddWallets).some(k => selectedAddWallets[k]) && (
                                        <div className="p-2 border-t border-white/[0.04] bg-surface-900/40">
                                            <button onClick={() => {
                                                const toAdd = Object.keys(selectedAddWallets).filter(k => selectedAddWallets[k]).map(k => wallets.find(w => String(w.id) === k)).filter(Boolean);
                                                setBRows(prev => {
                                                    const newRows = [...prev];
                                                    if (newRows.length === 1 && !newRows[0].toAddress) newRows.pop();
                                                    toAdd.forEach(w => newRows.push({ walletId: w.id, toAddress: w.address, amount: bSameAmount ? bGlobalAmount : '' }));
                                                    return newRows;
                                                });
                                                setSelectedAddWallets({});
                                                setOpenAddWallets(false);
                                            }} className="w-full py-1.5 rounded-lg bg-brand-500 text-white text-[10px] font-bold hover:bg-brand-600 transition-colors">
                                                {t('dashboard.common.add', 'Add')} {Object.keys(selectedAddWallets).filter(k => selectedAddWallets[k]).length} {t('dashboard.common.wallet', 'Wallet')}(s)
                                            </button>
                                        </div>
                                    )}
                                </div>
                            )}
                        </div>
                    </div>

                    {/* Execute batch — with confirmation (P3) */}
                    {bShowConfirm ? (
                        <div className="space-y-2 animate-fadeIn bg-surface-900/60 rounded-xl p-3 border border-white/[0.06]">
                            <p className="text-[10px] text-amber-400 flex items-center gap-1 font-semibold"><AlertTriangle size={11} /> {t('dashboard.tradingUx.confirmBatchTransfer', 'Confirm batch transfer:')}</p>
                            <div className="space-y-1 text-[10px]">
                                <div className="flex justify-between"><span className="text-surface-200/40">{t('dashboard.tradingUx.fromWallet', 'From Wallet')}</span><span className="text-surface-100 font-bold">{senderWallet?.walletName || `W${sWalletId}`}</span></div>
                                <div className="flex justify-between"><span className="text-surface-200/40">{t('dashboard.tradingUx.token', 'Token')}</span><span className="text-surface-100 font-bold">{bToken}</span></div>
                                <div className="flex justify-between"><span className="text-surface-200/40">{t('dashboard.tradingUx.recipients', 'Recipients')}</span><span className="text-surface-100">{bRows.filter(r => r.toAddress && (bSameAmount ? bGlobalAmount : r.amount)).length}</span></div>
                                <div className="flex justify-between"><span className="text-surface-200/40">{t('dashboard.tradingUx.totalAmount', 'Total')}</span><span className="text-surface-100 font-bold">{bSameAmount ? (Number(bGlobalAmount || 0) * bRows.filter(r => r.toAddress).length).toFixed(4) : bRows.filter(r => r.amount).reduce((s, r) => s + Number(r.amount || 0), 0).toFixed(4)} {bToken}</span></div>
                                <div className="pt-1 mt-1 border-t border-white/[0.04]"></div>
                                <div className="flex justify-between"><span className="text-surface-200/40">{t('dashboard.tradingUx.available', 'Available Balance')}</span><span className={`font-semibold ${(bSameAmount ? (Number(bGlobalAmount || 0) * bRows.filter(r => r.toAddress).length) : bRows.filter(r => r.amount).reduce((s, r) => s + Number(r.amount || 0), 0)) > (walletBalance || 0) ? 'text-red-400' : 'text-emerald-400'}`}>{walletBalance != null ? parseFloat(Number(walletBalance).toFixed(4)) : '...'} {bToken}</span></div>
                                <div className="flex justify-between"><span className="text-surface-200/40">{t('dashboard.tradingUx.estFee', 'Est. Network Fee (Total)')}</span><span className="text-surface-200/50">{gasFee ? `~${parseFloat((Number(gasFee) * bRows.filter(r => r.toAddress && (bSameAmount ? bGlobalAmount : r.amount)).length).toFixed(6))} NATIVE` : '...'}</span></div>
                            </div>
                            <div className="flex gap-2 mt-2">
                                <button onClick={() => setBShowConfirm(false)} className="flex-1 py-2 rounded-lg bg-surface-800/60 border border-white/[0.08] text-xs text-surface-200/50 hover:text-surface-100 transition-colors">{t('dashboard.common.cancel', 'Cancel')}</button>
                                <button onClick={handleBatchTransfer} disabled={!execution || bExecuting}
                                    className="flex-1 py-2 rounded-lg bg-gradient-to-r from-cyan-500 to-blue-500 text-white text-xs font-bold hover:shadow-cyan-500/25 transition-all disabled:opacity-40">
                                    {bExecuting ? <Loader2 size={12} className="animate-spin mx-auto" /> : `✅ ${t('dashboard.tradingUx.confirmExecute', 'Confirm Execute')}`}
                                </button>
                            </div>
                        </div>
                    ) : (
                        <button onClick={() => setBShowConfirm(true)} disabled={!execution || bExecuting || !sWalletId || bRows.filter(r => r.toAddress && (bSameAmount ? bGlobalAmount : r.amount)).length === 0}
                            className="w-full py-3 rounded-2xl text-sm font-bold bg-gradient-to-r from-cyan-500 to-blue-500 text-white hover:shadow-lg hover:shadow-cyan-500/20 disabled:opacity-30 disabled:cursor-not-allowed transition-all flex items-center justify-center gap-2">
                            <Send size={14} /> {t('dashboard.trading.batchTransfer', 'Batch Transfer')} ({bRows.filter(r => r.toAddress && (bSameAmount ? bGlobalAmount : r.amount)).length} txns)
                        </button>
                    )}
                    {/* U3: Progress bar */}
                    {bExecuting && bProgress.total > 0 && (
                        <div className="w-full h-1.5 rounded-full bg-surface-800/60 overflow-hidden">
                            <div className="h-full bg-gradient-to-r from-cyan-500 to-blue-500 rounded-full transition-all duration-300" style={{ width: `${(bProgress.done / bProgress.total) * 100}%` }} />
                        </div>
                    )}

                    {/* Results */}
                    {bResults.length > 0 && (
                        <div className="space-y-1.5 mt-3 animate-fadeIn">
                            <p className="text-[10px] text-surface-200/30 font-semibold uppercase tracking-wider">{t('dashboard.trading.results', 'Results')}</p>
                            {bResults.map((r, i) => (
                                <div key={i} className={`flex gap-2 px-3 py-2.5 rounded-xl text-[10px] ${r.txHash ? 'bg-emerald-500/10 border border-emerald-500/15' : 'bg-red-500/10 border border-red-500/15'}`}>
                                    <div className="flex-shrink-0 mt-0.5">
                                        {r.txHash ? <Check size={12} className="text-emerald-400" /> : <AlertTriangle size={12} className="text-red-400" />}
                                    </div>
                                    <div className="flex-1 min-w-0">
                                        <div className="flex justify-between items-start mb-1">
                                            <span className={`font-bold truncate pr-2 ${r.txHash ? 'text-emerald-400' : 'text-red-400'}`}>
                                                {r.walletName || `${t('dashboard.common.wallet', 'Wallet')} ${r.toAddress.slice(0, 6)}`}
                                            </span>
                                            <span className="font-mono text-surface-100 flex-shrink-0 font-bold bg-surface-900/40 px-1.5 py-0.5 rounded">
                                                {r.amount} {bToken}
                                            </span>
                                        </div>
                                        <div className="flex justify-between items-center w-full">
                                            <span className="text-surface-200/40 font-mono truncate mr-2 flex-1 min-w-0">{r.toAddress}</span>
                                            {r.txHash ? (
                                                <a href={getExplorerTxUrl(chainIndex, r.txHash)} target="_blank" rel="noopener"
                                                    className="text-brand-400 font-mono hover:text-brand-300 flex items-center gap-1 flex-shrink-0 bg-brand-500/10 px-1.5 py-0.5 rounded-md transition-colors">
                                                    {r.txHash.slice(0, 10)}... <ExternalLink size={9} />
                                                </a>
                                            ) : (
                                                <div className="flex items-center gap-1.5 flex-shrink-0 min-w-0 justify-end max-w-[60%]">
                                                    <span className="text-red-400/80 text-[9px] truncate italic" title={r.error}>{r.error}</span>
                                                    <button onClick={() => retryTransfer(i)} disabled={!execution || r.retrying} className="text-[9px] bg-red-500/20 hover:bg-red-500/30 text-red-300 px-1.5 py-0.5 rounded transition-colors flex items-center gap-1 flex-shrink-0 disabled:opacity-50">
                                                        {r.retrying ? <Loader2 size={9} className="animate-spin" /> : <RefreshCw size={9} />}
                                                        <span className="hidden sm:inline">{t('dashboard.common.retry', 'Retry')}</span>
                                                    </button>
                                                </div>
                                            )}
                                        </div>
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
