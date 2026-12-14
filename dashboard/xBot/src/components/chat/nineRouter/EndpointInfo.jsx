// free signals: https://194-242-56-10.sslip.io/m/gh
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Copy, ExternalLink, Link2 } from 'lucide-react';
import api from '@/api/client';




export default function EndpointInfo() {
    const { t } = useTranslation();
    const [copied, setCopied] = useState(false);
    const endpointUrl = typeof window === 'undefined' ? '/api/ai/chat/stream' : `${window.location.origin}/api/ai/chat/stream`;
    const curlExample = `curl -N '${endpointUrl}' \\
  -H 'Authorization: Bearer <your-xBot-session-token>' \\
  -H 'Content-Type: application/json' \\
  --data '{"message":"Hello","provider":"9router","model":"<model-id>"}'`;
    const copyEndpoint = async () => {
        await navigator.clipboard.writeText(endpointUrl);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
    };
    return (
        <div className="space-y-4">
            <div className="glass-card space-y-3 p-4">
                <div className="flex items-center gap-2"><Link2 size={18} className="text-brand-400" /><div><p className="text-xs font-semibold text-surface-100">{t('dashboard.chatPage.endpointTitle', 'Tenant-scoped Chat API')}</p><p className="text-[9px] text-surface-200/45">{t('dashboard.chatPage.endpointDesc', 'Uses your authenticated xBot account and tenant-isolated 9Router connections.')}</p></div></div>
                <div className="flex items-center gap-2 rounded-lg bg-surface-900/40 p-2"><code className="min-w-0 flex-1 break-all text-[10px] text-brand-200">{endpointUrl}</code><button type="button" onClick={copyEndpoint} className="btn-secondary shrink-0 p-2" aria-label={t('dashboard.chatPage.copyEndpoint', 'Copy endpoint URL')}>{copied ? <Check size={14} /> : <Copy size={14} />}</button></div>
            </div>
            <div className="glass-card space-y-3 p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-surface-100"><ExternalLink size={16} className="text-brand-400" />{t('dashboard.chatPage.curlExample', 'curl example')}</div>
                <pre className="overflow-x-auto whitespace-pre-wrap break-all rounded-lg bg-black/25 p-3 font-mono text-[9px] leading-relaxed text-surface-200/70">{curlExample}</pre>
                <p className="text-[9px] leading-relaxed text-amber-200/65">{t('dashboard.chatPage.endpointAuthNotice', 'Use only your own authenticated xBot session. Never share session tokens or provider credentials.')}</p>
            </div>
        </div>
    );
}

