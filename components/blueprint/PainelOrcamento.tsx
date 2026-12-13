import React, { useCallback, useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { BlueprintStudy } from '../../types/blueprint';
import { GRUPO_DAS_PARTES_DA_ESCADA, GRUPO_DAS_PARTES_DA_ESQUADRIA, GRUPO_DAS_PECAS_DO_GUARDA_CORPO, MEDIDAS, MEDIDA_POR_ID, type MapeamentoOrcamento } from '../../utils/blueprintBudget';
import { ROTULO_DO_ESTADO, termoDeBuscaDaMedida } from '../../utils/blueprintCoberturaOrcamento';
import DatabasePickerModal from '../DatabasePickerModal';
import PainelComposicoesDePeca from './PainelComposicoesDePeca';
import {
  listOrcamentosDaOrganizacao,
  listSnapshots,
  setStudyProject,
} from '../../services/blueprintService';
import {
  aplicarNoProjeto,
  deleteMapping,
  listMappings,
  orcamentoFechado,
  preverLancamentos,
  referenciaDoOrcamento,
  saveMapping,
  type PreviaOrcamento,
} from '../../services/blueprintBudgetService';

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
}) {
  const [mapeamentos, setMapeamentos] = useState<MapeamentoOrcamento[]>([]);
  const [previa, setPrevia] = useState<PreviaOrcamento | null>(null);
  // Recusa = nenhuma linha gerada; parcial = a linha saiu com parte da medida fora (a rampa). Contadas à parte.
  const recusadas = previa?.divergencias.filter((d) => !d.parcial) ?? [];
  const parciais = previa?.divergencias.filter((d) => d.parcial) ?? [];
  const [carregando, setCarregando] = useState(true);
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [novaMedida, setNovaMedida] = useState(MEDIDAS[0].id);
  const [novoCodigo, setNovoCodigo] = useState('');
  // A obra vinculada vive em estado local porque vincular acontece AQUI: o
  // `study` chega por prop do módulo e não seria reatualizado sem recarregar a
  // lista inteira, contra o §22 do guia.
  const [obraId, setObraId] = useState<string | null>(study.project_id);
  const [obras, setObras] = useState<{ id: string; name: string }[]>([]);
  /**
   * O destino está com o orçamento FECHADO?
   *
   * `null` = ainda não se sabe (sem obra, ou consulta em curso). A trava de
   * verdade é do serviço; isto existe para AVISAR ANTES, em vez de deixar a
   * pessoa montar o de-para, conferir a prévia, clicar e só então descobrir.
   */
  const [destinoFechado, setDestinoFechado] = useState<boolean | null>(null);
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

  // As obras só são buscadas quando faltam — o caso comum é o estudo já
  // vinculado, e aí a lista não serve para nada.
  useEffect(() => {
    if (obraId) return;
    listOrcamentosDaOrganizacao(study.organization_id)
      .then(setObras)
      .catch((e) => setErro(e instanceof Error ? e.message : 'falha ao listar orçamentos'));
  }, [obraId, study.organization_id]);

  async function vincular() {
    if (!escolhida) return;
    setOcupado(true);
    setErro(null);
    try {
      const atualizado = await setStudyProject(study.id, escolhida);
      setObraId(atualizado.project_id);
      // A prévia foi feita sem destino (preço padrão do catálogo): refazer com o do orçamento.
      invalidarPrevia();
      setAviso(`Planta vinculada a "${obras.find((o) => o.id === escolhida)?.name ?? 'orçamento'}".`);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'falha ao vincular');
    } finally {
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
      await saveMapping({
        organization_id: study.organization_id,
        medida: medidaId,
        item_code: itemCode,
        phase: '',
        budget_group: 'Planta Inteligente',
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
    try {
      const snaps = await listSnapshots(study.id);
      if (snaps.length === 0) {
        setErro('Publique uma versão antes — quantitativo não sai de rascunho.');
        return;
      }
      // Com destino, o preço sai da UF/competência DELE — o mesmo que o BudgetEditor mostra.
      const ref = obraId ? await referenciaDoOrcamento(obraId) : {};
      const p = await preverLancamentos(snaps[0].id, undefined, ref);
      setPrevia(p);
      onPrevia?.(p);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'falha ao gerar a prévia');
    } finally {
      setOcupado(false);
    }
  }

  async function aplicar() {
    if (!previa || !obraId) return;
    setOcupado(true);
    setErro(null);
    try {
      const r = await aplicarNoProjeto(obraId, previa.entries, previa.contexto, 'DERIVADO');
      setAviso(
        `${r.adicionadas} linha(s) no orçamento` +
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
    if (!obraId) {
      setDestinoFechado(null);
      return;
    }
    let vivo = true;
    orcamentoFechado(obraId)
      .then((f) => vivo && setDestinoFechado(f))
      // Falhar a consulta NÃO pode bloquear: a trava do serviço continua de pé,
      // e travar a tela por uma leitura que caiu seria pior que deixar seguir.
      .catch(() => vivo && setDestinoFechado(null));
    return () => {
      vivo = false;
    };
  }, [obraId]);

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

      {!obraId && (
        <div className="border-b border-amber-200 bg-amber-50 px-6 py-3">
          <p className="text-xs text-amber-800">
            Esta planta não está vinculada a um orçamento — não há onde aplicar.
            Escolha o orçamento:
          </p>
          <div className="mt-2 flex gap-1.5">
            <select
              value={escolhida}
              onChange={(e) => setEscolhida(e.target.value)}
              aria-label="Orçamento a vincular"
              className="min-w-0 flex-1 rounded-md border border-amber-300 px-2 py-1 text-xs bg-white"
            >
              <option value="">Selecione…</option>
              {obras.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void vincular()}
              disabled={ocupado || !escolhida}
              className="shrink-0 rounded-md border border-amber-400 bg-white px-2 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100 disabled:opacity-40"
            >
              Vincular
            </button>
          </div>
          {obras.length === 0 && (
            <p className="mt-1 text-[11px] text-amber-700">
              Nenhum orçamento nesta organização. Crie o orçamento primeiro, em
              Engenharia › Orçamentos.
            </p>
          )}
        </div>
      )}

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
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
          Medidas mapeadas
        </h3>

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
            className="w-full rounded-md border border-gray-300 px-2 py-1 text-xs bg-white enabled:hover:border-gray-400"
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
              className="min-w-0 flex-1 rounded-md border border-gray-300 px-2 py-1 text-xs bg-white enabled:hover:border-gray-400"
            />
            <button
              type="button"
              onClick={() => void adicionar()}
              disabled={ocupado || !novoCodigo.trim()}
              className="shrink-0 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
            >
              Adicionar
            </button>
          </div>
        </div>
      </div>

      {/* ── Composição por peça (E9.2) ─────────────────────────────────────── */}
      <PainelComposicoesDePeca organizationId={study.organization_id} onMudou={invalidarPrevia} onContagem={setComposicoes} />

      {/* ── Prévia ─────────────────────────────────────────────────────────── */}
      <div className="px-6 py-3">
        <button
          type="button"
          onClick={() => void prever()}
          disabled={ocupado || (mapeamentos.length === 0 && composicoes === 0)}
          title={ocupado ? 'Aguarde: calculando' : mapeamentos.length === 0 && composicoes === 0 ? 'Sem de-para nem composição por peça, não há o que prever' : undefined}
          className="w-full rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
        >
          {ocupado ? 'Calculando…' : 'Ver prévia da versão publicada'}
        </button>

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

            {previa.entries.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">Nenhuma linha gerada.</p>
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
                      ...previa.entries.filter((e) => !GRUPOS_EM_BLOCO_PROPRIO.includes(e.group)),
                      ...GRUPOS_EM_BLOCO_PROPRIO.flatMap((g) => previa.entries.filter((e) => e.group === g)),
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
                    {previa.totalEstimado.toLocaleString('pt-BR', {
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

                <button
                  type="button"
                  onClick={() => void aplicar()}
                  disabled={ocupado || !obraId || destinoFechado === true}
                  title={
                    destinoFechado
                      ? 'O orçamento está fechado'
                      : obraId
                        ? 'Substitui as linhas que esta planta já havia gerado'
                        : 'A planta precisa estar vinculada a um orçamento'
                  }
                  className="mt-2 w-full rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-40"
                >
                  Aplicar no orçamento
                </button>
                <p className="mt-1 text-[11px] text-slate-500">
                  Substitui o que esta planta já havia gerado. Linha digitada à mão não é
                  tocada.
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
