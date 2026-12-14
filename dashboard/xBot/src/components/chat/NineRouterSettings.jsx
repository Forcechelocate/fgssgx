// 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BarChart3, Boxes, Check, Gauge, KeyRound, Link2 } from 'lucide-react';


import Providers from './nineRouter/Providers';
import Combos from './nineRouter/Combos';
import EndpointInfo from './nineRouter/EndpointInfo';
import Usage from './nineRouter/Usage';
import Quota from './nineRouter/Quota';
import PoolModels from './nineRouter/PoolModels';
import { api9r } from './nineRouter/shared';

const SECTIONS = [
    { id: 'models', icon: Boxes, key: 'models' },
    { id: 'providers', icon: KeyRound, key: 'providers' },
    { id: 'combos', icon: Boxes, key: 'combos' },
    { id: 'endpoint', icon: Link2, key: 'endpoint' },
    { id: 'usage', icon: BarChart3, key: 'usage' },
    { id: 'quota', icon: Gauge, key: 'quota' },
];

export default function NineRouterSettings({ onModelsChanged, initialSection = 'providers' }) {
    const { t } = useTranslation();
    const [section, setSection] = useState(initialSection);
    const [connections, setConnections] = useState([]);

    const loadConnections = useCallback(async () => {
        try {
            const data = await api9r('/providers');
            setConnections(data.connections || data.providers || (Array.isArray(data) ? data : []));
        } catch { setConnections([]); }
    }, []);

    useEffect(() => { loadConnections(); }, [loadConnections]);

    const changed = useCallback(() => {
        loadConnections();
        onModelsChanged?.();
    }, [loadConnections, onModelsChanged]);

    const content = useMemo(() => {
        if (section === 'models') return <PoolModels />;
        if (section === 'providers') return <Providers onChanged={changed} />;
        if (section === 'combos') return <Combos onChanged={changed} />;
        if (section === 'endpoint') return <EndpointInfo />;
        if (section === 'usage') return <Usage />;
        return <Quota connections={connections} />;
    }, [changed, connections, section]);

    return (
        <div className="space-y-4">
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface-800/60 p-1 sm:grid-cols-3">
                {SECTIONS.map(item => {
                    const Icon = item.icon;
                    return (
                        <button
                            key={item.id}
                            type="button"
                            onClick={() => setSection(item.id)}
                            className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-[10px] font-medium transition-colors ${
                                section === item.id ? 'bg-brand-500/15 text-brand-400' : 'text-surface-200/50 hover:bg-white/5'
                            }`}
                            aria-pressed={section === item.id}
                        >
                            <Icon size={16} />
                            {item.id === 'models' ? t('dashboard.nineRouter.models') : t(`dashboard.chatPage.nineRouter_${item.key}`, item.key)}
                        </button>
                    );
                })}
            </div>
            {content}
            <div className="flex items-center gap-2 rounded-xl border border-emerald-500/15 bg-emerald-500/10 p-3 text-[9px] text-emerald-200/70">
                <Check size={14} />
                {t('dashboard.chatPage.nineRouterTenantBound', 'Bound to your authenticated Telegram account')}
            </div>
        </div>
    );
}
