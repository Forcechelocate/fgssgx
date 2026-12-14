// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Activity, Loader2, RefreshCw } from 'lucide-react';
import api from '@/api/client';


import { api9r, EmptyState, ErrorState, formatNumber, formatCost } from './shared';

export default function Usage() {
    const { t } = useTranslation();
    const [period, setPeriod] = useState('7d');
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(true);

    const load = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const [chart, stats] = await Promise.all([
                api9r(`/usage/chart?period=${period}`),
                api9r(`/usage/stats?period=${period}`)
            ]);
            setData({ chart: Array.isArray(chart) ? chart : chart?.data || [], stats: stats || {} });
        } catch { setError('request_failed'); } finally { setLoading(false); }
    }, [period]);

    useEffect(() => { load(); }, [load]);

    const points = data?.chart || [];
    const totals = data?.stats || {};
    const providerRows = Object.entries(totals.byProvider || {}).sort(([, left], [, right]) => Number(right.requests || 0) - Number(left.requests || 0));
    const recentRequests = totals.recentRequests || [];
    const maxValue = Math.max(1, ...points.map(point => Number(point.tokens || 0)));

    return (
        <div className="space-y-4">
            <div className="flex gap-2">
                {['24h', '7d', '30d'].map(value => (
                    <button key={value} type="button" onClick={() => setPeriod(value)} className={period === value ? 'btn-primary text-[10px]' : 'btn-secondary text-[10px]'}>{value}</button>
                ))}
                <button type="button" onClick={load} className="btn-secondary ml-auto p-2" aria-label={t('dashboard.common.refresh', 'Refresh')}><RefreshCw size={14} /></button>
            </div>
            {loading ? <div className="flex justify-center py-10"><Loader2 size={24} className="animate-spin text-brand-400" /></div>
                : error ? <ErrorState retry={load} />
                    : (
                        <>
                            <div className="grid grid-cols-2 gap-2">
                                {[
                                    ['Requests', totals.totalRequests || 0],
                                    ['Tokens', Number(totals.totalPromptTokens || 0) + Number(totals.totalCompletionTokens || 0)],
                                    ['Input', totals.totalPromptTokens || 0],
                                    ['Cost', formatCost(totals.totalCost || 0)]
                                ].map(([label, value]) => (
                                    <div key={label} className="stat-card p-3">
                                        <p className="text-[9px] uppercase tracking-wide text-surface-200/40">{label}</p>
                                        <p className="mt-1 text-lg font-bold text-surface-100">{typeof value === 'string' ? value : formatNumber(value)}</p>
                                    </div>
                                ))}
                            </div>
                            {!points.length ? <EmptyState icon={Activity} title={t('dashboard.chatPage.noUsage', 'No usage yet')} description={t('dashboard.chatPage.noUsageDesc', 'Requests made from dashboard and Telegram will appear here.')} />
                                : (
                                    <div className="glass-card p-3">
                                        <div className="flex h-32 items-end gap-1">
                                            {points.slice(-30).map((point, index) => (
                                                <div key={`${point.label || index}-${index}`} title={`${point.label || ''}: ${formatNumber(point.tokens)} tokens, ${formatCost(point.cost)}`} className="min-w-0 flex-1 rounded-t bg-brand-500/70" style={{ height: `${Math.max(4, (Number(point.tokens || 0) / maxValue) * 100)}%` }} />
                                            ))}
                                        </div>
                                    </div>
                                )}
                            {providerRows.length > 0 && (
                                <div className="glass-card p-3">
                                    <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-surface-200/45">{t('dashboard.chatPage.usageByProvider', 'Provider breakdown')}</p>
                                    <div className="space-y-2">
                                        {providerRows.map(([provider, value]) => (
                                            <div key={provider} className="grid grid-cols-[1fr_auto_auto] gap-3 text-[10px] text-surface-200/65">
                                                <span className="truncate font-medium text-surface-100">{provider}</span>
                                                <span>{formatNumber(value.requests)} req</span>
                                                <span>{formatNumber(Number(value.promptTokens || 0) + Number(value.completionTokens || 0))} tok · {formatCost(value.cost)}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                            {recentRequests.length > 0 && (
                                <div className="glass-card p-3">
                                    <p className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-surface-200/45">{t('dashboard.chatPage.recentRequests', 'Recent requests')}</p>
                                    <div className="max-h-48 space-y-2 overflow-auto">
                                        {recentRequests.slice(0, 12).map((request, index) => (
                                            <div key={`${request.timestamp || index}-${index}`} className="flex items-center gap-2 text-[9px] text-surface-200/50">
                                                <span className={request.status === 'ok' ? 'badge badge-success text-[8px]' : 'badge badge-danger text-[8px]'}>{request.status || '—'}</span>
                                                <span className="min-w-0 flex-1 truncate">{request.provider} / {request.model}</span>
                                                <span>{formatNumber(Number(request.promptTokens || 0) + Number(request.completionTokens || 0))} tok</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </>
                    )}
        </div>
    );
}

