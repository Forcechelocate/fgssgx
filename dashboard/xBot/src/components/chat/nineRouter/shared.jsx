// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CircleAlert, RefreshCw, X } from 'lucide-react';
import api from '@/api/client';
import { resolveProviderIcon } from '../providerIcon';

const FEATURED_PROVIDER_IDS = ['codex', 'claude', 'gemini-cli', 'grok-cli', 'github', 'antigravity', 'kiro'];
const EXPIRING_SOON_MS = 7 * 24 * 60 * 60 * 1000;
const PROVIDER_ID_ALIASES = Object.freeze({ gcli: 'grok-cli', gb: 'grok-cli', 'grok-build': 'grok-cli' });

function canonicalProviderId(value) {
    const id = String(value || '').toLowerCase();
    return PROVIDER_ID_ALIASES[id] || id;
}

function connectionHealth(connection) {
    if (connection?.isActive === false) return 'error';
    const status = String(connection?.testStatus || '').toLowerCase();
    if (['error', 'expired', 'unavailable', 'failed'].includes(status)) return 'error';
    const expiresAt = new Date(connection?.expiresAt || 0).getTime();
    if (expiresAt && expiresAt <= Date.now()) return 'error';
    if (expiresAt && expiresAt - Date.now() <= EXPIRING_SOON_MS) return 'expiring';
    return 'active';
}

const healthBadgeClass = health => health === 'active'
    ? 'badge badge-success text-[8px]'
    : health === 'expiring'
        ? 'badge bg-amber-500/15 text-[8px] text-amber-300'
        : 'badge badge-danger text-[8px]';

const api9r = async (path, options = {}) => {
    const method = String(options.method || 'GET').toUpperCase();
    if (['GET', 'HEAD'].includes(method)) return api.request(`/ai/9router${path}`, options);
    const csrf = await api.request('/ai/9router/csrf', { cacheTtl: 0 });
    return api.request(`/ai/9router${path}`, {
        ...options,
        headers: { ...(options.headers || {}), 'X-CSRF-Token': csrf.csrfToken }
    });
};

function ProviderIcon({ provider, size = 24 }) {
    const resolved = resolveProviderIcon(provider);
    const [failed, setFailed] = useState(false);
    const label = provider?.name || provider?.id || '';
    const showAsset = resolved.kind === 'asset' && resolved.src && !failed;
    return (
        <span
            className="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-md bg-white/90 font-bold text-brand-700 ring-1 ring-black/10 dark:bg-surface-100/90"
            style={{ width: size, height: size, fontSize: Math.max(9, Math.floor(size * 0.38)) }}
            title={label}
        >
            {showAsset ? (
                <img
                    src={resolved.src}
                    alt=""
                    aria-hidden="true"
                    width={size}
                    height={size}
                    className="h-full w-full object-contain p-0.5"
                    onError={() => setFailed(true)}
                />
            ) : (
                <span aria-hidden="true">{resolved.text}</span>
            )}
        </span>
    );
}

function safeExternalUrl(value) {
    try {
        const url = new URL(String(value || ''));
        return ['http:', 'https:'].includes(url.protocol) ? url.toString() : '';
    } catch {
        return '';
    }
}

function EmptyState({ icon: Icon, title, description }) {
    return (
        <div className="glass-card p-5 text-center">
            <Icon size={32} className="mx-auto text-surface-200/30" />
            <p className="mt-3 text-xs font-semibold text-surface-100">{title}</p>
            <p className="mt-1 text-[10px] leading-relaxed text-surface-200/45">{description}</p>
        </div>
    );
}

function ErrorState({ retry }) {
    const { t } = useTranslation();
    return (
        <div className="glass-card p-3" role="alert">
            <div className="flex items-start gap-2 text-surface-100">
                <CircleAlert size={16} className="mt-0.5 shrink-0 text-surface-200/60" />
                <p className="text-[11px] leading-relaxed">
                    {t('dashboard.chatPage.nineRouterSafeError', '9Router is temporarily unavailable. Your credentials remain private. Please try again.')}
                </p>
            </div>
            {retry && (
                <button type="button" onClick={retry} className="btn-secondary mt-3 text-[10px]">
                    <RefreshCw size={14} /> {t('dashboard.chatPage.retryAction', 'Retry')}
                </button>
            )}
        </div>
    );
}

const formatNumber = value => Number(value || 0).toLocaleString();
const formatCost = value => Number(value || 0).toLocaleString(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: 4 });

function ModelMetadata({ model, compact = false }) {
    const capabilities = Object.entries(model?.capabilities || {}).filter(([, enabled]) => enabled === true).map(([name]) => name);
    const context = Number(model?.contextLength || model?.context_window || model?.contextWindow || 0);
    const output = Number(model?.maxOutputTokens || model?.max_output_tokens || 0);
    return (
        <span className={`flex flex-wrap gap-1 ${compact ? 'mt-1' : 'mt-1.5'}`}>
            {context > 0 && <span className="badge badge-info text-[8px]">{formatNumber(context)} ctx</span>}
            {output > 0 && <span className="badge badge-info text-[8px]">{formatNumber(output)} out</span>}
            {(model?.category || model?.kind) && <span className="badge text-[8px]">{model.category || model.kind}</span>}
            {capabilities.slice(0, compact ? 3 : 5).map(capability => <span key={capability} className="badge badge-success text-[8px]">{capability}</span>)}
        </span>
    );
}

function modelCapabilityBadges(model) {
    const names = Object.entries(model?.capabilities || {}).filter(([, enabled]) => enabled === true).map(([name]) => name.toLowerCase());
    return {
        vision: names.some(name => /vision|image|multimodal/.test(name)),
        reasoning: names.some(name => /reason|thinking/.test(name))
    };
}


export { canonicalProviderId, connectionHealth, healthBadgeClass, api9r, ProviderIcon, safeExternalUrl, EmptyState, ErrorState, formatNumber, formatCost, ModelMetadata, modelCapabilityBadges, FEATURED_PROVIDER_IDS, EXPIRING_SOON_MS };
