import React from 'react';
import { linhasDoAcompanhamento, mesDoMovimento, type RealizadoDoInvestidor } from '../../../utils/acompanhamentoDoInvestidor';
import type { OportunidadeNaVitrine } from '../../../utils/oportunidadeNumerosDaVersao';
import { fmtBRL, PortalLoading } from '../../portal/PortalKit';
import { CartaoDaObraAoVivo, type ObraAoVivo } from '../ApresentacaoDaOportunidade';

/**
 * Aba "Acompanhamento" da oportunidade no portal (Fase D1 do plano 2026-11-21-portal-do-investidor-consolidacao):
 * previsto da versão publicada × realizado (custo e entradas conciliados da obra, vendas pela parte de cada
 * unidade, avanço físico). Só totais — nenhum lançamento nem negociação individual.
 */
const fmt = (v: number | null, formato: 'moeda' | 'unidades' | 'pct') =>
    v == null ? '—' : formato === 'moeda' ? fmtBRL(v) : formato === 'pct' ? `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%` : v.toLocaleString('pt-BR');

/**
 * `ler`: pelo link (token) ou pela sessão do gestor — PortalOportunidadeDetalhe decide (F4 do plano 2026-11-25). Estável.
 * `obra`: a obra ao vivo (avanço e marcos), em cima — veio da Apresentação em 30/11/2026, a pedido do usuário.
 */
const PortalAcompanhamento: React.FC<{ op: OportunidadeNaVitrine; ler: () => Promise<RealizadoDoInvestidor | null>; obra?: ObraAoVivo | null }> = ({ op, ler, obra }) => (
    <div className="space-y-5">
        {obra && <CartaoDaObraAoVivo obra={obra} />}
        <PrevistoRealizado op={op} ler={ler} />
    </div>
);

const PrevistoRealizado: React.FC<{ op: OportunidadeNaVitrine; ler: () => Promise<RealizadoDoInvestidor | null> }> = ({ op, ler }) => {
    const [dados, setDados] = React.useState<RealizadoDoInvestidor | null | undefined>(undefined);
    const [erro, setErro] = React.useState<string | null>(null);

    React.useEffect(() => {
        if (!op.id) return;
        let vivo = true;
        ler()
            .then(d => { if (vivo) setDados(d); })
            .catch(e => { if (vivo) { setDados(null); setErro((e as Error).message); } });
        return () => { vivo = false; };
    }, [op.id, ler]);

    if (dados === undefined) return <PortalLoading label="Carregando o acompanhamento..." />;
    if (erro) return <p role="alert" className="text-sm text-[#5F6573]">{erro}</p>;
    if (!dados) return <p className="text-sm text-[#5F6573]">Esta oportunidade ainda não tem empreendimento vinculado para acompanhar.</p>;

    const linhas = linhasDoAcompanhamento({ vgv: op.vgv, custo_total: op.custo_total, custo_so_obra_e_terreno: op.custo_so_obra_e_terreno }, dados);
    return (
        <div className="space-y-3">
            {/* Item 16 do plano 2026-11-28: dizer de quando são os números (último mês com lançamento conciliado). */}
            {dados.obra_nome && (
                <p className="text-[13px] text-[#5F6573]">
                    Obra: <span className="text-[#1F2430] font-medium">{dados.obra_nome}</span> · custo e entradas conciliados
                    {mesDoMovimento(dados.movimento_ate) ? ` até ${mesDoMovimento(dados.movimento_ate)}` : ''}
                </p>
            )}
            <ul className="divide-y divide-[#F4F4F6] border border-[#ECECEF] rounded-[10px]" aria-label="Previsto × realizado">
                {linhas.map(l => (
                    <li key={l.rotulo} className="px-4 py-3 space-y-1.5">
                        <div className="flex items-center justify-between gap-3 text-sm">
                            <span className="text-[#1F2430] font-medium">{l.rotulo}</span>
                            <span className="text-[#5F6573] tabular-nums">{fmt(l.realizado, l.formato)} <span className="text-[#5F6573]">de {fmt(l.previsto, l.formato)}</span></span>
                        </div>
                        {l.fracao != null && (
                            <div className="h-1.5 bg-[#F4F4F6] rounded-full overflow-hidden" aria-hidden>
                                <div className="h-full bg-[#2F6FED] rounded-full" style={{ width: `${Math.min(100, l.fracao * 100)}%` }} />
                            </div>
                        )}
                    </li>
                ))}
            </ul>
        </div>
    );
};

export default PortalAcompanhamento;
