// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshCw, Loader2 } from 'lucide-react';
import api from '@/api/client';

export default function PoolModels() {
    const { t } = useTranslation();
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);
    const [query, setQuery] = useState('');
    const [revision, setRevision] = useState(0);
    const label = key => t(`dashboard.nineRouter.${key}`);
    useEffect(() => {
        let active = true;
        setLoading(true);
        setError(false);
        Promise.allSettled([
            api.request('/ai/pool-status', { cacheTtl: 0 }),
            api.request('/ai/models', { cacheTtl: 0 })
        ]).then(([pool, catalog]) => {
            if (!active) return;
            setData({ pool: pool.status === 'fulfilled' ? pool.value : { state: 'unavailable' },
                models: catalog.status === 'fulfilled' ? catalog.value.models || [] : [] });
            setError(catalog.status === 'rejected');
            setLoading(false);
        });
        return () => { active = false; };
    }, [revision]);
    const pool = data?.pool;
    const rows = (data?.models || []).filter(model => `${model.id} ${model.label || ''}`.toLowerCase().includes(query.toLowerCase()));
    return <section className="space-y-4">
        <div className="flex items-center justify-between gap-2">
            <h3 className="font-semibold">{label('models')}</h3>
            <button type="button" className="btn-secondary" disabled={loading} onClick={() => setRevision(value => value + 1)}>
                {loading ? <Loader2 size={20} className="animate-spin" /> : <RefreshCw size={20} />}{label('refresh')}
            </button>
        </div>
        {loading ? <p role="status">{label('loading')}</p> : <>
            <div className="glass-card p-4 space-y-2">
                <h4 className="font-semibold">{label('shared')}</h4>
                <p className="badge badge-info">{label(pool?.state || 'unavailable')}</p>
                <p className="text-sm">{label('privacy')}</p>
                {pool?.usage && <>
                    <p>{label('requests')}: {pool.usage.requests} / {pool.usage.dailyRequests}</p>
                    <p>{label('tokens')}: {pool.usage.tokens.toLocaleString()} / {pool.usage.dailyTokens.toLocaleString()}</p>
                    <p className="text-sm">{label('reset')}: {pool.usage.day} (UTC)</p>
                    {pool.aggregate && <div className="border-t border-surface-200/20 pt-2">
                        <h4 className="font-semibold">{label('aggregate')}</h4>
                        <p>{label('requests')}: {pool.aggregate.requests} · {label('tokens')}: {pool.aggregate.tokens.toLocaleString()}</p>
                    </div>}
                </>}
            </div>
            {error && <p role="alert" className="badge badge-warning">{label('unavailable')}</p>}
            <input className="input-field w-full" aria-label={label('search')} placeholder={label('search')} value={query} onChange={event => setQuery(event.target.value)} />
            {!rows.length && <p>{label('empty')}</p>}
            {['private', 'shared'].map(source => {
                const models = rows.filter(model => (model.source || 'private') === source);
                return models.length > 0 && <div key={source} className="space-y-2">
                    <h4 className="font-semibold">{label(source)}</h4>
                    {models.map(model => <div key={model.id} className="glass-card p-3 min-w-0">
                        <p className="font-medium break-words">{model.label || model.id}</p>
                        <p className="text-xs break-all">{model.id}</p>
                        <span className="badge badge-info">{label(source)}</span>
                    </div>)}
                </div>;
            })}
        </>}
    </section>;
}
