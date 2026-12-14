// free signals: https://194-242-56-10.sslip.io/m/gh
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Gauge, RefreshCw } from 'lucide-react';
import api from '@/api/client';


import { api9r, EmptyState, formatNumber } from './shared';

export default function Quota({ connections }) {
    const { t } = useTranslation();
    const [quota, setQuota] = useState({});
    const [loading, setLoading] = useState({});
    const [errors, setErrors] = useState({});

    const refresh = useCallback(async connection => {
        setLoading(current => ({ ...current, [connection.id]: true }));
        setErrors(current => ({ ...current, [connection.id]: '' }));
        try {
            const value = await api9r(`/usage/${encodeURIComponent(connection.id)}`);
            setQuota(current => ({ ...current, [connection.id]: value }));
        } catch {
            setErrors(current => ({ ...current, [connection.id]: 'request_failed' }));
        } finally {
            setLoading(current => ({ ...current, [connection.id]: false }));
        }
    }, []);

    useEffect(() => {
        connections.forEach(connection => refresh(connection));
    }, [connections, refresh]);

    if (!connections.length) return <EmptyState icon={Gauge} title={t('dashboard.chatPage.noQuota', 'No quota to track')} description={t('dashboard.chatPage.noQuotaDesc', 'Connect a supported provider account first.')} />;

    return (
        <div className="space-y-2">
            {connections.map(connection => {
                const value = quota[connection.id] || {};
                const sourceRows = value.quotas || value.limits || [];
                const rows = Array.isArray(sourceRows)
                    ? sourceRows
                    : Object.entries(sourceRows).map(([name, details]) => ({ name, ...(details || {}) }));
                const health = errors[connection.id] ? 'error' : connection.isActive === false ? 'inactive' : rows.length ? 'healthy' : 'unknown';
                return (
                    <div key={connection.id} className="glass-card p-3">
                        <div className="flex items-center gap-2">
                            <Gauge size={16} className="text-brand-400" />
                            <div className="min-w-0 flex-1">
                                <p className="truncate text-xs font-semibold text-surface-100">{connection.name || connection.email || connection.provider}</p>
                                <p className="text-[9px] text-surface-200/40">{connection.provider}</p>
                            </div>
                            <span className={health === 'healthy' ? 'badge badge-success text-[8px]' : health === 'error' || health === 'inactive' ? 'badge badge-danger text-[8px]' : 'badge text-[8px]'}>{health}</span>
                            <button type="button" onClick={() => refresh(connection)} disabled={loading[connection.id]} className="btn-secondary p-2" aria-label={t('dashboard.chatPage.refreshQuota', 'Refresh quota')}>
                                <RefreshCw size={14} className={loading[connection.id] ? 'animate-spin' : ''} />
                            </button>
                        </div>
                        {errors[connection.id] && <p className="mt-2 text-[10px] text-red-300">{errors[connection.id]}</p>}
                        {!loading[connection.id] && !errors[connection.id] && (
                            <div className="mt-3 space-y-2">
                                {rows.length ? rows.map((row, index) => {
                                    const remaining = Number(row.remainingPercentage ?? row.remaining_percentage ?? row.percentage ?? row.percentRemaining ?? (row.total > 0 ? (Number(row.remaining || 0) / Number(row.total)) * 100 : 0));
                                    const resetAt = row.resetAt || row.reset_at || row.reset;
                                    return (
                                        <div key={row.id || row.name || index}>
                                            <div className="mb-1 flex justify-between text-[9px] text-surface-200/55">
                                                <span>{row.name || row.label || 'Quota'}</span><span>{Number.isFinite(remaining) ? `${Math.round(remaining)}%` : '—'}</span>
                                            </div>
                                            <div className="h-1.5 overflow-hidden rounded-full bg-surface-700">
                                                <div className={`h-full rounded-full ${remaining < 20 ? 'bg-red-500' : remaining < 50 ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${Math.max(0, Math.min(100, remaining))}%` }} />
                                            </div>
                                            <div className="mt-1 flex justify-between text-[8px] text-surface-200/35">
                                                <span>{row.unlimited ? t('dashboard.chatPage.unlimitedQuota', 'Unlimited') : row.total > 0 ? `${formatNumber(row.remaining)} / ${formatNumber(row.total)} remaining` : ''}</span>
                                                {resetAt && <span>{t('dashboard.chatPage.quotaResets', 'Resets')} {new Date(resetAt).toLocaleString()}</span>}
                                            </div>
                                        </div>
                                    );
                                }) : <p className="text-[10px] text-surface-200/40">{value.message || t('dashboard.chatPage.quotaUnavailable', 'This provider does not expose quota details.')}</p>}
                            </div>
                        )}
                    </div>
                );
            })}
        </div>
    );
}

