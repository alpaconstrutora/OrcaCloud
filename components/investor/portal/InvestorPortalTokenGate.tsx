import React from 'react';
import { investorPortalTokenService } from '../../../services/investorPortalTokenService';

const InvestorDashboardPublic = React.lazy(() => import('../../InvestorDashboard'));

/**
 * Entrada do Portal do Investidor pelo token (link público e login por e-mail). Saiu do App.tsx em 29/11/2026 para
 * ter teste (item 26 do plano docs/planos/2026-11-28-portal-investidor-captacao.md: link vencido diz que venceu e
 * quando; o link válido mostra até quando vale). `onLogout` só vem no login por e-mail (16/11/2026): a mesma casca
 * do link, com "Sair".
 */
export const InvestorPortalTokenGate: React.FC<{ token: string; onLogout?: () => void }> = ({ token, onLogout }) => {
  const [state, setState] = React.useState<'loading' | 'ok' | 'error'>('loading');
  const [investorData, setInvestorData] = React.useState<any>(null);
  const [orgId, setOrgId] = React.useState('');
  // Item 26 do plano 2026-11-28 (29/11/2026): validade à vista no portal; link vencido diz que venceu e quando.
  const [validoAte, setValidoAte] = React.useState<string | null>(null);
  const [vencidoEm, setVencidoEm] = React.useState<string | null>(null);

  React.useEffect(() => {
    investorPortalTokenService.getPortalData(token)
      .then(res => {
        if (!res.valid || !res.investor) {
          setVencidoEm(res.reason === 'expired' ? res.expires_at ?? null : null);
          setState('error');
          return;
        }
        setInvestorData(res.investor);
        setOrgId(res.org_id || res.investor.organization_id || '');
        setValidoAte(res.expires_at ?? null);
        setState('ok');
      })
      .catch(() => setState('error'));
  }, [token]);

  if (state === 'loading') return (
    <div className="h-screen flex items-center justify-center bg-blue-50">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
        <p className="text-sm font-black text-blue-700 uppercase tracking-widest">Carregando portal...</p>
      </div>
    </div>
  );

  if (state === 'error') return (
    <div className="h-screen flex items-center justify-center bg-slate-50">
      <div className="text-center space-y-3 p-8">
        <p className="text-4xl">🔒</p>
        {vencidoEm ? (
          <>
            <p className="text-lg font-black text-slate-800">Este link venceu em {new Date(vencidoEm).toLocaleDateString('pt-BR')}</p>
            <p className="text-sm text-slate-500">Peça um novo link a quem enviou este.</p>
          </>
        ) : (
          <>
            <p className="text-lg font-black text-slate-800">Link inválido ou expirado</p>
            <p className="text-sm text-slate-500">Solicite um novo link à construtora.</p>
          </>
        )}
      </div>
    </div>
  );

  // Fora do <Layout> (guard roda antes dele). O gutter §20.2 vem da própria
  // casca standalone do portal (igual ao Portal do Cliente) — não duplicar aqui.
  return (
    <div className="min-h-screen bg-gray-50">
      <React.Suspense fallback={<div className="h-screen flex items-center justify-center"><div className="w-6 h-6 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" /></div>}>
        <InvestorDashboardPublic
          settings={{} as any}
          organizationId={orgId}
          investorProfile={investorData}
          portalToken={token}
          isPreview
          onLogout={onLogout}
          linkValidoAte={onLogout ? null : validoAte}
        />
      </React.Suspense>
    </div>
  );
};

export default InvestorPortalTokenGate;
