import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ChevronRight, ClipboardList, FileSpreadsheet, Inbox, Link2 } from 'lucide-react';
import type { BudgetEntry } from '../types';
import StandardTable, { type StandardTableColumn } from './ui/StandardTable';
import { usePersistedState } from './ui/TableUtils';
import { FilterPopover } from './ui/FilterPopover';
import { SeletorDeEscopo } from './ui/SeletorDeEscopo';
import { ResumoDoEscopo } from './ui/ResumoDoEscopo';
import { SecaoRecolhivel } from './reconciliation/SecaoRecolhivel';
import type { PlantaDoOrcamento } from '../services/plantaDoOrcamento';
import { blueprintSnapshotLevantamentoService } from '../services/blueprintSnapshotLevantamentoService';
import { preverLancamentos, referenciaDoOrcamento, type PreviaOrcamento } from '../services/blueprintBudgetService';
import { NIVEIS_DO_LEVANTAMENTO, type Levantamento, type NivelDoLevantamento } from '../utils/blueprintLevantamento';
import {
  ROTULO_DA_SITUACAO,
  ROTULO_DO_NIVEL,
  SITUACOES,
  formatarQuantidade,
  linhasDaTela,
  pendenciasDoLevantamento,
  planilhaDoLevantamento,
  situacoesDasMedidas,
  type LinhaDaTela,
  type SituacaoNoOrcamento,
} from '../utils/blueprintLevantamentoNaTela';

/**
 * F2 (14/12/2026) — a tela "Levantamento da Planta", aberta pelo botão Planta do orçamento. Plano:
 * docs/planos/2026-12-14-levantamento-da-planta-5-niveis.md. Pedido: *"uma tela com os itens importado e salvos para
 * que o usuário possa consultar a qualquer momento … uma tabela com tudo importado com até os 5 niveis … com as
 * funcionalidade padrão do app (filtro agrupamento, classificador, ajuste automatico de largura de colunas, colunas
 * visiveis. barra de pesquisa…)"*.
 *
 * CONSULTA: lê o levantamento congelado na última versão publicada (`garantir` calcula e grava a versão antiga na 1ª
 * abertura) e a prévia do envio da MESMA versão, para dizer a situação de cada medida no orçamento aberto. Adicionar,
 * retirar e atualizar por nível é a F3; até lá o envio continua no drawer "De-para e envio" (o mesmo da Planta).
 *
 * Tela cheia por cima do editor (`fixed inset-0`, a mesma mecânica da tela cheia do orçamento): o editor continua
 * montado e não perde expansão, rolagem nem edição. Sem animação de entrada — um `transform` na raiz prenderia o
 * drawer (`fixed`) dentro dela (guia §35).
 */

const COR_DA_SITUACAO: Record<SituacaoNoOrcamento, string> = {
  SEM_ITEM: 'text-red-600',
  UNIDADE_INCOMPATIVEL: 'text-red-600',
  QUANTIDADE_MUDOU: 'text-violet-800',
  FORA: 'text-amber-800',
  NIVEL_INDISPONIVEL: 'text-gray-600',
  NO_ORCAMENTO: 'text-green-800',
};

const COLUNAS: StandardTableColumn[] = [
  { key: 'medida', label: 'Medida', sortable: true, width: 260 },
  { key: 'local', label: 'Local', sortable: true, width: 200 },
  { key: 'quantidade', label: 'Quantidade', sortable: true, width: 150, align: 'right' },
  { key: 'elementos', label: 'Elementos', sortable: true, width: 110, align: 'right' },
  { key: 'situacao', label: 'Situação no orçamento', sortable: true, width: 190 },
  { key: 'itens', label: 'Itens do de-para', sortable: true, width: 200 },
  { key: 'torre', label: 'Torre', sortable: true, width: 150, defaultHidden: true },
  { key: 'pavimento', label: 'Pavimento', sortable: true, width: 160, defaultHidden: true },
  { key: 'unidade', label: 'Unidade', sortable: true, width: 130, defaultHidden: true },
];

/** Na memória de cálculo, quantos elementos à vista antes de "e mais N". */
const ELEMENTOS_NA_MEMORIA = 50;

const dataBR = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('pt-BR') : null);

