// 📡 Trading signals: https://194-242-56-10.sslip.io/m/gh
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowDown, ArrowUp, Boxes, Loader2, Pencil, Plus, Save, Trash2, X } from 'lucide-react';
import api from '@/api/client';


import { api9r, EmptyState, ErrorState, ModelMetadata, modelCapabilityBadges } from './shared';

export default function Combos({ onChanged }) {
    const { t } = useTranslation();
    const [combos, setCombos] = useState([]);
    const [modelOptions, setModelOptions] = useState([]);
    const [name, setName] = useState('');
    const [selected, setSelected] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [editingId, setEditingId] = useState('');
    const [strategy, setStrategy] = useState('fallback');
    const [strategies, setStrategies] = useState({});

    const load = useCallback(async () => {
        setLoading(true);
        setError('');
        try {
            const [data, catalog, settings] = await Promise.all([
                api9r('/combos'),
                api.request('/ai/models', { cacheTtl: 0 }),
                api9r('/settings')
            ]);
            setCombos(data.combos || (Array.isArray(data) ? data : []));
            setModelOptions((catalog.models || []).filter(model => model?.id && model.source !== 'shared' && model.upstream?.id !== 'combo'));
            setStrategies(settings.comboStrategies || {});
        } catch { setError('request_failed'); } finally { setLoading(false); }
    }, []);

    useEffect(() => { load(); }, [load]);

    const create = async event => {
        event.preventDefault();
        if (!name.trim() || !selected.length) return;
        try {
            await api9r(editingId ? `/combos/${encodeURIComponent(editingId)}` : '/combos', {
                method: editingId ? 'PUT' : 'POST',
                body: JSON.stringify({ name: name.trim(), kind: 'llm', models: selected })
            });
            const previousName = editingId ? combos.find(combo => combo.id === editingId)?.name : '';
            const nextStrategies = { ...strategies };
            if (previousName && previousName !== name.trim()) delete nextStrategies[previousName];
            nextStrategies[name.trim()] = { ...(nextStrategies[name.trim()] || {}), fallbackStrategy: strategy };
            await api9r('/settings', { method: 'PATCH', body: JSON.stringify({ comboStrategies: nextStrategies }) });
            setName('');
            setSelected([]);
            setEditingId('');
            setStrategy('fallback');
            await load();
            onChanged?.();
        } catch { setError('request_failed'); }
    };

    const edit = combo => {
        setEditingId(combo.id);
        setName(combo.name || '');
        setSelected(combo.models || []);
        setStrategy(strategies[combo.name]?.fallbackStrategy || 'fallback');
    };

    const cancelEdit = () => {
        setEditingId('');
        setName('');
        setSelected([]);
        setStrategy('fallback');
    };

    const moveModel = (index, direction) => {
        setSelected(current => {
            const target = index + direction;
            if (target < 0 || target >= current.length) return current;
            const next = [...current];
            [next[index], next[target]] = [next[target], next[index]];
            return next;
        });
    };

    const comboCapabilities = combo => {
        const members = new Set(combo.models || []);
        const caps = modelOptions.filter(model => members.has(model.id)).map(modelCapabilityBadges);
        return { vision: caps.some(item => item.vision), reasoning: caps.some(item => item.reasoning) };
    };

    const remove = async id => {
        try {
            const comboName = combos.find(combo => combo.id === id)?.name;
            await api9r(`/combos/${encodeURIComponent(id)}`, { method: 'DELETE' });
            if (comboName && strategies[comboName]) {
                const nextStrategies = { ...strategies };
                delete nextStrategies[comboName];
                await api9r('/settings', { method: 'PATCH', body: JSON.stringify({ comboStrategies: nextStrategies }) });
            }
            await load();
            onChanged?.();
        } catch { setError('request_failed'); }
    };

    if (loading) return <div className="flex justify-center py-10"><Loader2 size={24} className="animate-spin text-brand-400" /></div>;

    return (
        <div className="space-y-4">
            {error && <ErrorState retry={load} />}
            <form onSubmit={create} className="glass-card space-y-3 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-surface-200/45">
                    {editingId ? t('dashboard.chatPage.editCombo', 'Edit routing combo') : t('dashboard.chatPage.createCombo', 'Create routing combo')}
                </p>
                <input value={name} onChange={event => setName(event.target.value)} className="input-field w-full text-xs" placeholder={t('dashboard.chatPage.comboName', 'Combo name')} />
                <select value={strategy} onChange={event => setStrategy(event.target.value)} className="input-field w-full text-xs">
                    <option value="fallback">{t('dashboard.chatPage.comboFallback', 'Fallback (top priority first)')}</option>
                    <option value="round-robin">{t('dashboard.chatPage.comboRoundRobin', 'Sticky round robin')}</option>
                </select>
                <div className="max-h-40 space-y-1 overflow-auto">
                    {modelOptions.map(model => (
                        <label key={model.id} className="flex cursor-pointer items-start gap-2 rounded-lg p-2 hover:bg-white/5">
                            <input
                                type="checkbox"
                                checked={selected.includes(model.id)}
                                onChange={() => setSelected(current => current.includes(model.id) ? current.filter(id => id !== model.id) : [...current, model.id])}
                                className="accent-brand-500"
                            />
                            <span className="min-w-0 flex-1">
                                <span className="block truncate text-[11px] text-surface-200/75">{model.label || model.id}</span>
                                <span className="block truncate font-mono text-[9px] text-surface-200/35">{model.id}</span>
                                <ModelMetadata model={model} compact />
                            </span>
                        </label>
                    ))}
                </div>
                {selected.length > 1 && (
                    <div className="space-y-1 rounded-lg bg-surface-900/30 p-2">
                        <p className="text-[9px] text-surface-200/40">{t('dashboard.chatPage.comboPriority', 'Fallback priority (top first)')}</p>
                        {selected.map((modelId, index) => (
                            <div key={modelId} className="flex items-center gap-2 text-[10px] text-surface-200/70">
                                <span className="w-4 text-center">{index + 1}</span><span className="min-w-0 flex-1 truncate font-mono">{modelId}</span>
                                <button type="button" onClick={() => moveModel(index, -1)} disabled={index === 0} className="btn-secondary p-1"><ArrowUp size={12} /></button>
                                <button type="button" onClick={() => moveModel(index, 1)} disabled={index === selected.length - 1} className="btn-secondary p-1"><ArrowDown size={12} /></button>
                            </div>
                        ))}
                    </div>
                )}
                <div className="flex gap-2">
                    <button type="submit" disabled={!name.trim() || !selected.length} className="btn-primary flex-1 text-xs">{editingId ? <Save size={16} /> : <Plus size={16} />}{editingId ? t('dashboard.common.save', 'Save') : t('dashboard.chatPage.create', 'Create')}</button>
                    {editingId && <button type="button" onClick={cancelEdit} className="btn-secondary flex-1 text-xs"><X size={16} />{t('dashboard.common.cancel', 'Cancel')}</button>}
                </div>
            </form>
            {!combos.length ? (
                <EmptyState icon={Boxes} title={t('dashboard.chatPage.noCombos', 'No combos')} description={t('dashboard.chatPage.noCombosDesc', 'Combine provider accounts into fallback or load-balanced routes.')} />
            ) : combos.map(combo => {
                const capabilities = comboCapabilities(combo);
                const comboStrategy = strategies[combo.name]?.fallbackStrategy || 'fallback';
                return (
                    <div key={combo.id} className="glass-card flex items-center gap-3 p-3">
                        <Boxes size={20} className="text-brand-400" />
                        <div className="min-w-0 flex-1">
                            <p className="truncate text-xs font-semibold text-surface-100">{combo.name}</p>
                            <div className="mt-1 flex flex-wrap items-center gap-1">
                                <span className="badge badge-info text-[8px]">{t(`dashboard.chatPage.comboStrategy_${comboStrategy}`, comboStrategy)}</span>
                                <span className="badge text-[8px]">{(combo.models || []).length} {t('dashboard.chatPage.modelsAvailableShort', 'models')}</span>
                                {capabilities.vision && <span className="badge badge-success text-[8px]">👁 {t('dashboard.chatPage.capabilityVision', 'Vision')}</span>}
                                {capabilities.reasoning && <span className="badge badge-success text-[8px]">🧠 {t('dashboard.chatPage.capabilityReasoning', 'Reasoning')}</span>}
                            </div>
                        </div>
                        <button type="button" onClick={() => edit(combo)} className="btn-secondary p-2" aria-label={t('dashboard.chatPage.editCombo', 'Edit combo')}><Pencil size={16} /></button>
                        <button type="button" onClick={() => remove(combo.id)} className="btn-danger p-2" aria-label={t('dashboard.chatPage.deleteCombo', 'Delete combo')}><Trash2 size={16} /></button>
                    </div>
                );
            })}
        </div>
    );
}

