import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import api from '@/api/client';

export default function PersonalAlerts() {
    const { t } = useTranslation();
    const [data, setData] = useState(null);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    useEffect(() => {
        let current = true;
        api.get('/user/alerts').then(r => { if (current) setData(r); })
            .catch(e => { if (current) setError(e.message); });
        return () => { current = false; };
    }, []);
    async function create(event) {
        event.preventDefault();
        const form = event.currentTarget;
        const fields = new FormData(form);
        setSaving(true);
        try {
            const { alert } = await api.post('/user/alerts', Object.fromEntries(fields));
            setData(prev => ({ ...prev, alerts: [alert, ...prev.alerts] }));
            setError('');
            form.reset();
        } catch (e) { setError(e.message); }
        finally { setSaving(false); }
    }
    async function remove(id) {
        if (!confirm(t('dashboard.common.confirm'))) return;
        try {
            await api.delete('/user/alerts/' + id);
            setData(prev => ({ ...prev, alerts: prev.alerts.filter(alert => alert.id !== id) }));
            setError('');
        } catch (e) { setError(e.message); }
    }
    return <section className="space-y-4">
        <h1 className="text-2xl font-bold">{t('dashboard.sidebar.alerts')}</h1>
        {error && <p role="alert">{error}</p>}
        {!data && !error && <p>{t('dashboard.common.loading')}</p>}
        {data && !data.running && <p role="status" className="text-amber-400">{t('dashboard.alertsOffline')}</p>}
        {data?.running && <form onSubmit={create} className="glass-card p-4 space-y-3">
            <p className="text-sm">{t('dashboard.thresholdHint')}</p>
            <div className="grid gap-2 sm:grid-cols-4">
                <input name="symbol" className="input-field" placeholder="OKB" aria-label="Token" required maxLength={40} />
                <select name="direction" className="input-field" aria-label={t('dashboard.sidebar.alerts')}>
                    <option value="above">≥ USD</option>
                    <option value="below">≤ USD</option>
                </select>
                <input name="targetPrice" type="number" step="any" min="0" className="input-field" aria-label="USD" required />
                <button className="btn-primary" disabled={saving || data.alerts.length >= 5}>{t('dashboard.common.create')}</button>
            </div>
        </form>}
        {data?.alerts.length === 0 && <p>{t('dashboard.common.noData')}</p>}
        {data?.alerts.map(alert => <div className="glass-card p-4 flex justify-between items-center" key={alert.id}>
            <strong>{alert.symbol} {alert.direction === 'above' ? '≥' : '≤'} USD {alert.targetPrice}</strong>
            <button className="btn-secondary" onClick={() => remove(alert.id)}>{t('dashboard.common.delete', 'Delete')}</button>
        </div>)}
        <div className="flex flex-wrap gap-3">
            <Link to="/chat" className="btn-primary">{t('dashboard.sidebar.aiChat')}</Link>
            <Link to="/my-groups" className="btn-secondary">{t('dashboard.sidebar.myGroups')}</Link>
        </div>
    </section>;
}
