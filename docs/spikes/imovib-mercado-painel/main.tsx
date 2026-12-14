/**
 * Harness: o ImovibMercadoDoPainel de produção (Premissas › Mercado), sem mock de
 * componente, na largura útil do app (barra lateral de 260px + `<main>` com `p-4 md:p-6`).
 *
 * Os anúncios chegam por `window.__FIXTURE__` (arquivo FORA do repositório: o
 * repositório é público). Os métodos dos serviços que leem o banco são trocados
 * aqui por leituras da fixture; o CUB é respondido pelo passeio.mjs (page.route).
 * Gravar leituras fica só em memória: o harness prova a leitura e a tela, não a gravação.
 *
 * Plano: docs/planos/2026-12-14-imovib-mercado-do-painel.md
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import '../../../index.css';
import ImovibMercadoDoPainel from '../../../components/ImovibMercadoDoPainel';
import ImovibComparaveisCard from '../../../components/ImovibComparaveisCard';
import ListasDaVersao from '../../../components/investor/portal/ListasDaVersao';
import { versaoPublicadaDoSnapshot, type VersaoPublicada } from '../../../utils/imovibVersoes';
import type { ImovibComparable } from '../../../utils/imovibMercado';
import { ToastProvider } from '../../../components/ui/toast';
import { ConfirmProvider } from '../../../components/ui/confirm';
import { ImovibEdicaoProvider } from '../../../hooks/useImovibEdicao';
import { opuraMarketService } from '../../../services/opuraMarketService';
import { imovibService } from '../../../services/imovibService';
import { baseStudy } from '../../../__tests__/fixtures/imovibEstudos';
import type { ImovibLeituraDoMercado, OpuraMarketListing, OpuraMarketNeighborhood } from '../../../types';
import { REGRAS_PADRAO, reguaComLimites, type LimitesDaRegua } from '../../../utils/opuraMarketVocacao';

interface Fixture {
    cidade: { id: string; nome: string; uf: string };
    bairros: OpuraMarketNeighborhood[];
    anuncios: OpuraMarketListing[];
    limites?: { apartamento: LimitesDaRegua; casa: LimitesDaRegua | null };
}
const fx = (window as unknown as { __FIXTURE__: Fixture }).__FIXTURE__;
const anuncios = fx.anuncios.map(a => ({ ...a, price: Number(a.price), pricePerM2: a.pricePerM2 == null ? null : Number(a.pricePerM2) }));

const m = opuraMarketService as unknown as Record<string, unknown>;
m.listCities = async () => [{ id: fx.cidade.id, name: fx.cidade.nome, state: fx.cidade.uf, country: 'BR', isActive: true, centerLat: null, centerLng: null }];
m.listNeighborhoods = async () => fx.bairros;
m.listListings = async () => anuncios;
m.listarSaidasDoAr = async () => [];
m.listarHistoricoDePreco = async () => [];
m.getCityConfig = async () => (fx.limites
    ? { organizationId: 'harness', cityId: fx.cidade.id, rules: reguaComLimites(fx.limites.apartamento, REGRAS_PADRAO), rulesCasa: fx.limites.casa ? reguaComLimites(fx.limites.casa, []) : null }
    : null);

// F4: o passeio-atualizar.mjs semeia leituras antigas em window.__LEITURAS__.
const gravadas: ImovibLeituraDoMercado[] = [...((window as unknown as { __LEITURAS__?: ImovibLeituraDoMercado[] }).__LEITURAS__ ?? [])];
(window as unknown as { __GRAVADAS__: ImovibLeituraDoMercado[] }).__GRAVADAS__ = gravadas;
const s = imovibService as unknown as Record<string, unknown>;
s.listarLeituras = async () => [...gravadas];
s.salvarLeituras = async (studyId: string, ls: Omit<ImovibLeituraDoMercado, 'id'>[]) => {
    const novas = ls.map((l, i) => ({ ...l, id: `h${gravadas.length + i}`, study_id: studyId, lida_em: new Date().toISOString(), criado_por: null, ordem: gravadas.length + i, created_at: new Date().toISOString() }) as ImovibLeituraDoMercado);
    gravadas.push(...novas);
    return novas;
};

s.atualizarLeitura = async (id: string, l: Partial<ImovibLeituraDoMercado>) => {
    const i = gravadas.findIndex(x => x.id === id);
    gravadas[i] = { ...gravadas[i], ...l, lida_em: new Date().toISOString() };
    return gravadas[i];
};

s.marcarLeituraParaInvestidor = async (id: string, mostrar: boolean) => {
    const i = gravadas.findIndex(x => x.id === id);
    gravadas[i] = { ...gravadas[i], no_portal_investidor: mostrar };
};

// Comparáveis (F3): em memória; window.__COMPARAVEIS__ para o passeio conferir.
const comparaveis: ImovibComparable[] = [];
(window as unknown as { __COMPARAVEIS__: ImovibComparable[] }).__COMPARAVEIS__ = comparaveis;
s.listarComparaveis = async () => [...comparaveis];
s.salvarComparaveis = async (ls: Omit<ImovibComparable, 'id'>[]) => {
    const novos = ls.map((c, i) => ({ ...c, id: `c${comparaveis.length + i}` }) as ImovibComparable);
    comparaveis.push(...novos);
    return novos;
};

// Como o Garden Cambuhy: torres a R$ 8.000/m², sem Empreendimento no harness (praça e bairro escolhidos no estudo).
const centro = fx.bairros.find(b => b.name === 'Centro')!;
const estudo = {
    ...baseStudy({}), name: 'Garden Cambuhy (harness)', organization_id: 'harness',
    blocks: baseStudy({}).blocks.map(b => ({ ...b, sales_price_sqm: 8_000 })),
};

/** F5: o que o investidor veria se a versão fosse congelada agora (as mesmas funções do portal). */
function PreviaDoPortal() {
    const [vp, setVp] = React.useState<VersaoPublicada | null>(null);
    const montar = () => setVp(versaoPublicadaDoSnapshot({ ...estudo, relatorio: { leituras: [...gravadas] } } as never,
        { id: 'v', label: 'Harness', created_at: new Date().toISOString() }, { name: null, logo_url: null }));
    return (
        <section aria-label="Prévia do portal (harness)" className="space-y-3">
            <button type="button" onClick={montar} className="h-9 px-3.5 bg-white border border-gray-200 rounded-[6px] text-[13px]">Ver como o investidor</button>
            {vp && <ListasDaVersao versaoPublicada={vp} vazioVisivel />}
        </section>
    );
}

function Casca() {
    const [lugar, setLugar] = React.useState<{ c: string | null; b: string | null }>({ c: fx.cidade.id, b: centro.id });
    return (
        <div className="flex h-screen bg-gray-50">
            <aside className="hidden md:block w-[260px] shrink-0 bg-[#1a1a1a] border-r" aria-label="Menu (casca do harness)" />
            <main className="flex-1 overflow-y-auto [scrollbar-gutter:stable] p-4 md:p-6 relative space-y-6">
                <ImovibMercadoDoPainel study={estudo as never} marketCityId={lugar.c} marketNeighborhoodId={lugar.b}
                    onEscolherLugar={(c, b) => setLugar({ c, b })} />
                <ImovibComparaveisCard study={estudo as never} onUsarVso={() => undefined} tipoDaCurva="linear"
                    marketCityId={lugar.c} marketNeighborhoodId={lugar.b} />
                <PreviaDoPortal />
            </main>
        </div>
    );
}

createRoot(document.getElementById('raiz')!).render(
    <ToastProvider><ConfirmProvider><ImovibEdicaoProvider value={{ pode: true, motivo: '' }}><Casca /></ImovibEdicaoProvider></ConfirmProvider></ToastProvider>,
);
