import React from 'react';
import type {
    InspecaoAprovada, ItemControlado, NivelSiac, ProcedimentoResumo, RecebimentoConferido, TipoItemControlado,
} from '../../types/qualidadeSiac';
import { MINIMO_MATERIAIS, contarAplicados, contarMateriais, metaDoNivel, procedimentoConta } from '../../utils/qualidadeSiac';
import { MOTIVO_SEM_EDICAO_QUALIDADE } from '../../utils/permissaoQualidadeSiac';

/**
 * "Quanto falta para o nível" — o painel ACIMA da lista controlada (guia §6.14: nada abaixo
 * de tabela). Regras de docs/planos/2026-11-25-qualidade-siac-pbqph.md, "Regras de cálculo da tela":
 *
 *  - N = itens ATIVOS do tipo (dispensado sai de N);
 *  - "procedimento aprovado" conta só documento com versão ativa, não arquivado e aprovado depois da
 *    versão ativa (`procedimentoConta`);
 *  - serviços (fase 2): "aplicados com registro" e "em obra em andamento" contam pelas inspeções aprovadas
 *    (`contarAplicados`) dos serviços ativos com procedimento que conta — "N (meta M)". Inspeções que não
 *    puderam ser lidas não viram zero: a linha diz que não contou (o contador que mente);
 *  - materiais (fase 3a): "com registro" e "em obra em andamento" contam pelos recebimentos conferidos
 *    com ficha (`contarMateriais`: aprovado ou aceito com restrição; devolvido e retido não) dos materiais
 *    ativos com procedimento que conta — "N (meta M)". Leitura que falhou: "não contado", nunca zero;
 *  - materiais com menos de 20 ativos mostram o aviso do mínimo do Anexo 4.
 *
 * Nível alvo é POR ORGANIZAÇÃO (REGRA #5): com o topo em "Todas", uma linha por organização, com o
 * nome dela; com uma organização só, o nome não se repete (o topo já diz qual é — guia §18).
 */
export const ROTULO_NIVEL: Record<NivelSiac, string> = { B: 'Nível B', A: 'Nível A' };

const NOME_DO_TIPO: Record<TipoItemControlado, string> = { SERVICO: 'Serviços', MATERIAL: 'Materiais' };

interface Props {
    itens: ItemControlado[];
    niveis: Record<string, NivelSiac>;
    procedimentos: Record<string, ProcedimentoResumo>;
    nomesDasOrgs: Record<string, string>;
    /**
     * Inspeções aprovadas dos SGQs das organizações do painel (`inspecoesAprovadas`, pela RPC
     * `quality_inspecoes_aprovadas_do_sgq`: conta as OEs das SPEs que apontam para o SGQ igual para
     * qualquer membro dele — só contagem, sem nomes nem ids); `contarAplicados` casa pelo serviço,
     * então a lista de várias organizações serve a cada linha.
     */
    inspecoes: InspecaoAprovada[];
    /** A leitura das inspeções falhou: a linha de serviços não conta (nunca um zero que mente). */
    errosInspecoes: Record<string, string>;
    /**
     * Recebimentos conferidos com ficha dos SGQs das organizações do painel (`recebimentosConferidos`,
     * RPC `quality_recebimentos_conferidos_do_sgq` — só contagem); `contarMateriais` casa pelo material.
     */
    conferidos: RecebimentoConferido[];
    /** A leitura dos recebimentos conferidos falhou: a linha de materiais não conta. */
    errosConferidos: Record<string, string>;
    podeEditar: boolean;
    onNivel(orgId: string, nivel: NivelSiac): void;
}

/** A linha de um tipo (serviços ou materiais) para uma organização. */
function linhaDoTipo(
    itens: ItemControlado[], tipo: TipoItemControlado, nivel: NivelSiac, procedimentos: Record<string, ProcedimentoResumo>,
    inspecoes: InspecaoAprovada[] | null, conferidos: RecebimentoConferido[] | null,
): { texto: string; abaixoDoMinimo: string | null } {
    const ativos = itens.filter(i => i.tipo === tipo && i.situacao === 'ATIVO');
    const n = ativos.length;
    const meta = metaDoNivel(n, tipo, nivel);
    const comProcedimentoQueConta = ativos.filter(i =>
        procedimentoConta(i.procedure_document_id ? procedimentos[i.procedure_document_id] ?? null : null));
    let aplicacao: string;
    if (tipo === 'MATERIAL') {
        if (conferidos === null) {
            aplicacao = ` · com registro: não contado (meta ${meta.aplicadosComRegistro})`
                + ` · em obra em andamento: não contado (meta ${meta.emObraEmAndamento})`;
        } else {
            // Só conta material ativo com procedimento que conta (mesma regra dos serviços).
            const c = contarMateriais(conferidos, comProcedimentoQueConta);
            aplicacao = ` · com registro: ${c.aplicados} (meta ${meta.aplicadosComRegistro})`
                + ` · em obra em andamento: ${c.emObra} (meta ${meta.emObraEmAndamento})`;
        }
    } else if (inspecoes === null) {
        aplicacao = ` · aplicados com registro: não contado (meta ${meta.aplicadosComRegistro})`
            + ` · em obra em andamento: não contado (meta ${meta.emObraEmAndamento})`;
    } else {
        // Só conta serviço ativo com procedimento que conta (regra do desenho, "Aplicados com registro").
        const c = contarAplicados(inspecoes, comProcedimentoQueConta);
        aplicacao = ` · aplicados com registro: ${c.aplicados} (meta ${meta.aplicadosComRegistro})`
            + ` · em obra em andamento: ${c.emObra} (meta ${meta.emObraEmAndamento})`;
    }
    const texto = `${NOME_DO_TIPO[tipo]} (${n}) · procedimento aprovado ${comProcedimentoQueConta.length}/${meta.comProcedimento}${aplicacao}`;
    const abaixoDoMinimo = tipo === 'MATERIAL' && n < MINIMO_MATERIAIS
        ? `abaixo do mínimo do Anexo 4: ${n} de ${MINIMO_MATERIAIS}`
        : null;
    return { texto, abaixoDoMinimo };
}

