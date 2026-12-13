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
import type { OpuraMarketListing, OpuraMarketNeighborhood } from '../../../types';
import { REGRAS_PADRAO, reguaComLimites, type LimitesDaRegua } from '../../../utils/opuraMarketVocacao';

interface Fixture {
    cidade: { id: string; uf: string };
    bairros: OpuraMarketNeighborhood[];
    anuncios: OpuraMarketListing[];
    /** Regras da Praça simuladas (limites de apartamento e de casa); ausente = nenhuma salva. */
    limites?: { apartamento: LimitesDaRegua; casa: LimitesDaRegua | null };
}
const fx = (window as unknown as { __FIXTURE__: Fixture }).__FIXTURE__;
const regras = fx.limites
    ? { organizationId: 'harness', cityId: fx.cidade.id, rules: reguaComLimites(fx.limites.apartamento, REGRAS_PADRAO), rulesCasa: fx.limites.casa ? reguaComLimites(fx.limites.casa, []) : null }
    : null;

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

createRoot(document.getElementById('raiz')!).render(<Casca />);
