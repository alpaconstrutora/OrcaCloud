/**
 * Harness: o MarketPainelMercado de produção, sem mock de componente, dentro de uma
 * casca com a MESMA largura útil do app (barra lateral de 260px + `<main>` com
 * `p-4 md:p-6` e o gutter da barra de rolagem, components/Layout.tsx).
 *
 * Os anúncios chegam por `window.__FIXTURE__`, que o passeio.mjs injeta a partir de
 * um arquivo FORA do repositório (o repositório é público: dado de anúncio não entra
 * aqui). As consultas do painel (saídas do ar, CUB) são respondidas pelo passeio
 * (page.route). Sem login.
 *
 * Plano: docs/planos/2026-12-13-opura-market-painel-do-mercado.md
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import '../../../index.css';
import MarketPainelMercado from '../../../components/market/MarketPainelMercado';
import { ToastProvider } from '../../../components/ui/toast';
import { ConfirmProvider } from '../../../components/ui/confirm';
import { imovibService } from '../../../services/imovibService';
import { useStore } from '../../../store/useStore';
import type { OpuraMarketListing, OpuraMarketNeighborhood } from '../../../types';
import { REGRAS_PADRAO, reguaComLimites, type LimitesDaRegua } from '../../../utils/opuraMarketVocacao';

interface Fixture {
    cidade: { id: string; uf: string; nome?: string };
    bairros: OpuraMarketNeighborhood[];
    anuncios: OpuraMarketListing[];
    /** Regras da Praça simuladas (limites de apartamento e de casa); ausente = nenhuma salva. */
    limites?: { apartamento: LimitesDaRegua; casa: LimitesDaRegua | null };
}
const fx = (window as unknown as { __FIXTURE__: Fixture }).__FIXTURE__;
const regras = fx.limites
    ? { organizationId: 'harness', cityId: fx.cidade.id, rules: reguaComLimites(fx.limites.apartamento, REGRAS_PADRAO), rulesCasa: fx.limites.casa ? reguaComLimites(fx.limites.casa, []) : null }
    : null;

// "Enviar ao estudo de viabilidade" (plano 2026-12-14, F2): estudos de mentira e gravação em
// memória (window.__ENVIADAS__), sem banco. Usuário admin da org do harness.
useStore.setState({
    organizations: [{ id: 'harness', name: 'Org do harness', members: [{ email: 'harness@exemplo.test', role: 'admin' }] }],
    activeOrganizationId: 'harness', activeEmpresaId: null, session: { user: { email: 'harness@exemplo.test' } },
} as never);
const svc = imovibService as unknown as Record<string, unknown>;
svc.getStudies = async () => [
    { id: 'estudo-1', name: 'Estudo do harness', organization_id: 'harness' },
    { id: 'estudo-2', name: 'Outro estudo', organization_id: 'harness' },
];
svc.salvarLeituras = async (studyId: string, ls: Record<string, unknown>[]) => {
    const w = window as unknown as { __ENVIADAS__?: unknown[] };
    const linhas = ls.map((l, i) => ({ ...l, id: `l${i}`, study_id: studyId }));
    w.__ENVIADAS__ = [...(w.__ENVIADAS__ ?? []), ...linhas];
    return linhas;
};

// "Enviar como comparável" (F3): o estudo-1 já tem um comparável sem vínculo; gravação em window.__COMPARAVEIS__.
svc.listarComparaveis = async (studyId: string) => ((window as unknown as { __COMPARAVEIS__?: { study_id: string }[] }).__COMPARAVEIS__ ?? []).filter(c => c.study_id === studyId);
svc.salvarComparaveis = async (ls: Record<string, unknown>[]) => {
    const w = window as unknown as { __COMPARAVEIS__?: unknown[] };
    const linhas = ls.map((c, i) => ({ ...c, id: `c${(w.__COMPARAVEIS__?.length ?? 0) + i}` }));
    w.__COMPARAVEIS__ = [...(w.__COMPARAVEIS__ ?? []), ...linhas];
    return linhas;
};

function Casca() {
    const [evento, setEvento] = React.useState('');
    return (
        <div className="flex h-screen bg-gray-50">
            <aside className="hidden md:block w-[260px] shrink-0 bg-[#1a1a1a] border-r" aria-label="Menu (casca do harness)" />
            <main className="flex-1 overflow-y-auto [scrollbar-gutter:stable] p-4 md:p-6 relative">
                <span data-evento={evento} hidden />
                <MarketPainelMercado
                    listings={fx.anuncios.map(a => ({ ...a, price: Number(a.price), pricePerM2: a.pricePerM2 == null ? null : Number(a.pricePerM2) }))}
                    neighborhoods={fx.bairros}
                    cityId={fx.cidade.id}
                    nomeDaPraca={fx.cidade.nome ?? 'Praça'}
                    fonte={null}
                    uf={fx.cidade.uf}
                    cityConfig={regras}
                    filtroFonte={<select aria-label="Fonte" className="h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-xs font-semibold text-slate-600"><option>Todas as fontes</option></select>}
                    onDetalhes={(l) => setEvento(`detalhes:${l.id}`)}
                    onVerNaTabela={(f) => setEvento(`tabela:${JSON.stringify(f)}`)}
                    onRemoverRepetidos={(g) => setEvento(`repetidos:${g.reduce((s, x) => s + x.remover.length, 0)}`)}
                />
            </main>
        </div>
    );
}

createRoot(document.getElementById('raiz')!).render(<ToastProvider><ConfirmProvider><Casca /></ConfirmProvider></ToastProvider>);