export const PainelDoNivel: React.FC<Props> = ({
    itens, niveis, procedimentos, nomesDasOrgs, inspecoes, errosInspecoes, conferidos, errosConferidos, podeEditar, onNivel,
}) => {
    const orgs = React.useMemo(() => {
        const ids = new Set<string>([...Object.keys(niveis), ...itens.map(i => i.organization_id)]);
        return [...ids].sort((a, b) => (nomesDasOrgs[a] ?? a).localeCompare(nomesDasOrgs[b] ?? b, 'pt-BR'));
    }, [itens, niveis, nomesDasOrgs]);

    if (orgs.length === 0) return null;
    const variasOrgs = orgs.length > 1;
    // Uma organização só (a do topo, ou a única com itens): o nível dela entra no título.
    const [unica] = orgs;
    const titulo = variasOrgs ? 'Quanto falta para o nível alvo' : `Quanto falta para o nível ${niveis[unica] ?? 'B'}`;

    return (
        <section aria-label={titulo} className="bg-white rounded-[10px] border border-gray-100 shadow-sm p-4 mb-3">
            <h2 className="text-sm font-semibold text-gray-900">{titulo}</h2>
            {orgs.filter(org => errosInspecoes[org]).map(org => (
                <p key={org} className="mt-2 text-sm text-red-700">
                    Não foi possível contar as inspeções aprovadas{variasOrgs ? ` de ${nomesDasOrgs[org] ?? 'Organização fora da lista'}` : ''}: {errosInspecoes[org]}
                </p>
            ))}
            {orgs.filter(org => errosConferidos[org]).map(org => (
                <p key={`conferidos-${org}`} className="mt-2 text-sm text-red-700">
                    Não foi possível contar os recebimentos conferidos{variasOrgs ? ` de ${nomesDasOrgs[org] ?? 'Organização fora da lista'}` : ''}: {errosConferidos[org]}
                </p>
            ))}
            <ul className="mt-3 divide-y divide-gray-100">
                {orgs.map(org => {
                    const nivel = niveis[org] ?? 'B';
                    const doOrg = itens.filter(i => i.organization_id === org);
                    const nome = nomesDasOrgs[org] ?? 'Organização fora da lista';
                    const servicos = linhaDoTipo(doOrg, 'SERVICO', nivel, procedimentos, errosInspecoes[org] ? null : inspecoes, null);
                    const materiais = linhaDoTipo(doOrg, 'MATERIAL', nivel, procedimentos, null, errosConferidos[org] ? null : conferidos);
                    const idSeletor = `qualidade-nivel-${org}`;
                    return (
                        <li key={org} className="flex flex-col md:flex-row md:items-start gap-3 py-3 first:pt-0 last:pb-0">
                            <div className="min-w-0 flex-1 space-y-1 text-sm text-gray-700">
                                {variasOrgs && <p className="font-medium text-gray-900">{nome}</p>}
                                <p>{servicos.texto}</p>
                                <p>
                                    {materiais.texto}
                                    {materiais.abaixoDoMinimo && <span className="text-amber-700"> · {materiais.abaixoDoMinimo}</span>}
                                </p>
                            </div>
                            <div className="shrink-0 space-y-1.5">
                                <label htmlFor={idSeletor} className="block text-xs font-semibold text-slate-500">
                                    Nível alvo{variasOrgs ? <span className="sr-only"> de {nome}</span> : null}
                                </label>
                                <span className="inline-flex" title={podeEditar ? 'O nível do SiAC que esta organização persegue' : MOTIVO_SEM_EDICAO_QUALIDADE}>
                                    <select id={idSeletor} value={nivel} disabled={!podeEditar}
                                        onChange={e => onNivel(org, e.target.value as NivelSiac)}
                                        className="w-32 h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 disabled:bg-gray-50 disabled:cursor-not-allowed transition-all enabled:hover:border-gray-400">
                                        <option value="B">{ROTULO_NIVEL.B}</option>
                                        <option value="A">{ROTULO_NIVEL.A}</option>
                                    </select>
                                </span>
                            </div>
                        </li>
                    );
                })}
            </ul>
        </section>
    );
};

export default PainelDoNivel;