type Carga =
  | { estado: 'carregando' }
  | { estado: 'erro'; mensagem: string }
  | { estado: 'pronto'; levantamento: Levantamento; previa: PreviaOrcamento };

export interface TelaLevantamentoDaPlantaProps {
  planta: PlantaDoOrcamento;
  orcamentoId: string;
  /** O orçamento aberto no editor (a situação compara com ele, ao vivo). */
  budget: BudgetEntry[];
  onVoltar: () => void;
  onAbrirDePara: () => void;
  /** Muda quando o drawer do de-para fecha: o de-para pode ter mudado, a prévia é refeita. */
  recarga: number;
}

export function TelaLevantamentoDaPlanta({ planta, orcamentoId, budget, onVoltar, onAbrirDePara, recarga }: TelaLevantamentoDaPlantaProps) {
  const snapshotId = planta.ultimoSnapshotId;
  const [carga, setCarga] = useState<Carga>({ estado: 'carregando' });
  const [tentativa, setTentativa] = useState(0);
  const [nivel, setNivel] = usePersistedState<NivelDoLevantamento>('orcamento:levantamento:nivel', 'GLOBAL');
  const [filtroSituacao, setFiltroSituacao] = usePersistedState<SituacaoNoOrcamento | ''>('orcamento:levantamento:situacao', '');
  const [abertas, setAbertas] = useState<Set<string>>(() => new Set());
  const [exportando, setExportando] = useState(false);
  const titulo = useRef<HTMLHeadingElement>(null);

  // A tela cobre o editor: o foco vai para o título, senão ficaria num botão escondido atrás dela.
  useEffect(() => titulo.current?.focus(), []);

  useEffect(() => {
    if (!snapshotId) return;
    let vivo = true;
    setCarga((c) => (c.estado === 'pronto' ? c : { estado: 'carregando' }));
    Promise.all([
      blueprintSnapshotLevantamentoService.garantir(snapshotId),
      referenciaDoOrcamento(orcamentoId).then((ref) => preverLancamentos(snapshotId, undefined, ref)),
    ])
      .then(([levantamento, previa]) => vivo && setCarga({ estado: 'pronto', levantamento, previa }))
      .catch((e) => vivo && setCarga({ estado: 'erro', mensagem: e instanceof Error ? e.message : String(e) }));
    return () => {
      vivo = false;
    };
  }, [snapshotId, orcamentoId, recarga, tentativa]);

  const pronto = carga.estado === 'pronto' ? carga : null;
  const situacoes = useMemo(
    () =>
      pronto
        ? situacoesDasMedidas({
            studyId: planta.study.id,
            levantamento: pronto.levantamento,
            cobertura: pronto.previa.cobertura,
            mapeamentos: pronto.previa.mapeamentos,
            entradas: pronto.previa.entries,
            orcamento: budget,
          })
        : new Map(),
    [pronto, planta.study.id, budget],
  );
  const todas = useMemo(() => (pronto ? linhasDaTela(pronto.levantamento, nivel, situacoes) : []), [pronto, nivel, situacoes]);
  // Array estável: a paginação volta à página 1 pela identidade de `rows` (§6.7).
  const linhas = useMemo(() => (filtroSituacao ? todas.filter((l) => l.situacao === filtroSituacao) : todas), [todas, filtroSituacao]);
  const pendencias = useMemo(() => (pronto ? pendenciasDoLevantamento(pronto.levantamento, situacoes) : []), [pronto, situacoes]);

  /** Quantas MEDIDAS em cada situação (no nível escolhido: "Nível indisponível" conta a medida que não chega). */
  const porSituacao = useMemo(() => {
    const vistas = new Map<string, SituacaoNoOrcamento>();
    for (const l of todas) if (!vistas.has(l.medida)) vistas.set(l.medida, l.situacao);
    const n = new Map<SituacaoNoOrcamento, number>();
    for (const s of vistas.values()) n.set(s, (n.get(s) ?? 0) + 1);
    return { medidas: vistas.size, n };
  }, [todas]);

  const alternar = (id: string) =>
    setAbertas((antes) => {
      const novo = new Set(antes);
      if (novo.has(id)) novo.delete(id);
      else novo.add(id);
      return novo;
    });

  const exportar = async () => {
    setExportando(true);
    try {
      const XLSX = await import('xlsx');
      const livro = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(livro, XLSX.utils.aoa_to_sheet(planilhaDoLevantamento(linhas)), 'Levantamento');
      XLSX.writeFile(livro, `levantamento-planta-v${planta.ultimaRevisao}-${ROTULO_DO_NIVEL[nivel].toLowerCase()}.xlsx`);
    } finally {
      setExportando(false);
    }
  };

  const publicadaEm = dataBR(planta.ultimaPublicacaoEm);
  const subtitulo = snapshotId
    ? `Planta "${planta.study.name}" · versão ${planta.ultimaRevisao}${publicadaEm ? `, publicada em ${publicadaEm}` : ''}. As quantidades são as congeladas nesta versão.`
    : `Planta "${planta.study.name}" · ainda sem versão publicada.`;
  const motivoSemExportar = !snapshotId
    ? 'A planta ainda não publicou uma versão'
    : !pronto
      ? 'Aguarde o levantamento carregar' : linhas.length === 0 ? 'Nenhuma linha para exportar neste nível e filtro' : null;

  const BOTAO = 'inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-gray-200 bg-white px-3.5 text-[13px] font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50';

  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-gray-50 p-4 md:p-6" data-testid="tela-levantamento-da-planta">
      <div className="space-y-6 pb-20">
        {/* §20.0.1 + §23.1: seta ao lado do título; os botões descem quando não cabem. */}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <div className="min-w-0 flex-[1_1_20rem]">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onVoltar}
                title="Voltar ao orçamento"
                aria-label="Voltar ao orçamento"
                className="flex items-center justify-center h-9 w-9 -ml-2 rounded-[6px] text-gray-500 hover:bg-gray-100 hover:text-gray-900 transition-all shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <h1 ref={titulo} tabIndex={-1} className="text-3xl font-black text-gray-900 tracking-tight outline-none">
                Levantamento da Planta
              </h1>
            </div>
            <p className="text-gray-500 text-sm mt-1.5 font-medium ml-12">{subtitulo}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 ml-auto">
            <span className="inline-flex" title={motivoSemExportar ?? `Exporta as ${linhas.length} linha(s) do nível ${ROTULO_DO_NIVEL[nivel]}${filtroSituacao ? ' com o filtro de situação' : ''}`}>
              <button type="button" onClick={exportar} disabled={!!motivoSemExportar || exportando} className={BOTAO}>
                <FileSpreadsheet className="w-[15px] h-[15px]" />
                {exportando ? 'Exportando…' : 'Exportar Excel'}
              </button>
            </span>
            <button
              type="button"
              onClick={onAbrirDePara}
              title="O de-para dos itens, a prévia do que a versão publicada gera e o envio a este orçamento"
              className={BOTAO}
            >
              <Link2 className="w-[15px] h-[15px]" />
              De-para e envio
            </button>
          </div>
        </div>

        {!snapshotId ? (
          <div className="text-center py-12 bg-white rounded-[10px] border border-gray-100 shadow-sm">
            <Inbox className="w-12 h-12 text-gray-300 mx-auto mb-4" />
            <h3 className="text-lg font-bold text-gray-900 mb-2">A planta ainda não publicou uma versão</h3>
            <p className="text-sm text-gray-500 max-w-[60ch] mx-auto">
              O levantamento é congelado em cada versão publicada. Publique a planta na Planta Inteligente (Arquivo › Publicar versão) e volte aqui.
            </p>
          </div>
        ) : carga.estado === 'erro' ? (
          <div className="text-center py-12 bg-white rounded-[10px] border border-gray-100 shadow-sm" role="alert">
            <h3 className="text-lg font-bold text-gray-900 mb-2">Não deu para carregar o levantamento</h3>
            <p className="text-sm text-gray-500 mb-4">{carga.mensagem}</p>
            <button type="button" onClick={() => setTentativa((n) => n + 1)} className={BOTAO}>
              Tentar de novo
            </button>
          </div>
        ) : (
          <div>
            {/* Escopo (§19.1.1): o seletor à esquerda, o resumo em texto à direita. */}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mb-3">
              <SeletorDeEscopo<NivelDoLevantamento>
                rotulo="Detalhar por"
                opcoes={NIVEIS_DO_LEVANTAMENTO.map((n) => ({ id: n, rotulo: ROTULO_DO_NIVEL[n] }))}
                valor={nivel}
                onTrocar={setNivel}
                data-testid="detalhar-por"
              />
              {pronto && (
                <ResumoDoEscopo
                  data-testid="resumo-do-levantamento"
                  partes={SITUACOES.filter((s) => porSituacao.n.get(s)).map((s) => ({
                    valor: String(porSituacao.n.get(s)),
                    rotulo: ROTULO_DA_SITUACAO[s].toLowerCase(),
                    titulo: `Medidas na situação "${ROTULO_DA_SITUACAO[s]}" neste nível`,
                  }))}
                  // A soma escrita como soma (§19.1.1); com uma situação só, não há "=".
                  total={porSituacao.n.size > 1 ? { valor: String(porSituacao.medidas), rotulo: porSituacao.medidas === 1 ? 'medida' : 'medidas' } : undefined}
                />
              )}
            </div>

            {/* §6.14: o que não é a lista vai ACIMA dela, recolhido; some quando não há nada. */}
            {pendencias.length > 0 && (
              <div className="mb-3">
                <SecaoRecolhivel
                  chave="orcamento-levantamento-pendencias"
                  icone={<ClipboardList className="w-4 h-4 text-amber-600 shrink-0" />}
                  titulo="Pendências do levantamento"
                  resumo={`${pendencias.length} ${pendencias.length === 1 ? 'pendência' : 'pendências'}`}
                  acoes={
                    pendencias.some((p) => p.noDePara) ? (
                      <button type="button" onClick={onAbrirDePara} className="h-8 px-2 rounded-[6px] text-sm font-medium text-blue-600 hover:bg-blue-50 shrink-0">
                        Abrir o de-para
                      </button>
                    ) : undefined
                  }
                >
                  <ul className="divide-y divide-gray-100">
                    {pendencias.map((p) => (
                      <li key={p.id} className="px-4 py-2.5 text-sm text-gray-700">
                        {p.texto}
                      </li>
                    ))}
                  </ul>
                </SecaoRecolhivel>
              </div>
            )}

            <StandardTable<LinhaDaTela>
              storageKey="orcamento:levantamento-da-planta"
              columns={COLUNAS}
              rows={linhas}
              rowKey={(l) => l.id}
              loading={carga.estado === 'carregando'}
              searchText={(l) => `${l.rotuloDaMedida} ${l.local} ${l.torre} ${l.pavimento} ${l.unidade} ${l.itens.map((i) => `${i.codigo} ${i.descricao ?? ''}`).join(' ')} ${ROTULO_DA_SITUACAO[l.situacao]}`}
              searchPlaceholder="Buscar medida, local ou item…"
              filters={
                <FilterPopover<SituacaoNoOrcamento | ''>
                  label="Situação"
                  value={filtroSituacao}
                  onChange={setFiltroSituacao}
                  options={[{ value: '', label: 'Todas' }, ...SITUACOES.map((s) => ({ value: s, label: ROTULO_DA_SITUACAO[s] }))]}
                />
              }
              pagination={{ defaultPageSize: 100 }}
              sortValue={(key, l) => {
                if (key === 'medida') return l.rotuloDaMedida;
                if (key === 'local') return l.ordemDoLocal;
                if (key === 'quantidade') return l.quantidade;
                if (key === 'elementos') return l.partes.length;
                if (key === 'situacao') return SITUACOES.indexOf(l.situacao);
                if (key === 'itens') return l.itens.map((i) => i.codigo).join(', ');
                if (key === 'torre') return l.torre;
                if (key === 'pavimento') return l.pavimento;
                if (key === 'unidade') return l.unidade;
                return null;
              }}
              renderCell={(key, l) => {
                if (key === 'medida') {
                  const aberta = abertas.has(l.id);
                  return (
                    <span className="flex items-center gap-1.5 min-w-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          alternar(l.id);
                        }}
                        aria-expanded={aberta}
                        aria-controls={`memoria-${l.id}`}
                        aria-label={`Detalhes de ${l.rotuloDaMedida} · ${l.local}`}
                        title="Memória de cálculo: os elementos que somam esta linha"
                        className="flex items-center justify-center h-6 w-6 -ml-1 rounded-[6px] text-gray-500 hover:bg-gray-100 hover:text-gray-900 shrink-0 pointer-coarse:p-2 pointer-coarse:-m-1"
                      >
                        <ChevronRight className={`w-4 h-4 transition-transform ${aberta ? 'rotate-90' : ''}`} />
                      </button>
                      <span className="block truncate text-sm font-normal text-gray-700" title={l.rotuloDaMedida}>
                        {l.rotuloDaMedida}
                      </span>
                    </span>
                  );
                }
                if (key === 'local')
                  return (
                    <span className="block truncate text-sm font-normal text-gray-700" title={`${ROTULO_DO_NIVEL[l.nivel]}: ${l.local}`}>
                      {l.local}
                    </span>
                  );
                if (key === 'quantidade')
                  return <span className="text-sm font-normal text-gray-700 tabular-nums whitespace-nowrap">{formatarQuantidade(l.quantidade, l.dimensao)}</span>;
                if (key === 'elementos') return <span className="text-sm font-normal text-gray-600 tabular-nums">{l.partes.length}</span>;
                if (key === 'situacao')
                  return (
                    <span className={`block truncate text-sm font-normal ${COR_DA_SITUACAO[l.situacao]}`} title={l.detalhe}>
                      {ROTULO_DA_SITUACAO[l.situacao]}
                    </span>
                  );
                if (key === 'itens') {
                  const texto = l.itens.map((i) => i.codigo).join(', ');
                  return (
                    <span className="block truncate text-sm font-normal text-gray-700" title={l.itens.map((i) => (i.descricao ? `${i.codigo} — ${i.descricao}` : i.codigo)).join('\n') || 'Sem item no de-para'}>
                      {texto || '—'}
                    </span>
                  );
                }
                const texto = key === 'torre' ? l.torre : key === 'pavimento' ? l.pavimento : l.unidade;
                return (
                  <span className="block truncate text-sm font-normal text-gray-700" title={texto || undefined}>
                    {texto || '—'}
                  </span>
                );
              }}
              renderExpanded={(l, colunas) =>
                !abertas.has(l.id) ? null : (
                  <tr className="bg-gray-50/50">
                    <td colSpan={colunas} className="px-6 py-3">
                      <div id={`memoria-${l.id}`} role="region" aria-label={`Memória de cálculo de ${l.rotuloDaMedida} · ${l.local}`} className="sticky left-6 max-w-3xl overflow-x-auto rounded-[10px] border border-gray-100 bg-white">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="bg-white text-gray-700 font-semibold text-xs border-b border-gray-200">
                              <th className="px-4 py-2 border-r border-gray-100">Elemento</th>
                              <th className="px-3 py-2 border-r border-gray-100">Fórmula</th>
                              {l.nivel === 'TORRE' && <th className="px-3 py-2 border-r border-gray-100 text-right">Parte</th>}
                              <th className="px-3 py-2 text-right">Valor</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-200">
                            {l.partes.slice(0, ELEMENTOS_NA_MEMORIA).map((p, i) => (
                              <tr key={`${p.linha.ref}-${i}`}>
                                <td className="px-4 py-2.5 border-r border-gray-100 text-sm font-normal text-gray-700">
                                  <span className="block truncate max-w-[18rem]" title={p.linha.rotulo}>
                                    {p.linha.rotulo}
                                  </span>
                                </td>
                                <td className="px-3 py-2.5 border-r border-gray-100 text-sm font-normal text-gray-600">
                                  <span
                                    className="block truncate max-w-[18rem]"
                                    title={[p.linha.formula, ...Object.entries(p.linha.variaveis).map(([k, v]) => `${k} = ${v}`)].filter(Boolean).join('\n') || undefined}
                                  >
                                    {p.linha.formula ?? '—'}
                                  </span>
                                </td>
                                {l.nivel === 'TORRE' && (
                                  <td className="px-3 py-2.5 border-r border-gray-100 text-sm font-normal text-gray-600 text-right tabular-nums">
                                    {`${Math.round(p.fracao * 1000) / 10}%`}
                                  </td>
                                )}
                                <td className="px-3 py-2.5 text-sm font-normal text-gray-700 text-right tabular-nums whitespace-nowrap">
                                  {formatarQuantidade(p.linha.valor * p.fracao, l.dimensao)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        {l.partes.length > ELEMENTOS_NA_MEMORIA && (
                          <p className="px-4 py-2 border-t border-gray-100 text-xs text-gray-500">
                            {`Mostrando ${ELEMENTOS_NA_MEMORIA} de ${l.partes.length} elementos. O Excel traz a linha inteira; a soma acima é de todos.`}
                          </p>
                        )}
                        {l.situacao === 'NIVEL_INDISPONIVEL' && <p className="px-4 py-2 border-t border-gray-100 text-xs text-gray-600">{l.detalhe}</p>}
                      </div>
                    </td>
                  </tr>
                )
              }
              totaisPorColuna={(key, vistas) => {
                const umaMedida = vistas.every((l) => l.medida === vistas[0].medida);
                if (key === 'medida')
                  return umaMedida ? (
                    <span className="text-xs font-semibold text-gray-500">Total</span>
                  ) : (
                    <span className="text-xs font-semibold text-gray-500" title="Medidas diferentes não se somam: busque ou filtre uma medida para ver o total.">
                      Total: uma medida por vez
                    </span>
                  );
                if (key === 'quantidade' && umaMedida)
                  return (
                    <span className="text-sm font-medium text-gray-800 tabular-nums whitespace-nowrap">
                      {formatarQuantidade(vistas.reduce((s, l) => s + l.quantidade, 0), vistas[0].dimensao)}
                    </span>
                  );
                if (key === 'elementos') return <span className="text-sm font-medium text-gray-800 tabular-nums">{vistas.reduce((s, l) => s + l.partes.length, 0)}</span>;
                return null;
              }}
              agrupamento={{
                opcoes: [
                  { value: 'medida', label: 'Medida' },
                  { value: 'situacao', label: 'Situação no orçamento' },
                  { value: 'torre', label: 'Torre' },
                  { value: 'pavimento', label: 'Pavimento' },
                  { value: 'unidade', label: 'Unidade' },
                ],
                padrao: 'medida',
                title: 'Agrupar as linhas do levantamento',
                chave: (campo, l) => {
                  if (campo === 'medida') return { key: l.medida, label: l.rotuloDaMedida };
                  if (campo === 'situacao') return { key: l.situacao, label: ROTULO_DA_SITUACAO[l.situacao] };
                  const v = campo === 'torre' ? l.torre : campo === 'pavimento' ? l.pavimento : l.unidade;
                  return v ? { key: v, label: v } : null;
                },
                semRotulo: (campo) => (campo === 'torre' ? 'Sem torre' : campo === 'pavimento' ? 'Sem pavimento' : 'Sem unidade'),
                ordem: (campo) => (campo === 'situacao' ? [...SITUACOES] : campo === 'medida' ? 'aparicao' : 'rotulo'),
                // A soma do grupo só existe agrupando por medida: m² e m não se somam.
                totalExtra: (campo, chave) => {
                  if (campo !== 'medida') return null;
                  const daMedida = linhas.filter((l) => l.medida === chave);
                  if (daMedida.length === 0) return null;
                  return {
                    texto: formatarQuantidade(daMedida.reduce((s, l) => s + l.quantidade, 0), daMedida[0].dimensao),
                    titulo: 'Soma das linhas desta medida (antes da busca)',
                  };
                },
              }}
              empty={
                todas.length === 0
                  ? {
                      icon: <Inbox className="w-12 h-12 text-gray-300 mx-auto mb-4" />,
                      title: 'Nada medido nesta versão',
                      subtitle: 'A versão publicada não tem nenhuma medida do catálogo (ambientes, paredes, aberturas…). Desenhe na Planta Inteligente e publique de novo.',
                    }
                  : {
                      icon: <Inbox className="w-12 h-12 text-gray-300 mx-auto mb-4" />,
                      title: 'Nenhuma linha com este filtro',
                      subtitle: 'Troque a situação ou o nível em "Detalhar por".',
                      acao: { rotulo: 'Mostrar todas as situações', onClick: () => setFiltroSituacao(''), desligadoPor: filtroSituacao ? undefined : 'Nenhum filtro de situação ligado' },
                    }
              }
            />
          </div>
        )}
      </div>
    </div>
  );
}

export default TelaLevantamentoDaPlanta;
