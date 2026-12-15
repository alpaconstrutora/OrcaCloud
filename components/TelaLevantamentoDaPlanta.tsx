import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ChevronRight, ClipboardList, FileSpreadsheet, Inbox, Link2, X } from 'lucide-react';
import type { BudgetEntry } from '../types';
import StandardTable, { type StandardTableColumn } from './ui/StandardTable';
import { usePersistedState } from './ui/TableUtils';
import { FilterPopover } from './ui/FilterPopover';
import { SeletorDeEscopo } from './ui/SeletorDeEscopo';
import { ResumoDoEscopo } from './ui/ResumoDoEscopo';
import { SecaoRecolhivel } from './reconciliation/SecaoRecolhivel';
import { TabsBar } from './ui/TabsBar';
import type { PlantaDoOrcamento } from '../services/plantaDoOrcamento';
import { blueprintSnapshotLevantamentoService } from '../services/blueprintSnapshotLevantamentoService';
import { preverLancamentos, referenciaDoOrcamento, vinculosDasLinhas, type LinhaQueSaiComVinculo, type PreviaOrcamento } from '../services/blueprintBudgetService';
import { recordAudit } from '../services/blueprintService';
import { useConfirm } from './ui/confirm';
import { useToast } from '../hooks/useToast';
import {
  ROTULO_DO_NIVEL_NO_ORCAMENTO,
  indiceDoOrcamento,
  planoDoEnvio,
  situacaoDaLinha,
  type AcaoDoEnvio,
  type ContextoDoEnvio,
  type PlanoDoEnvio,
} from '../utils/blueprintEnvioPorNivel';
import { linhasDoDesenho, orfasDoDesenho, planilhaDoDesenho, planoDoDesenho, type LinhaDoDesenho } from '../utils/blueprintItensDoDesenho';
import { NIVEIS_DO_LEVANTAMENTO, type Levantamento, type NivelDoLevantamento } from '../utils/blueprintLevantamento';
import {
  ROTULO_DA_SITUACAO,
  ROTULO_DO_NIVEL,
  SITUACOES,
  formatarQuantidade,
  deParaDasMedidas,
  linhasDaTela,
  pendenciasDoLevantamento,
  planilhaDoLevantamento,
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
 * Lê o levantamento congelado na última versão publicada (`garantir` calcula e grava a versão antiga na 1ª abertura) e
 * a prévia do envio da MESMA versão, para dizer a situação de cada linha no orçamento aberto.
 *
 * F3 (15/12/2026): a pessoa marca linhas e Adiciona, Atualiza ou Retira — o que marcou, no nível em que está
 * (`utils/blueprintEnvioPorNivel.ts`). Grava no ESTADO do editor (`aplicar`), e o salvamento automático dele leva ao
 * banco, como o drawer fazia.
 *
 * F3b (15/12/2026): duas abas. "Medidas (de-para)" é o levantamento por nível; "Itens do desenho" é a família direta —
 * o que o desenho já diz o item (camadas, esquadrias, peças, instalações) —, que antes só ia pelo drawer, inteira
 * (`utils/blueprintItensDoDesenho.ts`). As duas com a mesma barra de lote e a mesma gravação por id. O drawer virou só o
 * "De-para" (cadastro, sugestão, composições); nenhum envio sai mais dele.
 *
 * Tela cheia por cima do editor (`fixed inset-0`, a mesma mecânica da tela cheia do orçamento): o editor continua
 * montado e não perde expansão, rolagem nem edição. Sem animação de entrada — um `transform` na raiz prenderia o
 * drawer (`fixed`) dentro dela (guia §35).
 */

const COR_DA_SITUACAO: Record<SituacaoNoOrcamento, string> = {
  SEM_ITEM: 'text-red-600',
  UNIDADE_INCOMPATIVEL: 'text-red-600',
  QUANTIDADE_MUDOU: 'text-violet-800',
  VERSAO_ANTERIOR: 'text-violet-800',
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

const COLUNAS_DO_DESENHO: StandardTableColumn[] = [
  { key: 'item', label: 'Item', sortable: true, width: 320 },
  { key: 'familia', label: 'Família', sortable: true, width: 190 },
  { key: 'quantidade', label: 'Quantidade', sortable: true, width: 150, align: 'right' },
  { key: 'situacao', label: 'Situação no orçamento', sortable: true, width: 190 },
  { key: 'etapa', label: 'Etapa', sortable: true, width: 220 },
  { key: 'local', label: 'Ambiente', sortable: true, width: 170, defaultHidden: true },
];

type Aba = 'medidas' | 'desenho';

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
  /** Abre o "De-para" (cadastro medida → item, sugestão, composições por peça) por cima da tela. */
  onAbrirDePara: () => void;
  /** Muda quando o de-para fecha: ele pode ter mudado, a prévia é refeita. */
  recarga: number;
  /** O orçamento está Fechado: nada daqui o altera (os botões dizem por quê). */
  fechado: boolean;
  /** Aplica o plano no orçamento aberto (estado do editor; o auto-save grava). */
  aplicar: (plano: Pick<PlanoDoEnvio, 'por' | 'tirar'>, studyId: string) => { adicionadas: number; atualizadas: number; removidas: number };
}

const NO_ORCAMENTO: ReadonlySet<SituacaoNoOrcamento> = new Set(['NO_ORCAMENTO', 'VERSAO_ANTERIOR', 'QUANTIDADE_MUDOU']);

/** As situações que um item do desenho pode ter (não há "sem item" nem nível). */
const SITUACOES_DO_DESENHO = SITUACOES.filter((s): s is SituacaoNoOrcamento => s === 'QUANTIDADE_MUDOU' || s === 'VERSAO_ANTERIOR' || s === 'FORA' || s === 'NO_ORCAMENTO');

const MOTIVO_FECHADO = 'O orçamento está fechado: reabra-o ("Em Andamento") para mudar as linhas';

const ROTULO_DA_ACAO: Record<AcaoDoEnvio, string> = {
  ADICIONAR: 'Adicionar ao orçamento',
  ATUALIZAR: 'Atualizar para esta versão',
  RETIRAR: 'Retirar do orçamento',
};

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** "2 linha(s) com vínculo: 1 contrato, 1 cronograma." */
function textoDosVinculos(v: LinhaQueSaiComVinculo[]): string {
  const n = (k: LinhaQueSaiComVinculo['vinculos'][number]) => v.filter((l) => l.vinculos.includes(k)).length;
  const partes = [
    n('contrato') ? `${n('contrato')} em contrato` : '',
    n('compras') ? `${n('compras')} no plano de compras` : '',
    n('cronograma') ? `${n('cronograma')} no cronograma` : '',
  ].filter(Boolean);
  return `${plural(v.length, 'linha que sai tem', 'linhas que saem têm')} vínculo (${partes.join(', ')}): a linha sai e o vínculo fica apontando para ela.`;
}

export function TelaLevantamentoDaPlanta({ planta, orcamentoId, budget, onVoltar, onAbrirDePara, recarga, fechado, aplicar }: TelaLevantamentoDaPlantaProps) {
  const snapshotId = planta.ultimoSnapshotId;
  const [carga, setCarga] = useState<Carga>({ estado: 'carregando' });
  const [tentativa, setTentativa] = useState(0);
  const [nivel, setNivel] = usePersistedState<NivelDoLevantamento>('orcamento:levantamento:nivel', 'GLOBAL');
  const [filtroSituacao, setFiltroSituacao] = usePersistedState<SituacaoNoOrcamento | ''>('orcamento:levantamento:situacao', '');
  const [abertas, setAbertas] = useState<Set<string>>(() => new Set());
  const [exportando, setExportando] = useState(false);
  const [aba, setAba] = usePersistedState<Aba>('orcamento:levantamento:aba', 'medidas');
  const [filtroDoDesenho, setFiltroDoDesenho] = usePersistedState<SituacaoNoOrcamento | ''>('orcamento:levantamento:desenho:situacao', '');
  const [selecionadas, setSelecionadas] = useState<Set<string>>(() => new Set());
  const [ocupado, setOcupado] = useState(false);
  const titulo = useRef<HTMLHeadingElement>(null);
  const confirmar = useConfirm();
  const { showToast } = useToast();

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
  const ctx = useMemo<ContextoDoEnvio | null>(
    () =>
      pronto
        ? {
            studyId: planta.study.id,
            snapshotId: pronto.previa.contexto.snapshotId,
            procedencia: pronto.previa.procedencia,
            envio: pronto.previa.envio,
            mapeamentos: pronto.previa.mapeamentos,
            alcance: new Map(pronto.levantamento.medidas.map((m) => [m.medida, m.nivel])),
          }
        : null,
    [pronto, planta.study.id],
  );
  const dePara = useMemo(
    () => (pronto ? deParaDasMedidas({ levantamento: pronto.levantamento, cobertura: pronto.previa.cobertura, envio: pronto.previa.envio }) : new Map()),
    [pronto],
  );
  const indice = useMemo(() => (ctx ? indiceDoOrcamento(budget, ctx) : null), [ctx, budget]);
  const todas = useMemo(
    () => (pronto && ctx && indice ? linhasDaTela(pronto.levantamento, nivel, dePara, (l) => situacaoDaLinha(l, indice, ctx)) : []),
    [pronto, ctx, indice, nivel, dePara],
  );
  // Array estável: a paginação volta à página 1 pela identidade de `rows` (§6.7).
  const linhas = useMemo(() => (filtroSituacao ? todas.filter((l) => l.situacao === filtroSituacao) : todas), [todas, filtroSituacao]);
  const pendencias = useMemo(
    () => (pronto ? pendenciasDoLevantamento(pronto.levantamento, dePara, todas, indice?.orfas.length ?? 0) : []),
    [pronto, dePara, todas, indice],
  );

  /** Quantas LINHAS da tela em cada situação, no nível escolhido. */
  const porSituacao = useMemo(() => {
    const n = new Map<SituacaoNoOrcamento, number>();
    for (const l of todas) n.set(l.situacao, (n.get(l.situacao) ?? 0) + 1);
    return { linhas: todas.length, n };
  }, [todas]);

  /** F3b: a família direta (o desenho já diz o item), linha a linha, com a situação no orçamento aberto. */
  const doDesenho = useMemo(
    () => (pronto ? linhasDoDesenho(pronto.previa.entries, budget, planta.study.id, pronto.previa.contexto.snapshotId) : []),
    [pronto, budget, planta.study.id],
  );
  const orfasDesenho = useMemo(() => (pronto ? orfasDoDesenho(pronto.previa.entries, budget, planta.study.id) : []), [pronto, budget, planta.study.id]);
  const linhasDesenho = useMemo(() => (filtroDoDesenho ? doDesenho.filter((l) => l.situacao === filtroDoDesenho) : doDesenho), [doDesenho, filtroDoDesenho]);
  /** As recusas da prévia que não são de um de-para: material do desenho sem item no catálogo ou com unidade que não casa. */
  const recusasDoDesenho = useMemo(
    () => (pronto ? pronto.previa.divergencias.filter((d) => !d.parcial && !pronto.previa.mapeamentos.some((m) => m.id === d.mapeamentoId)) : []),
    [pronto],
  );
  const pendenciasDoDesenho = useMemo(
    () => [
      ...(orfasDesenho.length > 0
        ? [{ id: 'orfas', texto: `${plural(orfasDesenho.length, 'linha de item do desenho está', 'linhas de itens do desenho estão')} no orçamento e esta versão não a(s) gera mais (o material ou a peça saiu do desenho).` }]
        : []),
      ...recusasDoDesenho.map((d, i) => ({ id: `recusa-${i}`, texto: d.motivo })),
    ],
    [orfasDesenho, recusasDoDesenho],
  );
  const porSituacaoDoDesenho = useMemo(() => {
    const n = new Map<SituacaoNoOrcamento, number>();
    for (const l of doDesenho) n.set(l.situacao, (n.get(l.situacao) ?? 0) + 1);
    return { linhas: doDesenho.length, n };
  }, [doDesenho]);

  // Trocar de nível ou de aba troca as linhas: a marcação de antes não vale aqui.
  useEffect(() => setSelecionadas(new Set()), [nivel, aba]);
  const marcadas = useMemo(() => todas.filter((l) => selecionadas.has(l.id)), [todas, selecionadas]);
  const marcadasDesenho = useMemo(() => doDesenho.filter((l) => selecionadas.has(l.id)), [doDesenho, selecionadas]);
  const situacoesMarcadas: SituacaoNoOrcamento[] = aba === 'desenho' ? marcadasDesenho.map((l) => l.situacao) : marcadas.map((l) => l.situacao);

  /** Por que cada ação está desligada para as marcadas; `null` = ligada. */
  const motivoDesligado = (acao: AcaoDoEnvio): string | null => {
    if (fechado) return MOTIVO_FECHADO;
    if (ocupado) return 'Aguarde: aplicando';
    const noOrcamento = situacoesMarcadas.filter((s) => NO_ORCAMENTO.has(s));
    if (acao === 'ADICIONAR')
      return situacoesMarcadas.every((s) => s === 'NO_ORCAMENTO') ? 'As marcadas já estão no orçamento, iguais a esta versão' : null;
    if (noOrcamento.length === 0) return 'Nenhuma das marcadas está no orçamento';
    if (acao === 'ATUALIZAR' && noOrcamento.every((s) => s === 'NO_ORCAMENTO')) return 'As marcadas já estão iguais a esta versão';
    return null;
  };

  /** Monta o plano, mostra o que sai (com os vínculos) e aplica no orçamento aberto. */
  const executar = async (acao: AcaoDoEnvio | 'ORFAS') => {
    if (!ctx || !indice || !pronto) return;
    const desenho = aba === 'desenho';
    const orfas = desenho ? orfasDesenho : indice.orfas;
    const plano: PlanoDoEnvio =
      acao === 'ORFAS'
        ? { por: [], tirar: orfas.map((e) => String(e.id)), trocas: [], ignoradas: 0 }
        : desenho
          ? planoDoDesenho(acao, marcadasDesenho)
          : planoDoEnvio(acao, marcadas, budget, ctx);
    if (plano.por.length === 0 && plano.tirar.length === 0) {
      showToast('Nada a mudar no orçamento com as linhas marcadas.', 'error');
      return;
    }
    setOcupado(true);
    try {
      if (plano.tirar.length > 0 || plano.trocas.length > 0) {
        let vinculos: LinhaQueSaiComVinculo[] | null = null;
        try {
          const porId = new Map(budget.map((e) => [String(e.id), e]));
          vinculos = await vinculosDasLinhas(orcamentoId, plano.tirar.map((id) => porId.get(id)).filter((e): e is BudgetEntry => !!e));
        } catch (e) {
          console.warn('vínculos das linhas que saem:', e);
        }
        const trocas = plano.trocas.map(
          (t) => `${t.rotulo}: de ${t.de.map((n) => ROTULO_DO_NIVEL_NO_ORCAMENTO[n].toLowerCase()).join(' e ')} para ${ROTULO_DO_NIVEL[t.para].toLowerCase()} (${plural(t.saem, 'linha sai', 'linhas saem')}).`,
        );
        const mensagem = [
          plano.trocas.length > 0 ? `Uma medida fica num nível só em cada orçamento. Troca de nível — ${trocas.join(' ')}` : '',
          plano.tirar.length > 0 ? `${plural(plano.tirar.length, 'linha sai', 'linhas saem')} do orçamento.` : '',
          vinculos === null ? 'Não deu para conferir se elas têm contrato, compra ou cronograma.' : vinculos.length > 0 ? textoDosVinculos(vinculos) : '',
        ]
          .filter(Boolean)
          .join(' ');
        const ok = await confirmar({
          title: acao === 'ORFAS' ? (desenho ? 'Retirar as linhas que esta versão não gera mais?' : 'Retirar as linhas do de-para apagado?') : `${ROTULO_DA_ACAO[acao]}?`,
          message: mensagem,
          variant: acao === 'RETIRAR' || acao === 'ORFAS' || (vinculos?.length ?? 0) > 0 || vinculos === null ? 'warning' : 'default',
          confirmLabel: acao === 'ORFAS' ? 'Retirar as linhas' : ROTULO_DA_ACAO[acao],
        });
        if (!ok) return;
      }
      const r = aplicar(plano, planta.study.id);
      setSelecionadas(new Set());
      const feito = [
        r.adicionadas > 0 && plural(r.adicionadas, 'linha adicionada', 'linhas adicionadas'),
        r.atualizadas > 0 && plural(r.atualizadas, 'linha atualizada', 'linhas atualizadas'),
        r.removidas > 0 && plural(r.removidas, 'linha retirada', 'linhas retiradas'),
      ].filter(Boolean);
      showToast(`${feito.join(', ')} no orçamento aberto. O salvamento automático grava.`);
      // Mesma trilha do envio pelo drawer. Já aplicou na tela: a auditoria que falhar não desfaz nada.
      void recordAudit({
        organizationId: planta.study.organization_id,
        studyId: planta.study.id,
        action: 'ORCAMENTO_ATUALIZADO',
        targetType: 'PROJECT',
        targetId: orcamentoId,
        metadata: {
          snapshot_id: pronto.previa.contexto.snapshotId,
          revision: pronto.previa.contexto.revision,
          acao: acao === 'ORFAS' ? 'RETIRAR_ORFAS' : acao,
          aba,
          nivel: desenho ? null : nivel,
          adicionadas: r.adicionadas,
          atualizadas: r.atualizadas,
          removidas: r.removidas,
          no_editor: true,
        },
      }).catch((e) => console.warn('auditoria do envio por nível:', e));
    } catch (e) {
      showToast(`Não deu para mudar o orçamento: ${e instanceof Error ? e.message : String(e)}`, 'error');
    } finally {
      setOcupado(false);
    }
  };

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
      if (aba === 'desenho') {
        XLSX.utils.book_append_sheet(livro, XLSX.utils.aoa_to_sheet(planilhaDoDesenho(linhasDesenho, ROTULO_DA_SITUACAO)), 'Itens do desenho');
        XLSX.writeFile(livro, `levantamento-planta-v${planta.ultimaRevisao}-itens-do-desenho.xlsx`);
      } else {
        XLSX.utils.book_append_sheet(livro, XLSX.utils.aoa_to_sheet(planilhaDoLevantamento(linhas)), 'Levantamento');
        XLSX.writeFile(livro, `levantamento-planta-v${planta.ultimaRevisao}-${ROTULO_DO_NIVEL[nivel].toLowerCase()}.xlsx`);
      }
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
      ? 'Aguarde o levantamento carregar'
      : (aba === 'desenho' ? linhasDesenho : linhas).length === 0
        ? aba === 'desenho' ? 'Nenhum item do desenho com este filtro' : 'Nenhuma linha para exportar neste nível e filtro'
        : null;
  const tituloDoExportar =
    motivoSemExportar ??
    (aba === 'desenho'
      ? `Exporta os ${linhasDesenho.length} item(ns) do desenho${filtroDoDesenho ? ' com o filtro de situação' : ''}`
      : `Exporta as ${linhas.length} linha(s) do nível ${ROTULO_DO_NIVEL[nivel]}${filtroSituacao ? ' com o filtro de situação' : ''}`);
  const nMarcadas = aba === 'desenho' ? marcadasDesenho.length : marcadas.length;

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
            <span className="inline-flex" title={tituloDoExportar}>
              <button type="button" onClick={exportar} disabled={!!motivoSemExportar || exportando} className={BOTAO}>
                <FileSpreadsheet className="w-[15px] h-[15px]" />
                {exportando ? 'Exportando…' : 'Exportar Excel'}
              </button>
            </span>
            <button
              type="button"
              onClick={onAbrirDePara}
              title="O de-para dos itens (medida → item do catálogo), a sugestão de itens e as composições por peça"
              className={BOTAO}
            >
              <Link2 className="w-[15px] h-[15px]" />
              De-para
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
            <TabsBar<Aba>
              rotulo="O que veio da planta"
              value={aba}
              onChange={setAba}
              tabs={[
                { id: 'medidas', label: 'Medidas (de-para)', badge: pronto ? todas.length : undefined, badgeTitulo: `Linhas no nível ${ROTULO_DO_NIVEL[nivel]}` },
                { id: 'desenho', label: 'Itens do desenho', badge: pronto ? doDesenho.length : undefined, badgeTitulo: 'Itens que o desenho já diz (camadas, esquadrias, peças, instalações)' },
              ]}
            />
            {aba === 'medidas' ? (
              <>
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
                    titulo: `Linhas na situação "${ROTULO_DA_SITUACAO[s]}" neste nível`,
                  }))}
                  // A soma escrita como soma (§19.1.1); com uma situação só, não há "=".
                  total={porSituacao.n.size > 1 ? { valor: String(porSituacao.linhas), rotulo: porSituacao.linhas === 1 ? 'linha' : 'linhas' } : undefined}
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
                    pendencias.some((p) => p.noDePara || p.retirarOrfas) ? (
                      <span className="flex items-center gap-1 shrink-0">
                        {pendencias.some((p) => p.retirarOrfas) && (
                          <span className="inline-flex" title={fechado ? MOTIVO_FECHADO : 'Tira do orçamento as linhas do de-para apagado'}>
                            <button
                              type="button"
                              onClick={() => void executar('ORFAS')}
                              disabled={fechado || ocupado}
                              className="h-8 px-2 rounded-[6px] text-sm font-medium text-blue-600 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              Retirar as linhas do de-para apagado
                            </button>
                          </span>
                        )}
                        {pendencias.some((p) => p.noDePara) && (
                          <button type="button" onClick={onAbrirDePara} className="h-8 px-2 rounded-[6px] text-sm font-medium text-blue-600 hover:bg-blue-50">
                            Abrir o de-para
                          </button>
                        )}
                      </span>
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
              selection={{
                selected: selecionadas,
                onChange: setSelecionadas,
                canSelect: (l) => l.comItem,
                label: (l) => `Selecionar ${l.rotuloDaMedida} · ${l.local}`,
              }}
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
              </>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 mb-3">
                  <p className="text-sm text-gray-600 max-w-[80ch]">
                    O que o desenho já diz o item: camadas de parede, acabamentos, esquadrias e as partes delas, guarda-corpos, estrutura, instalações, escada e componentes. Uma linha por item, da planta inteira.
                  </p>
                  {pronto && doDesenho.length > 0 && (
                    <ResumoDoEscopo
                      data-testid="resumo-do-desenho"
                      partes={SITUACOES_DO_DESENHO.filter((s) => porSituacaoDoDesenho.n.get(s)).map((s) => ({
                        valor: String(porSituacaoDoDesenho.n.get(s)),
                        rotulo: ROTULO_DA_SITUACAO[s].toLowerCase(),
                        titulo: `Itens do desenho na situação "${ROTULO_DA_SITUACAO[s]}"`,
                      }))}
                      total={porSituacaoDoDesenho.n.size > 1 ? { valor: String(porSituacaoDoDesenho.linhas), rotulo: porSituacaoDoDesenho.linhas === 1 ? 'item' : 'itens' } : undefined}
                    />
                  )}
                </div>

                {pendenciasDoDesenho.length > 0 && (
                  <div className="mb-3">
                    <SecaoRecolhivel
                      chave="orcamento-levantamento-pendencias-desenho"
                      icone={<ClipboardList className="w-4 h-4 text-amber-600 shrink-0" />}
                      titulo="Pendências dos itens do desenho"
                      resumo={`${pendenciasDoDesenho.length} ${pendenciasDoDesenho.length === 1 ? 'pendência' : 'pendências'}`}
                      acoes={
                        orfasDesenho.length > 0 ? (
                          <span className="inline-flex" title={fechado ? MOTIVO_FECHADO : 'Tira do orçamento as linhas de itens do desenho que esta versão não gera mais'}>
                            <button
                              type="button"
                              onClick={() => void executar('ORFAS')}
                              disabled={fechado || ocupado}
                              className="h-8 px-2 rounded-[6px] text-sm font-medium text-blue-600 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              Retirar as que a versão não gera
                            </button>
                          </span>
                        ) : undefined
                      }
                    >
                      <ul className="divide-y divide-gray-100">
                        {pendenciasDoDesenho.map((p) => (
                          <li key={p.id} className="px-4 py-2.5 text-sm text-gray-700">
                            {p.texto}
                          </li>
                        ))}
                      </ul>
                    </SecaoRecolhivel>
                  </div>
                )}

                <StandardTable<LinhaDoDesenho>
                  storageKey="orcamento:levantamento-da-planta:desenho"
                  columns={COLUNAS_DO_DESENHO}
                  rows={linhasDesenho}
                  rowKey={(l) => l.id}
                  loading={carga.estado === 'carregando'}
                  searchText={(l) => `${l.entrada.sinapiItem?.code ?? ''} ${l.entrada.sinapiItem?.description ?? ''} ${l.rotuloDaFamilia} ${l.entrada.phase ?? ''} ${l.entrada.location?.room ?? ''} ${ROTULO_DA_SITUACAO[l.situacao]}`}
                  searchPlaceholder="Buscar item, família ou etapa…"
                  filters={
                    <FilterPopover<SituacaoNoOrcamento | ''>
                      label="Situação"
                      value={filtroDoDesenho}
                      onChange={setFiltroDoDesenho}
                      options={[{ value: '', label: 'Todas' }, ...SITUACOES_DO_DESENHO.map((s) => ({ value: s, label: ROTULO_DA_SITUACAO[s] }))]}
                    />
                  }
                  pagination={{ defaultPageSize: 100 }}
                  selection={{
                    selected: selecionadas,
                    onChange: setSelecionadas,
                    label: (l) => `Selecionar ${l.entrada.sinapiItem?.code ?? l.id} · ${l.rotuloDaFamilia}`,
                  }}
                  sortValue={(key, l) => {
                    if (key === 'item') return `${l.entrada.sinapiItem?.code ?? ''} ${l.entrada.sinapiItem?.description ?? ''}`;
                    if (key === 'familia') return l.rotuloDaFamilia;
                    if (key === 'quantidade') return l.entrada.quantity;
                    if (key === 'situacao') return SITUACOES.indexOf(l.situacao);
                    if (key === 'etapa') return `${l.entrada.group ?? ''} ${l.entrada.phase ?? ''}`;
                    if (key === 'local') return l.entrada.location?.room ?? '';
                    return null;
                  }}
                  renderCell={(key, l) => {
                    const item = l.entrada.sinapiItem;
                    if (key === 'item') {
                      const texto = item ? `${item.code} — ${item.description}` : l.id;
                      return (
                        <span className="block truncate text-sm font-normal text-gray-700" title={texto}>
                          {texto}
                        </span>
                      );
                    }
                    if (key === 'familia') return <span className="block truncate text-sm font-normal text-gray-700">{l.rotuloDaFamilia}</span>;
                    if (key === 'quantidade') {
                      const memoria = l.entrada.calculationMemory;
                      const titulo = [memoria?.formula, ...Object.entries(memoria?.variables ?? {}).filter(([k]) => k !== 'snapshot').map(([k, v]) => `${k} = ${v}`)].filter(Boolean).join('\n');
                      return (
                        <span className="text-sm font-normal text-gray-700 tabular-nums whitespace-nowrap" title={titulo || undefined}>
                          {`${l.entrada.quantity.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} ${item?.unit ?? ''}`}
                        </span>
                      );
                    }
                    if (key === 'situacao')
                      return (
                        <span className={`block truncate text-sm font-normal ${COR_DA_SITUACAO[l.situacao]}`} title={l.detalhe}>
                          {ROTULO_DA_SITUACAO[l.situacao]}
                        </span>
                      );
                    const texto = key === 'etapa' ? [l.entrada.group, l.entrada.phase].filter(Boolean).join(' › ') : l.entrada.location?.room ?? '';
                    return (
                      <span className="block truncate text-sm font-normal text-gray-700" title={texto || undefined}>
                        {texto || '—'}
                      </span>
                    );
                  }}
                  agrupamento={{
                    opcoes: [
                      { value: 'familia', label: 'Família' },
                      { value: 'situacao', label: 'Situação no orçamento' },
                      { value: 'etapa', label: 'Etapa' },
                    ],
                    padrao: 'familia',
                    title: 'Agrupar os itens do desenho',
                    chave: (campo, l) => {
                      if (campo === 'familia') return { key: l.familia, label: l.rotuloDaFamilia };
                      if (campo === 'situacao') return { key: l.situacao, label: ROTULO_DA_SITUACAO[l.situacao] };
                      const etapa = [l.entrada.group, l.entrada.phase].filter(Boolean).join(' › ');
                      return etapa ? { key: etapa, label: etapa } : null;
                    },
                    semRotulo: () => 'Sem etapa',
                    ordem: (campo) => (campo === 'situacao' ? [...SITUACOES] : campo === 'familia' ? 'aparicao' : 'rotulo'),
                  }}
                  empty={
                    doDesenho.length === 0
                      ? {
                          icon: <Inbox className="w-12 h-12 text-gray-300 mx-auto mb-4" />,
                          title: 'Nenhum item que o desenho já diz',
                          subtitle: 'A versão publicada não tem material vinculado no desenho (camadas, esquadrias, guarda-corpos, instalações…). As medidas vão pela aba "Medidas (de-para)".',
                        }
                      : {
                          icon: <Inbox className="w-12 h-12 text-gray-300 mx-auto mb-4" />,
                          title: 'Nenhum item com este filtro',
                          subtitle: 'Troque a situação.',
                          acao: { rotulo: 'Mostrar todas as situações', onClick: () => setFiltroDoDesenho(''), desligadoPor: filtroDoDesenho ? undefined : 'Nenhum filtro de situação ligado' },
                        }
                  }
                />
              </>
            )}

            {/* §10: barra de lote fixa no rodapé, azul. Os botões desligados dizem por quê. */}
            {nMarcadas > 0 && (
              <div
                role="region"
                aria-label="Ações nas linhas marcadas"
                className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 flex flex-wrap items-center gap-3 p-4 bg-blue-600 text-white rounded-2xl shadow-lg shadow-blue-900/20 max-w-[calc(100vw-2rem)]"
              >
                <span className="flex-1 text-sm font-bold whitespace-nowrap">{plural(nMarcadas, 'linha marcada', 'linhas marcadas')}</span>
                {(['ADICIONAR', 'ATUALIZAR', 'RETIRAR'] as const).map((acao) => {
                  const motivo = motivoDesligado(acao);
                  return (
                    <span key={acao} className="inline-flex" title={motivo ?? undefined}>
                      <button
                        type="button"
                        onClick={() => void executar(acao)}
                        disabled={!!motivo}
                        className="h-9 px-3.5 rounded-[6px] bg-white text-blue-700 text-sm font-medium hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        {ROTULO_DA_ACAO[acao]}
                      </button>
                    </span>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setSelecionadas(new Set())}
                  className="inline-flex items-center gap-1.5 h-9 px-3 rounded-[6px] bg-blue-500 text-sm font-medium hover:bg-blue-400"
                >
                  <X className="w-3.5 h-3.5" />
                  Desmarcar
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default TelaLevantamentoDaPlanta;
