import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { BlueprintStudy } from '../../types/blueprint';
import { GRUPO_DAS_PARTES_DA_ESCADA, GRUPO_DAS_PARTES_DA_ESQUADRIA, GRUPO_DAS_PECAS_DO_GUARDA_CORPO, MEDIDAS, MEDIDA_POR_ID, familiaDaLinha, type MapeamentoOrcamento } from '../../utils/blueprintBudget';
import { ROTULO_DO_ESTADO, termoDeBuscaDaMedida } from '../../utils/blueprintCoberturaOrcamento';
import DatabasePickerModal from '../DatabasePickerModal';
import PainelComposicoesDePeca from './PainelComposicoesDePeca';
import {
  listOrcamentosDaOrganizacao,
  listSnapshots,
  recordAudit,
  setStudyProject,
} from '../../services/blueprintService';
import {
  aplicarNoProjeto,
  confirmarSugestoes,
  deleteMapping,
  eapDoOrcamento,
  linhasQueSaemComVinculo,
  listMappings,
  orcamentoFechado,
  preverLancamentos,
  referenciaDoOrcamento,
  saveMapping,
  sugerirDePara,
  type LinhaQueSaiComVinculo,
  type SugestaoConfirmada,
  type PreviaOrcamento,
  type VinculoDaLinha,
} from '../../services/blueprintBudgetService';
import { useConfirm } from '../ui/confirm';
import SugestoesDoDePara from './SugestoesDoDePara';
import { etapaNaEap, type ResultadoDaSugestao } from '../../utils/blueprintSugestaoDeItem';
import type { BudgetEntry, WBSGroup } from '../../types';
import { carregarDestinoDaPlanta, type DestinoDaPlanta } from '../../services/blueprintDestinoDoOrcamento';
import { criarOrcamentoDaObra } from '../../services/orcamentoDaObraService';

/** Os grupos que SOMAM a outra linha (partes, peças) saem em blocos próprios, nesta ordem, depois das linhas comuns —
 * o bloco separado deixa uma contagem dobrada visível antes de aplicar. */
const GRUPOS_EM_BLOCO_PROPRIO: readonly string[] = [GRUPO_DAS_PARTES_DA_ESQUADRIA, GRUPO_DAS_PECAS_DO_GUARDA_CORPO, GRUPO_DAS_PARTES_DA_ESCADA];

/**
 * RF-122 — de-para e envio para o orçamento da obra.
 *
 * Duas etapas separadas de propósito: PREVER e depois APLICAR. Mandar linha para
 * o orçamento de uma obra não se desfaz com um clique, e a divergência que mais
 * importa — unidade do item incompatível com a dimensão da medida — precisa
 * aparecer ANTES, não depois. Por isso a prévia dá às recusas o mesmo destaque
 * que dá às linhas geradas.
 */
export default function PainelOrcamento({
  study,
  revisao,
  dirty,
  onPrevia,
  noEditor,
}: {
  study: BlueprintStudy;
  revisao: number;
  dirty: boolean;
  /**
   * Reporta a prévia ao editor, que a usa para mostrar o custo ao lado da peça
   * selecionada. Sai daqui porque é aqui que ela é calculada — e ela custa uma
   * ida ao banco e ao catálogo, então calcular de novo lá fora seria pagar duas
   * vezes pelo mesmo número, com o risco de os dois divergirem.
   */
  onPrevia?: (p: PreviaOrcamento | null) => void;
  /**
   * F4: aberto pelo botão "Planta" do orçamento (BudgetEditor). "Aplicar" grava no ESTADO do editor, e o
   * salvamento dele leva ao banco — gravar direto no banco com o editor aberto perderia para o auto-save,
   * que regrava o orçamento que está na tela. Só aplica no orçamento aberto (`orcamentoId`).
   */
  noEditor?: {
    orcamentoId: string;
    aplicar: (novas: BudgetEntry[], studyId: string) => { removidas: number; adicionadas: number };
  };
}) {
  const [mapeamentos, setMapeamentos] = useState<MapeamentoOrcamento[]>([]);
  const [previa, setPrevia] = useState<PreviaOrcamento | null>(null);
  /**
   * F3 dos 5 níveis (15/12/2026): daqui só vai a família DIRETA — o que o desenho já diz o item (camadas, esquadrias,
   * peças, componentes, instalações). As medidas do DE-PARA vão pela tela "Levantamento da Planta" do orçamento, linha a
   * linha e por nível; enviá-las daqui, inteiras, apagaria o nível escolhido lá.
   */
  const diretas = useMemo(() => previa?.entries.filter((e) => familiaDaLinha(String(e.id), study.id) === 'DIRETO') ?? [], [previa, study.id]);
  const doDePara = (previa?.entries.length ?? 0) - diretas.length;
  const totalDasDiretas = diretas.reduce((s, e) => s + e.quantity * (e.sinapiItem?.price ?? 0), 0);
  // Recusa = nenhuma linha gerada; parcial = a linha saiu com parte da medida fora (a rampa). Contadas à parte.
  const recusadas = previa?.divergencias.filter((d) => !d.parcial) ?? [];
  const parciais = previa?.divergencias.filter((d) => d.parcial) ?? [];
  /** F3: medidas que a planta mede e ninguém mapeou — as que "Sugerir itens" propõe. */
  const semMapeamento = previa?.cobertura.faltando.filter((l) => l.estado === 'SEM_MAPEAMENTO').length ?? 0;
  const [carregando, setCarregando] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [novaMedida, setNovaMedida] = useState(MEDIDAS[0].id);
  const [novoCodigo, setNovoCodigo] = useState('');
  // O vínculo vive em estado local porque vincular acontece AQUI: o `study`
  // chega por prop do módulo e não seria reatualizado sem recarregar a lista
  // inteira, contra o §22 do guia.
  const [vinculo, setVinculo] = useState<string | null>(study.project_id);
  /**
   * Para qual orçamento as linhas vão (planta → Empreendimento → obra →
   * orçamento). Só há destino quando a situação é VINCULADO: um vínculo antigo
   * com a OBRA não serve mais (o orçamento que a Engenharia abre é o filho dela).
   */
  const [destino, setDestino] = useState<DestinoDaPlanta | null>(null);
  const orcamentoId = destino?.situacao === 'VINCULADO' ? destino.orcamento?.id ?? null : null;
  /** Aberto no orçamento, mas a planta manda para OUTRO: aplicar aqui gravaria no orçamento errado. */
  const destinoEhOutro = !!noEditor && !!orcamentoId && orcamentoId !== noEditor.orcamentoId;
  /** Só para a planta solta (sem Empreendimento): os orçamentos da organização. */
  const [orcamentosDaOrg, setOrcamentosDaOrg] = useState<{ id: string; name: string }[]>([]);
  const [nomeDoNovo, setNomeDoNovo] = useState('');
  /**
   * O destino está com o orçamento FECHADO?
   *
   * `null` = ainda não se sabe (sem obra, ou consulta em curso). A trava de
   * verdade é do serviço; isto existe para AVISAR ANTES, em vez de deixar a
   * pessoa montar o de-para, conferir a prévia, clicar e só então descobrir.
   */
  const [destinoFechado, setDestinoFechado] = useState<boolean | null>(null);
  /**
   * As linhas que este envio TIRA do orçamento e já têm contrato, compra ou cronograma pendurados.
   * `null` = conferindo. Se a conferência cair, `erroVinculos` — e aplicar passa a pedir confirmação,
   * em vez de afirmar "nada pendurado" com base numa leitura que não aconteceu.
   */
  const [saemComVinculo, setSaemComVinculo] = useState<LinhaQueSaiComVinculo[] | null>(null);
  const [erroVinculos, setErroVinculos] = useState<string | null>(null);
  const confirmar = useConfirm();
  const [escolhida, setEscolhida] = useState('');
  /** E9.2: quantas composições por peça a organização tem — elas também geram linhas sem de-para. */
  const [composicoes, setComposicoes] = useState(0);
  const invalidarPrevia = useCallback(() => {
    // A prévia antiga passa a mentir assim que a composição muda — como no de-para.
    setPrevia(null);
    onPrevia?.(null);
  }, [onPrevia]);

  const recarregar = useCallback(async () => {
    setCarregando(true);
    try {
      setMapeamentos(await listMappings(study.organization_id));
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'falha ao carregar o de-para');
    } finally {
      setCarregando(false);
    }
  }, [study.organization_id]);

  useEffect(() => {
    void recarregar();
  }, [recarregar]);

  /**
   * F3: a EAP do orçamento de destino — onde a sugestão e o "Vincular item" põem a etapa da medida (antes a linha
   * caía sempre em fase vazia). Sem destino, sem EAP: o de-para fica no grupo "Planta Inteligente".
   */
  const [wbsDoDestino, setWbsDoDestino] = useState<WBSGroup[]>([]);
  useEffect(() => {
    let vivo = true;
    setWbsDoDestino([]);
    if (!orcamentoId) return;
    eapDoOrcamento(orcamentoId)
      .then((w) => vivo && setWbsDoDestino(w))
      .catch(() => vivo && setWbsDoDestino([]));
    return () => {
      vivo = false;
    };
  }, [orcamentoId]);
  const [sugestao, setSugestao] = useState<(ResultadoDaSugestao & { wbs: WBSGroup[] }) | null>(null);

  useEffect(() => {
    let vivo = true;
    carregarDestinoDaPlanta({ id: study.id, project_id: vinculo })
      .then((d) => {
        if (!vivo) return;
        setDestino(d);
        setEscolhida('');
        if (d.obra) setNomeDoNovo(`${d.obra.name} — Planta`);
      })
      .catch((e) => vivo && setErro(e instanceof Error ? e.message : 'falha ao resolver o orçamento de destino'));
    return () => {
      vivo = false;
    };
  }, [study.id, vinculo]);

  // A lista da organização só serve à planta solta; nos outros casos o destino
  // sai do Empreendimento.
  useEffect(() => {
    if (destino?.situacao !== 'SEM_EMPREENDIMENTO') return;
    listOrcamentosDaOrganizacao(study.organization_id)
      .then(setOrcamentosDaOrg)
      .catch((e) => setErro(e instanceof Error ? e.message : 'falha ao listar orçamentos'));
  }, [destino?.situacao, study.organization_id]);

  async function vincular(alvo: { id: string; name: string }) {
    setOcupado(true);
    setErro(null);
    try {
      const atualizado = await setStudyProject(study.id, alvo.id);
      setVinculo(atualizado.project_id);
      // A prévia foi feita sem destino (preço padrão do catálogo): refazer com o do orçamento.
      invalidarPrevia();
      setAviso(`Planta vinculada ao orçamento "${alvo.name}".`);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'falha ao vincular');
    } finally {
      setOcupado(false);
    }
  }

  async function criarOrcamento() {
    if (!destino?.obra || !nomeDoNovo.trim()) return;
    setOcupado(true);
    setErro(null);
    try {
      const novo = await criarOrcamentoDaObra(destino.obra.id, nomeDoNovo);
      setOcupado(false);
      await vincular(novo);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'falha ao criar o orçamento');
      setOcupado(false);
    }
  }

  async function adicionar() {
    if (!novoCodigo.trim()) return;
    setOcupado(true);
    try {
      await saveMapping({
        organization_id: study.organization_id,
        medida: novaMedida,
        item_code: novoCodigo,
        phase: '',
        budget_group: 'Planta Inteligente',
        agrupamento: 'TOTAL',
        filtro_ambiente: [],
        active: true,
      });
      setNovoCodigo('');
      // A prévia antiga passa a mentir assim que o de-para muda.
      setPrevia(null);
      onPrevia?.(null);
      await recarregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'falha ao salvar');
    } finally {
      setOcupado(false);
    }
  }

  /**
   * Vincular item a uma medida que a cobertura apontou (P2.56).
   *
   * ⚠️ O caminho antigo existe e continua: escolher a medida no `select` e
   * digitar o código. Só que quem acabou de ler "Área de parede (duas faces)
   * 556 m² · sem item vinculado" tem de reencontrar a mesma medida numa lista de
   * 40 e descobrir sozinho o que procurar no catálogo. Aqui a medida já vem
   * escolhida e a busca já vem preenchida — a escolha do item continua sendo de
   * quem monta o orçamento.
   */
  const [vinculando, setVinculando] = useState<{ medidaId: string; rotulo: string } | null>(null);

  async function vincularItem(medidaId: string, itemCode: string) {
    setOcupado(true);
    try {
      const etapa = etapaNaEap(medidaId, wbsDoDestino);
      await saveMapping({
        organization_id: study.organization_id,
        medida: medidaId,
        item_code: itemCode,
        phase: etapa.phase,
        budget_group: etapa.budget_group,
        agrupamento: 'TOTAL',
        filtro_ambiente: [],
        active: true,
      });
      // A prévia antiga passa a mentir assim que o de-para muda — o mesmo
      // cuidado de `adicionar`.
      setPrevia(null);
      onPrevia?.(null);
      await recarregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'falha ao salvar');
    } finally {
      setOcupado(false);
    }
  }

  async function remover(id: string) {
    setOcupado(true);
    try {
      await deleteMapping(id);
      setPrevia(null);
      onPrevia?.(null);
      await recarregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'falha ao excluir');
    } finally {
      setOcupado(false);
    }
  }

  async function prever() {
    setOcupado(true);
    setErro(null);
    setAviso(null);
    setSugestao(null);
    try {
      const snaps = await listSnapshots(study.id);
      if (snaps.length === 0) {
        setErro('Publique uma versão antes — quantitativo não sai de rascunho.');
        return;
      }
      // Com destino, o preço sai da UF/competência DELE — o mesmo que o BudgetEditor mostra.
      const ref = orcamentoId ? await referenciaDoOrcamento(orcamentoId) : {};
      const p = await preverLancamentos(snaps[0].id, undefined, ref);
      setPrevia(p);
      onPrevia?.(p);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'falha ao gerar a prévia');
    } finally {
      setOcupado(false);
    }
  }

  /** F3: propõe item e etapa para as medidas sem de-para — só propõe; gravar é `confirmarSugeridas`. */
  async function sugerir() {
    if (!previa || !orcamentoId) return;
    setOcupado(true);
    setErro(null);
    try {
      setSugestao(await sugerirDePara(previa, orcamentoId));
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'falha ao sugerir os itens');
    } finally {
      setOcupado(false);
    }
  }

  async function confirmarSugeridas(confirmadas: SugestaoConfirmada[]) {
    setOcupado(true);
    setErro(null);
    let n: number;
    try {
      n = await confirmarSugestoes(study.organization_id, confirmadas);
      setSugestao(null);
      await recarregar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'falha ao gravar as sugestões');
      await recarregar();
      return;
    } finally {
      setOcupado(false);
    }
    // A prévia antiga mente assim que o de-para muda: refaz, e a cobertura sobe na tela.
    await prever();
    setAviso(`${n} de-para gravado(s); a prévia foi refeita com eles.`);
  }

  async function aplicar() {
    if (!previa || !orcamentoId || destinoEhOutro) return;
    if (erroVinculos || (saemComVinculo && saemComVinculo.length > 0)) {
      const ok = await confirmar({
        title: 'Aplicar no orçamento?',
        message: erroVinculos
          ? 'Não foi possível conferir se as linhas que saem do orçamento têm contrato, compra ou cronograma. Aplicar mesmo assim?'
          : `${saemComVinculo!.length} linha(s) que este envio tira do orçamento já têm vínculo: ${resumoDosVinculos(saemComVinculo!)}. ` +
            'A linha sai e o vínculo fica apontando para ela.',
        variant: 'warning',
        confirmLabel: 'Aplicar no orçamento',
      });
      if (!ok) return;
    }
    setOcupado(true);
    setErro(null);
    try {
      const r = noEditor
        ? noEditor.aplicar(diretas, previa.contexto.studyId)
        : await aplicarNoProjeto(orcamentoId, diretas, previa.contexto, 'DIRETO');
      if (noEditor) {
        // Mesma trilha do envio pelo banco. Já aplicou na tela: a auditoria que falhar não desfaz nada.
        await recordAudit({
          organizationId: study.organization_id,
          studyId: study.id,
          action: 'ORCAMENTO_ATUALIZADO',
          targetType: 'PROJECT',
          targetId: orcamentoId,
          metadata: {
            snapshot_id: previa.contexto.snapshotId,
            revision: previa.contexto.revision,
            removidas: r.removidas,
            adicionadas: r.adicionadas,
            escopo: 'DIRETO',
            no_editor: true,
          },
        }).catch((e) => console.warn('auditoria do envio da planta:', e));
      }
      // As que saíram já saíram: reaplicar esta mesma prévia não tira mais nada.
      setSaemComVinculo([]);
      setErroVinculos(null);
      setAviso(
        `${r.adicionadas} linha(s) no orçamento${noEditor ? ' aberto' : ''}` +
          (r.removidas > 0
            ? `, substituindo ${r.removidas} que esta planta havia gerado antes.`
            : '.'),
      );
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'falha ao aplicar');
    } finally {
      setOcupado(false);
    }
  }

  // Reconsultado a cada troca de obra: a pessoa pode fechar o orçamento noutra
  // aba enquanto este painel está aberto, e um valor guardado da montagem
  // mentiria justamente no caso que interessa.
  useEffect(() => {
    if (!orcamentoId) {
      setDestinoFechado(null);
      return;
    }
    let vivo = true;
    orcamentoFechado(orcamentoId)
      .then((f) => vivo && setDestinoFechado(f))
      // Falhar a consulta NÃO pode bloquear: a trava do serviço continua de pé,
      // e travar a tela por uma leitura que caiu seria pior que deixar seguir.
      .catch(() => vivo && setDestinoFechado(null));
    return () => {
      vivo = false;
    };
  }, [orcamentoId]);

  // A cada prévia (ou troca de destino), conferir o que sai com vínculo — antes do clique em Aplicar.
  useEffect(() => {
    setSaemComVinculo(null);
    setErroVinculos(null);
    if (!previa || !orcamentoId) return;
    let vivo = true;
    linhasQueSaemComVinculo(orcamentoId, diretas, study.id, 'DIRETO')
      .then((l) => vivo && setSaemComVinculo(l))
      .catch((e) => vivo && setErroVinculos(e instanceof Error ? e.message : 'falha ao conferir os vínculos'));
    return () => {
      vivo = false;
    };
  }, [previa, diretas, orcamentoId, study.id]);
  const conferindoVinculos = !!previa && !!orcamentoId && saemComVinculo === null && !erroVinculos;

  const definicao = MEDIDA_POR_ID.get(novaMedida);

  return (
    <div className="overflow-y-auto">
      <div className="border-b border-slate-200 px-6 py-3">
        <h2 className="text-sm font-semibold text-slate-800">Orçamento</h2>
        <p className="text-xs text-slate-500">
          De-para entre a medida geométrica e o item do catálogo. A unidade do item tem
          de bater com a dimensão da medida.
        </p>
      </div>

      <SecaoDoDestino
        destino={destino}
        ocupado={ocupado}
        orcamentosDaOrg={orcamentosDaOrg}
        escolhida={escolhida}
        onEscolher={setEscolhida}
        nomeDoNovo={nomeDoNovo}
        onNomeDoNovo={setNomeDoNovo}
        onVincular={(alvo) => void vincular(alvo)}
        onCriar={() => void criarOrcamento()}
      />

      {/* Revisão 0 não é "a versão 0": é a ausência de qualquer versão. Dizer
          "a prévia usa a versão 0" mandaria o usuário procurar um snapshot que
          nunca existiu. */}
      {revisao === 0 ? (
        <p className="border-b border-amber-200 bg-amber-50 px-6 py-2 text-xs text-amber-800">
          Nenhuma versão publicada ainda. O quantitativo nunca sai de rascunho —
          publique antes de gerar a prévia.
        </p>
      ) : (
        dirty && (
          <p className="border-b border-amber-200 bg-amber-50 px-6 py-2 text-xs text-amber-800">
            Há alterações não publicadas. A prévia usa a versão {revisao} — não o que
            está na tela.
          </p>
        )
      )}

      {/* ── De-para ────────────────────────────────────────────────────────── */}
      <div className="border-b border-slate-200 px-6 py-3">
        <h3 className="text-sm font-semibold text-slate-700">Medidas mapeadas</h3>

        {carregando ? (
          <p className="mt-2 text-xs text-slate-500">Carregando…</p>
        ) : mapeamentos.length === 0 ? (
          <p className="mt-2 text-xs text-slate-500">
            Nenhuma medida mapeada. Sem de-para, o quantitativo não vira linha de
            orçamento.
          </p>
        ) : (
          <ul className="mt-2 space-y-1.5">
            {mapeamentos.map((m) => (
              <li
                key={m.id}
                className="flex items-start gap-2 rounded border border-slate-200 px-2 py-1.5"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-slate-700">
                    {MEDIDA_POR_ID.get(m.medida)?.rotulo ?? m.medida}
                  </p>
                  <p className="truncate text-[11px] text-slate-500">
                    {m.item_code} · {m.agrupamento === 'TOTAL' ? 'total' : 'por elemento'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void remover(m.id)}
                  disabled={ocupado}
                  aria-label={`Remover mapeamento de ${m.medida}`}
                  className="shrink-0 rounded p-1 pointer-coarse:p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </li>
            ))}
          </ul>
        )}

        <div className="mt-3 space-y-1.5">
          <select
            value={novaMedida}
            onChange={(e) => setNovaMedida(e.target.value)}
            aria-label="Medida"
            className="h-9 w-full rounded-[6px] border border-gray-300 bg-white px-2 text-sm enabled:hover:border-gray-400"
          >
            {MEDIDAS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.rotulo} ({m.dimensao})
              </option>
            ))}
          </select>
          {definicao && <p className="text-[11px] text-slate-500">{definicao.descricao}</p>}

          <div className="flex gap-1.5">
            <input
              value={novoCodigo}
              onChange={(e) => setNovoCodigo(e.target.value)}
              placeholder="Código do item"
              aria-label="Código do item no catálogo"
              className={CAMPO}
            />
            <span title={novoCodigo.trim() ? undefined : 'Digite o código do item'}>
              <button
                type="button"
                onClick={() => void adicionar()}
                disabled={ocupado || !novoCodigo.trim()}
                className="h-9 shrink-0 rounded-[6px] border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40"
              >
                Adicionar
              </button>
            </span>
          </div>
        </div>
      </div>

      {/* ── Composição por peça (E9.2) ─────────────────────────────────────── */}
      <PainelComposicoesDePeca organizationId={study.organization_id} onMudou={invalidarPrevia} onContagem={setComposicoes} />

      {/* ── Prévia ─────────────────────────────────────────────────────────── */}
      <div className="px-6 py-3">
        <span
          className="block"
          title={ocupado ? 'Aguarde: calculando' : undefined}
        >
          {/* ⚠️ Sem de-para nenhum a prévia AINDA serve (F5, 13/12/2026): é ela que mostra a cobertura e libera
              "Sugerir itens". Desligá-la com zero de-para trancava a organização que começa do zero. */}
          <button
            type="button"
            onClick={() => void prever()}
            disabled={ocupado}
            className="h-9 w-full rounded-[6px] border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40"
          >
            {ocupado ? 'Calculando…' : 'Ver prévia da versão publicada'}
          </button>
        </span>

        {erro && <p className="mt-2 text-xs text-red-600">{erro}</p>}
        {aviso && <p className="mt-2 text-xs text-emerald-700">{aviso}</p>}

        {previa && (
          <>
            {recusadas.length > 0 && (
              <div className="mt-3 rounded border border-red-200 bg-red-50 p-2">
                {/* "linha(s) recusada(s)", não "mapeamento(s)": desde as camadas
                    de parede, a recusa também vem de material vinculado no
                    DESENHO, que não passa por mapeamento nenhum. O rótulo antigo
                    mandaria o usuário procurar no de-para um item que não está
                    lá. */}
                <p className="text-xs font-semibold text-red-800">
                  {recusadas.length} linha(s) recusada(s)
                </p>
                <ul className="mt-1 space-y-1">
                  {recusadas.map((d, i) => (
                    // A chave leva o índice porque `mapeamentoId` não é único
                    // entre as duas origens: as divergências de camada usam ids
                    // sintéticos (`camada:<código>`), e uma colisão faria uma
                    // das mensagens sumir da lista.
                    <li key={`${d.mapeamentoId}-${i}`} className="text-[11px] text-red-700">
                      {d.motivo}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* PARCIAIS (12/12/2026): a linha saiu, só parte da medida ficou fora (a rampa numa linha de degrau em
                un/m). Não é recusa — contá-la como "recusada" dizia que faltava uma linha que está na prévia. */}
            {parciais.length > 0 && (
              <div className="mt-3 rounded border border-amber-200 bg-amber-50 p-2">
                <p className="text-xs font-semibold text-amber-800">
                  {parciais.length} linha(s) gerada(s) com parte de fora
                </p>
                <ul className="mt-1 space-y-1">
                  {parciais.map((d, i) => (
                    <li key={`${d.mapeamentoId}-${i}`} className="text-[11px] text-amber-800">
                      {d.motivo}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* COBERTURA (P2.55).
                ⚠️ FORA do ramo "tem linhas", e não dentro dele. O teste pegou
                isto: com zero linhas geradas o painel dizia só "Nenhuma linha
                gerada" — e é exatamente aí que a cobertura importa, porque é
                quando a planta inteira está fora do orçamento.
                ⚠️ O total acima soma o que TEM item. O que a planta mede e
                ninguém mapeou não aparece nem como divergência — divergência é
                mapeamento que falhou; aqui nem há mapeamento —, e sem este
                bloco o total pareceria completo. */}
            <div className="mt-3 rounded-md border border-slate-200 bg-slate-50 p-2" data-testid="cobertura-orcamento">
              <p className="text-xs text-slate-700">
                <strong>
                  {previa.cobertura.comPreco} de {previa.cobertura.medidasComQuantidade} medida(s) da planta têm preço.
                </strong>{' '}
                O total acima é só dessas.
              </p>
              {semMapeamento > 0 && !sugestao && (
                <span
                  className="mt-2 inline-block"
                  title={
                    !orcamentoId
                      ? 'Escolha o orçamento de destino: a sugestão usa a UF, o preço e a EAP dele'
                      : ocupado
                        ? 'Aguarde'
                        : 'Propõe um item do catálogo e a etapa da EAP para cada medida sem item — nada é gravado antes de confirmar'
                  }
                >
                  <button
                    type="button"
                    className="h-9 rounded-[6px] border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                    onClick={() => void sugerir()}
                    disabled={ocupado || !orcamentoId}
                  >
                    Sugerir itens ({semMapeamento})
                  </button>
                </span>
              )}
              {sugestao && (
                <SugestoesDoDePara
                  resultado={sugestao}
                  ocupado={ocupado}
                  onConfirmar={(c) => void confirmarSugeridas(c)}
                  onFechar={() => setSugestao(null)}
                />
              )}
              {previa.cobertura.faltando.length === 0 ? (
                <p className="mt-1 text-[11px] text-slate-500" data-testid="cobertura-completa">
                  Tudo o que a planta mede está no orçamento.
                </p>
              ) : (
                <>
                  <p className="mt-1 text-[11px] text-slate-500">
                    Fora do orçamento, da maior quantidade para a menor:
                  </p>
                  <ul className="mt-1 space-y-0.5" data-testid="cobertura-faltando">
                    {previa.cobertura.faltando.slice(0, 12).map((l) => (
                      <li key={l.medidaId} className="text-[11px] text-slate-600">
                        <span className="font-medium text-slate-700">{l.rotulo}</span>{' '}
                        <span className="tabular-nums">
                          {l.quantidade.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} {l.dimensao.toLowerCase()}
                        </span>{' '}
                        · {ROTULO_DO_ESTADO[l.estado]}
                        {l.itemCode ? ` (${l.itemCode})` : ''}{' '}
                        <button
                          type="button"
                          onClick={() => setVinculando({ medidaId: l.medidaId, rotulo: l.rotulo })}
                          disabled={ocupado}
                          className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                          aria-label={`Vincular item a ${l.rotulo}`}
                        >
                          Vincular item
                        </button>
                      </li>
                    ))}
                  </ul>
                  {previa.cobertura.faltando.length > 12 && (
                    <p className="mt-1 text-[11px] text-slate-400">
                      e mais {previa.cobertura.faltando.length - 12} medida(s).
                    </p>
                  )}
                </>
              )}
            </div>

            {doDePara > 0 && (
              <p className="mt-3 text-xs text-slate-600" data-testid="de-para-pela-tela">
                {`${doDePara} linha(s) das medidas do de-para vão ao orçamento pela tela "Levantamento da Planta" (botão Planta do orçamento): lá se escolhe o nível — global, torre, pavimento, unidade ou ambiente — e o que entra.`}
              </p>
            )}
            {diretas.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">Nenhuma linha do que o desenho já diz o item (camadas, esquadrias, peças, instalações).</p>
            ) : (
              <>
                <table className="mt-3 w-full text-[11px]">
                  <caption className="sr-only">
                    Linhas que serão enviadas ao orçamento
                  </caption>
                  <thead>
                    <tr className="text-left text-slate-500">
                      <th scope="col" className="pb-1 font-medium">
                        Item
                      </th>
                      <th scope="col" className="pb-1 text-right font-medium">
                        Qtd.
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {/* Partes da esquadria (3a), peças do guarda-corpo e partes da escada (3c) — ver GRUPOS_EM_BLOCO_PROPRIO. */}
                    {[
                      ...diretas.filter((e) => !GRUPOS_EM_BLOCO_PROPRIO.includes(e.group)),
                      ...GRUPOS_EM_BLOCO_PROPRIO.flatMap((g) => diretas.filter((e) => e.group === g)),
                    ].map((e, i, todas) => (
                      <React.Fragment key={e.id}>
                        {GRUPOS_EM_BLOCO_PROPRIO.includes(e.group) && todas[i - 1]?.group !== e.group && (
                          <tr>
                            <th scope="row" colSpan={2} className="pb-1 pt-2 text-left font-medium text-slate-700">
                              {e.group}
                            </th>
                          </tr>
                        )}
                        <tr>
                          <td className="py-1 pr-2 text-slate-700">
                            {e.sinapiItem.code}
                            {e.location?.room ? ` · ${e.location.room}` : ''}
                          </td>
                          <td className="py-1 text-right tabular-nums text-slate-700">
                            {e.quantity.toFixed(2)} {e.sinapiItem.unit}
                          </td>
                        </tr>
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>

                <p className="mt-2 text-xs text-slate-600">
                  Total estimado{' '}
                  <span className="font-semibold text-slate-800">
                    {totalDasDiretas.toLocaleString('pt-BR', {
                      style: 'currency',
                      currency: 'BRL',
                    })}
                  </span>
                </p>


                {destinoFechado && (
                  <p className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] text-amber-800">
                    O orçamento está <strong>fechado</strong>. Para aplicar,
                    reabra-o na tela de Orçamento (&quot;Em Andamento&quot;). Nada daqui o
                    altera enquanto estiver assim.
                  </p>
                )}

                {saemComVinculo && saemComVinculo.length > 0 && (
                  <div className="mt-2 rounded-[6px] border border-amber-200 bg-amber-50 p-2" data-testid="saem-com-vinculo">
                    <p className="text-xs font-semibold text-amber-800">
                      {saemComVinculo.length} linha(s) saem do orçamento com vínculo: {resumoDosVinculos(saemComVinculo)}
                    </p>
                    <ul className="mt-1 space-y-0.5">
                      {saemComVinculo.slice(0, 8).map((l) => (
                        <li key={l.id} className="text-[11px] text-amber-800">
                          {l.descricao} · {l.vinculos.map((v) => ROTULO_CURTO_DO_VINCULO[v]).join(', ')}
                        </li>
                      ))}
                    </ul>
                    {saemComVinculo.length > 8 && (
                      <p className="mt-1 text-[11px] text-amber-800">e mais {saemComVinculo.length - 8} linha(s).</p>
                    )}
                    <p className="mt-1 text-[11px] text-amber-800">
                      Esta planta as gerou antes e esta versão não as gera mais. Aplicar pede confirmação.
                    </p>
                  </div>
                )}
                {erroVinculos && (
                  <p className="mt-2 text-[11px] text-amber-800">
                    Não deu para conferir o que sai do orçamento ({erroVinculos}). Aplicar pede confirmação.
                  </p>
                )}

                <span
                  className="mt-2 block"
                  title={
                    destinoFechado
                      ? 'O orçamento está fechado'
                      : destinoEhOutro
                        ? `A planta está vinculada ao orçamento "${destino?.orcamento?.name ?? ''}", não a este: abra-o para aplicar`
                      : !orcamentoId
                        ? 'A planta precisa estar vinculada a um orçamento'
                        : conferindoVinculos
                          ? 'Aguarde: conferindo o que sai do orçamento'
                          : 'Substitui as linhas de camadas, esquadrias, peças e instalações que esta planta já havia gerado'
                  }
                >
                  <button
                    type="button"
                    onClick={() => void aplicar()}
                    disabled={ocupado || !orcamentoId || destinoEhOutro || destinoFechado === true || conferindoVinculos}
                    className="h-9 w-full rounded-[6px] bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-40"
                  >
                    Aplicar no orçamento
                  </button>
                </span>
                <p className="mt-1 text-[11px] text-slate-500">
                  Substitui as linhas destas famílias que esta planta já havia gerado. Linha digitada à mão e as
                  das medidas do de-para (tela do levantamento) não são tocadas.
                </p>
              </>
            )}
          </>
        )}
      </div>
      {/* CATÁLOGO já buscando o termo da medida (P2.56). É termo de busca, e
          não sugestão de item: "área de parede" não casa com nenhum item pelo
          nome — o certo depende de bloco, espessura e de como a obra orça. */}
      <DatabasePickerModal
        isOpen={vinculando !== null}
        onClose={() => setVinculando(null)}
        title={vinculando ? `Item para "${vinculando.rotulo}"` : 'Item'}
        subtitle="A unidade do item tem de casar com a dimensão da medida — a prévia recusa o que não casar."
        termoInicial={vinculando ? termoDeBuscaDaMedida(vinculando.medidaId, vinculando.rotulo) : undefined}
        onSelect={(item) => {
          const alvo = vinculando;
          setVinculando(null);
          if (alvo) void vincularItem(alvo.medidaId, item.code);
        }}
      />
    </div>
  );
}

const ROTULO_DO_VINCULO: Record<VinculoDaLinha, string> = {
  contrato: 'em contrato',
  compras: 'no plano de compras',
  cronograma: 'no cronograma',
};
const ROTULO_CURTO_DO_VINCULO: Record<VinculoDaLinha, string> = {
  contrato: 'contrato',
  compras: 'compras',
  cronograma: 'cronograma',
};

/** "2 em contrato, 1 no cronograma" — uma linha pode contar em mais de um. */
function resumoDosVinculos(linhas: LinhaQueSaiComVinculo[]): string {
  return (Object.keys(ROTULO_DO_VINCULO) as VinculoDaLinha[])
    .map((v) => [v, linhas.filter((l) => l.vinculos.includes(v)).length] as const)
    .filter(([, n]) => n > 0)
    .map(([v, n]) => `${n} ${ROTULO_DO_VINCULO[v]}`)
    .join(', ');
}

const CAMPO = 'h-9 min-w-0 flex-1 rounded-[6px] border border-gray-300 bg-white px-2 text-sm enabled:hover:border-gray-400';
const BOTAO =
  'h-9 shrink-0 rounded-md border border-amber-400 bg-white px-3 text-sm font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-40';

/**
 * Para onde as linhas vão — o caminho Empreendimento › Obra › Orçamento.
 *
 * Mostra a situação e a ÚNICA ação que cabe nela: confirmar o orçamento
 * sugerido, escolher entre os da obra, criar um, ou (planta solta) escolher
 * entre os da organização. A obra NÃO se cria aqui: mora no Empreendimento.
 */
function SecaoDoDestino({
  destino,
  ocupado,
  orcamentosDaOrg,
  escolhida,
  onEscolher,
  nomeDoNovo,
  onNomeDoNovo,
  onVincular,
  onCriar,
}: {
  destino: DestinoDaPlanta | null;
  ocupado: boolean;
  orcamentosDaOrg: { id: string; name: string }[];
  escolhida: string;
  onEscolher: (id: string) => void;
  nomeDoNovo: string;
  onNomeDoNovo: (nome: string) => void;
  onVincular: (alvo: { id: string; name: string }) => void;
  onCriar: () => void;
}) {
  if (!destino) return null;
  const caminho = [destino.empreendimento?.name, destino.obra?.name, destino.orcamento?.name].filter(Boolean).join(' › ');

  if (destino.situacao === 'VINCULADO') {
    return (
      <p className="border-b border-slate-200 px-6 py-2 text-xs text-slate-600" data-testid="destino-do-orcamento">
        Destino: <span className="font-medium text-slate-800">{caminho}</span>
      </p>
    );
  }

  const lista = destino.situacao === 'SEM_EMPREENDIMENTO' ? orcamentosDaOrg : destino.orcamentos;
  const alvoEscolhido = lista.find((o) => o.id === escolhida) ?? null;

  return (
    <div className="border-b border-amber-200 bg-amber-50 px-6 py-3" data-testid="destino-do-orcamento">
      {caminho && <p className="text-xs font-medium text-amber-900">{caminho}</p>}
      {destino.legadoObra && (
        <p className="mt-1 text-xs text-amber-800">
          Esta planta estava ligada à obra, não a um orçamento. Confirme o orçamento de destino.
        </p>
      )}

      {destino.situacao === 'CONFIRMAR' && destino.orcamento && (
        <div className="mt-2 flex items-center gap-2">
          <p className="min-w-0 flex-1 text-xs text-amber-800">
            As linhas vão para o orçamento <strong>{destino.orcamento.name}</strong>, da obra.
          </p>
          <button type="button" className={BOTAO} disabled={ocupado} onClick={() => onVincular(destino.orcamento!)}>
            Usar este orçamento
          </button>
        </div>
      )}

      {(destino.situacao === 'ESCOLHER' || destino.situacao === 'SEM_EMPREENDIMENTO') && (
        <>
          <p className="mt-1 text-xs text-amber-800">
            {destino.situacao === 'ESCOLHER'
              ? 'A obra tem mais de um orçamento. Escolha para qual as linhas vão:'
              : 'Esta planta não está ligada a um Empreendimento. Escolha o orçamento:'}
          </p>
          <div className="mt-2 flex gap-1.5">
            <select value={escolhida} onChange={(e) => onEscolher(e.target.value)} aria-label="Orçamento a vincular" className={CAMPO}>
              <option value="">Selecione…</option>
              {lista.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
            <span title={alvoEscolhido ? undefined : 'Escolha um orçamento na lista'}>
              <button type="button" className={BOTAO} disabled={ocupado || !alvoEscolhido} onClick={() => alvoEscolhido && onVincular(alvoEscolhido)}>
                Vincular
              </button>
            </span>
          </div>
          {lista.length === 0 && (
            <p className="mt-1 text-[11px] text-amber-700">
              Nenhum orçamento nesta organização. Crie o orçamento primeiro, em Engenharia › Orçamentos.
            </p>
          )}
        </>
      )}

      {destino.situacao === 'CRIAR_ORCAMENTO' && (
        <>
          <p className="mt-1 text-xs text-amber-800">A obra ainda não tem orçamento. Crie um, já pendurado nela:</p>
          <div className="mt-2 flex gap-1.5">
            <input
              value={nomeDoNovo}
              onChange={(e) => onNomeDoNovo(e.target.value)}
              aria-label="Nome do novo orçamento"
              className={CAMPO}
            />
            <span title={nomeDoNovo.trim() ? undefined : 'Dê um nome ao orçamento'}>
              <button type="button" className={BOTAO} disabled={ocupado || !nomeDoNovo.trim()} onClick={onCriar}>
                Criar orçamento
              </button>
            </span>
          </div>
        </>
      )}

      {destino.situacao === 'SEM_OBRA' && (
        <p className="mt-1 text-xs text-amber-800">
          O Empreendimento ainda não tem obra, e o orçamento se pendura nela. Crie a obra no Empreendimento, em
          Vinculações
          {destino.empreendimento && (
            <>
              {' '}
              —{' '}
              <a className="font-medium underline" href={`#/empreendimentos?id=${destino.empreendimento.id}`}>
                abrir o Empreendimento
              </a>
            </>
          )}
          .
        </p>
      )}
    </div>
  );
}
