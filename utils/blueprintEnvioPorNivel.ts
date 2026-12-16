/**
 * O ENVIO POR NÍVEL DO LEVANTAMENTO AO ORÇAMENTO (15/12/2026, F3 dos 5 níveis).
 *
 * Plano: docs/planos/2026-12-14-levantamento-da-planta-5-niveis.md. Na tela "Levantamento da Planta" a pessoa marca
 * linhas (medida × local no nível escolhido) e as adiciona, retira ou atualiza no orçamento — o que ela marcou, nada
 * além. Puro: recebe as linhas da tela, o orçamento e o que a prévia da versão resolveu do de-para (item, conversão de
 * unidade, filtro de ambientes); devolve as linhas do orçamento e o plano de cada ação.
 *
 * ─── OS IDS ─────────────────────────────────────────────────────────────────
 *
 *   bp:{estudo}:{mapeamento}:total            Global                (o mesmo de antes)
 *   bp:{estudo}:{mapeamento}:torre~{id|comum} Torre                 (comum = sem torre)
 *   bp:{estudo}:{mapeamento}:pav~{uid|sem}    Pavimento
 *   bp:{estudo}:{mapeamento}:un~{chave|comum} Unidade               (comum = áreas comuns)
 *   bp:{estudo}:{mapeamento}:{uid}            Ambiente              (o mesmo do "por elemento" de antes)
 *   bp:{estudo}:{mapeamento}:amb~fora         Ambiente, fora de ambiente
 *
 * O id é estável por mapeamento × nível × local: atualizar para a versão nova regrava a MESMA linha, e o contrato, a
 * compra e o cronograma pendurados nela continuam apontando para ela.
 *
 * ─── UM NÍVEL POR MEDIDA EM CADA ORÇAMENTO ──────────────────────────────────
 *
 * A mesma área de piso por pavimento E por ambiente seria contada duas vezes. Adicionar num nível uma medida que o
 * orçamento já tem noutro TROCA o nível: as linhas do outro saem (e o plano diz quantas, para a tela mostrar os
 * vínculos antes).
 */
import type { BudgetEntry, SinapiItem } from '../types';
import { mesmaUnidade } from './blueprintTrocaNoOrcamento';
import { comFator, familiaDaLinha, prefixoDoEstudo, type MapeamentoOrcamento, type UnidadeResolvida } from './blueprintBudget';
import type { LinhaDoLevantamento, NivelDoLevantamento } from './blueprintLevantamento';
import { PECA_DA_FAMILIA, valorDaCamada, type CamadaDoEnvio, type EscolhaDeUnidade, type UnidadeDiferente } from './blueprintCamadasNoEnvio';

/** O nível de uma linha que já está no orçamento. `ELEMENTO` = o "por elemento" antigo de uma medida que não é de ambiente. */
export type NivelNoOrcamento = NivelDoLevantamento | 'ELEMENTO';

export const ROTULO_DO_NIVEL_NO_ORCAMENTO: Record<NivelNoOrcamento, string> = {
  GLOBAL: 'Global',
  TORRE: 'Torre',
  PAVIMENTO: 'Pavimento',
  UNIDADE: 'Unidade',
  AMBIENTE: 'Ambiente',
  ELEMENTO: 'Por peça (envio antigo)',
};

/** Onde a linha fica no orçamento (`BudgetEntry.location`). */
export type OndeDaLinha = NonNullable<BudgetEntry['location']>;

/** O que o envio precisa de uma linha da tela (`LinhaDaTela` serve). */
export interface LinhaDoEnvio {
  medida: string;
  rotuloDaMedida: string;
  nivel: NivelDoLevantamento;
  chave: string | null;
  local: string;
  partes: readonly { linha: Pick<LinhaDoLevantamento, 'ref' | 'valor' | 'formula'> & { variaveis?: LinhaDoLevantamento['variaveis'] }; fracao: number }[];
  /** Torre, pavimento, unidade e ambiente quando a linha é de um só; vazio no Global. */
  onde: OndeDaLinha;
}

/** Um mapeamento do de-para que gera linha nesta versão: o item achado, a unidade conferida e o filtro aplicado. */
export interface MapeamentoDoEnvio {
  mapeamento: Pick<MapeamentoOrcamento, 'id' | 'medida' | 'phase' | 'budget_group'>;
  item: SinapiItem;
  conversao: UnidadeResolvida;
  /** Os elementos que o filtro de ambientes deixa entrar; `null` = sem filtro (todos). */
  refs: string[] | null;
  /** C4/C4b (materiais-em-composicoes): a composição de uma camada do modelo — mede cada peça na grandeza da camada. */
  camada?: CamadaDoEnvio;
  /** C4: a grandeza da Planta não é a unidade da composição — sem a resposta da pessoa (`escolhasDeUnidade`), não sai. */
  unidadeDiferente?: UnidadeDiferente;
}

export interface ContextoDoEnvio {
  studyId: string;
  snapshotId: string;
  procedencia: string;
  /** Os mapeamentos ATIVOS que passaram pela trava de unidade (`PreviaOrcamento.envio`). */
  envio: readonly MapeamentoDoEnvio[];
  /** Todos os mapeamentos do de-para (ativos ou não): a linha de um desligado ainda é da medida dele. */
  mapeamentos: readonly Pick<MapeamentoOrcamento, 'id' | 'medida'>[];
  /** O nível mais fino de cada medida no levantamento — para dizer se o "por elemento" antigo era por ambiente. */
  alcance: ReadonlyMap<string, NivelDoLevantamento>;
  /** C4: a resposta à unidade diferente, por mapeamento (a tela pergunta antes de enviar). */
  escolhasDeUnidade?: ReadonlyMap<string, EscolhaDeUnidade>;
}

const MARCA: Partial<Record<NivelDoLevantamento, string>> = { TORRE: 'torre~', PAVIMENTO: 'pav~', UNIDADE: 'un~' };
const SEM_CHAVE: Partial<Record<NivelDoLevantamento, string>> = { TORRE: 'comum', PAVIMENTO: 'sem', UNIDADE: 'comum' };
const FORA_DE_AMBIENTE = 'amb~fora';

/** O fim do id da linha no nível × local. */
export function sufixoDoEnvio(nivel: NivelDoLevantamento, chave: string | null): string {
  if (nivel === 'GLOBAL') return 'total';
  if (nivel === 'AMBIENTE') return chave ?? FORA_DE_AMBIENTE;
  return `${MARCA[nivel]}${chave ?? SEM_CHAVE[nivel]}`;
}

export const idDoEnvio = (studyId: string, mapeamentoId: string, nivel: NivelDoLevantamento, chave: string | null) =>
  `${prefixoDoEstudo(studyId)}${mapeamentoId}:${sufixoDoEnvio(nivel, chave)}`;

/** O formato do fim do id: o nível, sem saber ainda se um uid solto é de ambiente. */
function formatoDoSufixo(sufixo: string): NivelDoLevantamento | 'SOLTO' {
  if (sufixo === 'total') return 'GLOBAL';
  if (sufixo === FORA_DE_AMBIENTE) return 'AMBIENTE';
  for (const [n, m] of Object.entries(MARCA) as [NivelDoLevantamento, string][]) if (sufixo.startsWith(m)) return n;
  return 'SOLTO';
}

/** Uma linha do de-para desta planta no orçamento: o mapeamento e o fim do id; `null` = não é do de-para dela. */
export function lerLinhaDoDePara(id: string, studyId: string): { mapeamentoId: string; sufixo: string } | null {
  if (familiaDaLinha(id, studyId) !== 'DE_PARA') return null;
  const resto = id.slice(prefixoDoEstudo(studyId).length);
  const i = resto.indexOf(':');
  if (i <= 0 || i === resto.length - 1) return null;
  return { mapeamentoId: resto.slice(0, i), sufixo: resto.slice(i + 1) };
}

/** O nível de uma linha do orçamento da medida (um uid solto é Ambiente só se a medida chega ao ambiente). */
function nivelDoSufixo(sufixo: string, alcanceDaMedida: NivelDoLevantamento | undefined): NivelNoOrcamento {
  const f = formatoDoSufixo(sufixo);
  if (f !== 'SOLTO') return f;
  return alcanceDaMedida === 'AMBIENTE' ? 'AMBIENTE' : 'ELEMENTO';
}

/** As linhas do de-para desta planta no orçamento, agrupadas pela medida do mapeamento. */
export interface IndiceDoOrcamento {
  porId: ReadonlyMap<string, BudgetEntry>;
  /** medida → as linhas dela, com o nível de cada. */
  porMedida: ReadonlyMap<string, { entry: BudgetEntry; nivel: NivelNoOrcamento }[]>;
  /** Linhas de um mapeamento que não existe mais no de-para. */
  orfas: BudgetEntry[];
}

export function indiceDoOrcamento(orcamento: readonly BudgetEntry[], ctx: Pick<ContextoDoEnvio, 'studyId' | 'mapeamentos' | 'alcance'>): IndiceDoOrcamento {
  const medidaDe = new Map(ctx.mapeamentos.map((m) => [m.id, m.medida]));
  const porId = new Map<string, BudgetEntry>();
  const porMedida = new Map<string, { entry: BudgetEntry; nivel: NivelNoOrcamento }[]>();
  const orfas: BudgetEntry[] = [];
  for (const e of orcamento) {
    const id = String(e.id);
    const lido = lerLinhaDoDePara(id, ctx.studyId);
    if (!lido) continue;
    porId.set(id, e);
    const medida = medidaDe.get(lido.mapeamentoId);
    if (!medida) {
      orfas.push(e);
      continue;
    }
    const lista = porMedida.get(medida) ?? [];
    lista.push({ entry: e, nivel: nivelDoSufixo(lido.sufixo, ctx.alcance.get(medida)) });
    porMedida.set(medida, lista);
  }
  return { porId, porMedida, orfas };
}

/** Os ids que a linha da tela tem (ou teria) no orçamento: um por mapeamento da medida, ativo ou não. */
export function idsDaLinha(linha: Pick<LinhaDoEnvio, 'medida' | 'nivel' | 'chave'>, ctx: Pick<ContextoDoEnvio, 'studyId' | 'mapeamentos'>): string[] {
  return ctx.mapeamentos.filter((m) => m.medida === linha.medida).map((m) => idDoEnvio(ctx.studyId, m.id, linha.nivel, linha.chave));
}

const NUM = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });

/** As linhas do orçamento que a linha da tela gera nesta versão: uma por mapeamento ativo da medida com valor. */
export function lancamentosDaLinha(linha: LinhaDoEnvio, ctx: ContextoDoEnvio): BudgetEntry[] {
  const out: BudgetEntry[] = [];
  for (const e of ctx.envio) {
    if (e.mapeamento.medida !== linha.medida) continue;
    const filtro = e.refs ? new Set(e.refs) : null;
    const partes = filtro ? linha.partes.filter((p) => filtro.has(p.linha.ref)) : linha.partes;
    const valor = partes.reduce((s, p) => s + (e.camada ? valorDaCamada(p.linha, e.camada) : p.linha.valor) * p.fracao, 0);
    if (Math.abs(valor) < 1e-9) continue;
    // C4: unidade diferente da composição — só com a resposta da pessoa. A equivalência converte como no de-para; na
    // unidade da Planta, a linha leva a quantidade medida, a unidade da Planta e preço zero, marcada até alguém conferir.
    let conversao = e.conversao;
    let item = e.item;
    let naUnidadeDaPlanta = false;
    if (e.unidadeDiferente) {
      const escolha = ctx.escolhasDeUnidade?.get(e.mapeamento.id);
      if (escolha === 'EQUIVALENCIA' && e.unidadeDiferente.equivalencia) conversao = e.unidadeDiferente.equivalencia;
      else if (escolha === 'PLANTA') {
        item = { ...e.item, unit: e.unidadeDiferente.unidadeDaPlanta, price: 0 };
        naUnidadeDaPlanta = true;
      } else continue;
    }
    const q = comFator(conversao, valor);
    const [umaPeca, pecas] = e.camada ? PECA_DA_FAMILIA[e.camada.familia] : ['', ''];
    const base = e.camada
      ? `${partes.length === 1 ? `um${umaPeca === 'parede' ? 'a' : ''} ${umaPeca}` : `soma de ${partes.length} ${pecas}`} · camada ${e.camada.indice + 1}${e.camada.medirEm === 'VOLUME' ? ' (área × espessura)' : e.camada.medirEm === 'COMPRIMENTO' ? (e.camada.familia === 'PISO' || e.camada.familia === 'FORRO' ? ' (perímetro)' : ' (comprimento)') : e.camada.familia === 'PAREDE' ? ' (área da face)' : ' (área)'}`
      : partes.length === 1 ? (partes[0].linha.formula ?? linha.rotuloDaMedida) : `soma de ${partes.length} elementos`;
    const u = conversao.unidadeInformada;
    out.push({
      id: idDoEnvio(ctx.studyId, e.mapeamento.id, linha.nivel, linha.chave),
      sinapiItem: item,
      ...(naUnidadeDaPlanta ? { unidadeDiferenteDaComposicao: { unidade: e.item.unit } } : {}),
      phase: e.mapeamento.phase,
      group: e.mapeamento.budget_group,
      discipline: 'Planta Inteligente',
      ...q,
      ...(Object.keys(linha.onde).length > 0 ? { location: { ...linha.onde } } : {}),
      notes: ctx.procedencia,
      calculationMemory: {
        formula: u ? `(${base}) × fator` : base,
        variables: {
          medida: linha.rotuloDaMedida,
          nivel: ROTULO_DO_NIVEL_NO_ORCAMENTO[linha.nivel],
          local: linha.local,
          elementos: partes.length,
          valor: NUM.format(valor),
          snapshot: ctx.snapshotId,
          ...(u ? { fator: conversao.fator, equivalencia: `1 ${u.unidade} = ${conversao.fator} ${u.unidadeBase}` } : {}),
          ...(naUnidadeDaPlanta ? { unidadeDaComposicao: e.item.unit } : {}),
        },
        result: q.quantity,
        justification: ctx.procedencia,
      },
    });
  }
  return out;
}

/**
 * C4: a resposta que o orçamento já guarda para cada camada com unidade diferente — a linha marcada "na unidade da
 * Planta" ou convertida pela equivalência. "Atualizar para esta versão" segue a mesma resposta sem perguntar de novo.
 */
export function escolhasDoOrcamento(orcamento: readonly BudgetEntry[], ctx: Pick<ContextoDoEnvio, 'studyId' | 'envio'>): Map<string, EscolhaDeUnidade> {
  const diferentes = new Set(ctx.envio.filter((e) => e.unidadeDiferente).map((e) => e.mapeamento.id));
  const out = new Map<string, EscolhaDeUnidade>();
  if (diferentes.size === 0) return out;
  for (const e of orcamento) {
    const lido = lerLinhaDoDePara(String(e.id), ctx.studyId);
    if (!lido || !diferentes.has(lido.mapeamentoId) || out.has(lido.mapeamentoId)) continue;
    if (e.unidadeDiferenteDaComposicao) out.set(lido.mapeamentoId, 'PLANTA');
    else if (e.unidadeInformada) out.set(lido.mapeamentoId, 'EQUIVALENCIA');
  }
  return out;
}

/** C4: as camadas com unidade diferente que as linhas marcadas enviariam e ainda não têm resposta — a tela pergunta. */
export function unidadesAPerguntar(linhas: readonly Pick<LinhaDoEnvio, 'medida'>[], ctx: Pick<ContextoDoEnvio, 'envio' | 'escolhasDeUnidade'>): MapeamentoDoEnvio[] {
  const medidas = new Set(linhas.map((l) => l.medida));
  return ctx.envio.filter((e) => e.unidadeDiferente && medidas.has(e.mapeamento.medida) && !ctx.escolhasDeUnidade?.has(e.mapeamento.id));
}

const igual = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));

export type SituacaoDoEnvio = 'NO_ORCAMENTO' | 'VERSAO_ANTERIOR' | 'QUANTIDADE_MUDOU' | 'FORA';

/** A linha da tela no orçamento: está lá, igual ao que esta versão gera? */
export function situacaoDaLinha(
  linha: LinhaDoEnvio,
  indice: IndiceDoOrcamento,
  ctx: ContextoDoEnvio,
): { situacao: SituacaoDoEnvio; detalhe: string } {
  const geradas = lancamentosDaLinha(linha, ctx);
  const presentes = idsDaLinha(linha, ctx).flatMap((id) => (indice.porId.has(id) ? [indice.porId.get(id)!] : []));
  if (presentes.length === 0) {
    if (geradas.length === 0) return { situacao: 'FORA', detalhe: 'O filtro de ambientes do de-para não pega nada deste local: nenhuma linha sai.' };
    const outros = [...new Set((indice.porMedida.get(linha.medida) ?? []).map((x) => x.nivel))];
    return outros.length > 0
      ? {
          situacao: 'FORA',
          detalhe: `A medida está no orçamento por ${outros.map((n) => ROTULO_DO_NIVEL_NO_ORCAMENTO[n].toLowerCase()).join(' e ')}: adicionar esta linha troca o nível.`,
        }
      : { situacao: 'FORA', detalhe: 'Fora do orçamento.' };
  }
  const noOrcamento = new Map(presentes.map((e) => [String(e.id), e]));
  const diferem =
    geradas.filter((g) => {
      const o = noOrcamento.get(String(g.id));
      return !o || !igual(o.quantity, g.quantity);
    }).length + presentes.filter((p) => !geradas.some((g) => g.id === p.id)).length;
  const trocadas = presentes.filter((p) => p.trocadoNoOrcamento).length;
  const daTroca = trocadas > 0 ? ` ${trocadas} com item ou etapa trocados neste orçamento: "Atualizar para esta versão" mantém o trocado.` : '';
  if (diferem > 0)
    return {
      situacao: 'QUANTIDADE_MUDOU',
      detalhe: `${diferem} linha(s) do orçamento diferem do que esta versão gera (versão nova da planta, de-para mudado ou linha mexida à mão). "Atualizar para esta versão" regrava.${daTroca}`,
    };
  if (presentes.some((p) => p.calculationMemory?.variables?.snapshot !== ctx.snapshotId))
    return {
      situacao: 'VERSAO_ANTERIOR',
      detalhe: `A quantidade é a mesma, mas a linha veio de uma versão anterior da planta. "Atualizar para esta versão" só troca a procedência.${daTroca}`,
    };
  return { situacao: 'NO_ORCAMENTO', detalhe: `${presentes.length} linha(s) no orçamento, iguais às desta versão.${daTroca}` };
}

export type AcaoDoEnvio = 'ADICIONAR' | 'ATUALIZAR' | 'RETIRAR';

export interface TrocaDeNivel {
  medida: string;
  rotulo: string;
  de: NivelNoOrcamento[];
  para: NivelDoLevantamento;
  saem: number;
}

export interface PlanoDoEnvio {
  /** Linhas a gravar (novas ou regravadas pelo mesmo id). */
  por: BudgetEntry[];
  /** Ids que saem do orçamento. */
  tirar: string[];
  /** Medidas que mudam de nível (as linhas do nível antigo estão em `tirar`). */
  trocas: TrocaDeNivel[];
  /** Linhas marcadas em que a ação não faz nada (Atualizar/Retirar numa que não está no orçamento). */
  ignoradas: number;
}

/**
 * O que a ação faz no orçamento, sem fazer:
 * - ADICIONAR: grava as linhas marcadas; a medida que estava noutro nível troca de nível (as do outro saem);
 * - ATUALIZAR: regrava, com esta versão, só as marcadas que já estão no orçamento;
 * - RETIRAR: tira as marcadas.
 * Em ADICIONAR e ATUALIZAR, o mapeamento que não gera mais linha ali (desligado, filtro) tira a dele.
 */
export function planoDoEnvio(acao: AcaoDoEnvio, linhas: readonly LinhaDoEnvio[], orcamento: readonly BudgetEntry[], ctx: ContextoDoEnvio): PlanoDoEnvio {
  const indice = indiceDoOrcamento(orcamento, ctx);
  const por = new Map<string, BudgetEntry>();
  const tirar = new Set<string>();
  const trocas = new Map<string, TrocaDeNivel>();
  let ignoradas = 0;

  for (const linha of linhas) {
    const ids = idsDaLinha(linha, ctx);
    const presentes = ids.filter((id) => indice.porId.has(id));
    if (acao === 'RETIRAR') {
      if (presentes.length === 0) ignoradas++;
      presentes.forEach((id) => tirar.add(id));
      continue;
    }
    if (acao === 'ATUALIZAR' && presentes.length === 0) {
      ignoradas++;
      continue;
    }
    const geradas = lancamentosDaLinha(linha, ctx);
    geradas.forEach((g) => por.set(String(g.id), g));
    presentes.filter((id) => !geradas.some((g) => g.id === id)).forEach((id) => tirar.add(id));

    if (acao === 'ADICIONAR' && !trocas.has(linha.medida)) {
      const deOutroNivel = (indice.porMedida.get(linha.medida) ?? []).filter((x) => x.nivel !== linha.nivel);
      if (deOutroNivel.length > 0) {
        deOutroNivel.forEach((x) => tirar.add(String(x.entry.id)));
        trocas.set(linha.medida, {
          medida: linha.medida,
          rotulo: linha.rotuloDaMedida,
          de: [...new Set(deOutroNivel.map((x) => x.nivel))],
          para: linha.nivel,
          saem: deOutroNivel.length,
        });
      }
    }
  }
  for (const id of por.keys()) tirar.delete(id);
  return { por: [...por.values()], tirar: [...tirar], trocas: [...trocas.values()], ignoradas };
}

/**
 * Aplica o plano ao orçamento: tira os ids de `tirar`, regrava NO LUGAR a linha que volta com o mesmo id (o que a
 * pessoa pôs nela à mão — BDI, centro de custo, responsável, anexos — fica; quantidade, item, etapa e memória vêm da
 * versão) e acrescenta as novas no fim. A linha com item ou etapa TROCADOS no orçamento (F3c, `trocadoNoOrcamento`)
 * mantém o trocado e recebe só o resto (quantidade, memória, procedência); o item trocado só cai quando a versão passa a
 * cotar a linha noutra unidade — a quantidade não serviria a ele (`trocasDesfeitas`). Só toca linhas DESTA planta que a tela envia — o de-para (por nível) e os itens
 * do desenho (família direta, F3b): o resto do orçamento (à mão, outra planta, as medidas à mão) não é tocado, e pedir
 * para tocá-lo é erro.
 */
export function aplicarPorId(
  orcamento: readonly BudgetEntry[],
  plano: Pick<PlanoDoEnvio, 'por' | 'tirar'>,
  studyId: string,
): { budget: BudgetEntry[]; adicionadas: number; atualizadas: number; removidas: number; trocasDesfeitas: number } {
  const fora = [...plano.por.map((e) => String(e.id)), ...plano.tirar].find((id) => {
    const f = familiaDaLinha(id, studyId);
    return f !== 'DE_PARA' && f !== 'DIRETO';
  });
  if (fora) throw new Error(`Linha "${fora}" não é do de-para nem dos itens do desenho da planta ${studyId}: o envio da tela não a toca.`);
  const novas = new Map(plano.por.map((e) => [String(e.id), e]));
  const tirar = new Set(plano.tirar);
  let atualizadas = 0;
  let removidas = 0;
  let trocasDesfeitas = 0;
  const budget: BudgetEntry[] = [];
  for (const e of orcamento) {
    const id = String(e.id);
    const nova = novas.get(id);
    if (nova) {
      const { location: _l, unidadeInformada: _u, unidadeDiferenteDaComposicao: _ud, trocadoNoOrcamento: t, ...daPessoa } = e;
      const item = !!t?.item && mesmaUnidade(e.sinapiItem?.unit, nova.sinapiItem?.unit);
      if (t?.item && !item) trocasDesfeitas++;
      const trocado = { ...(item ? { item: true } : {}), ...(t?.etapa ? { etapa: true } : {}) };
      // C4: a linha "na unidade da Planta" entra sem preço; o preço que alguém conferiu e digitou nela fica ao atualizar.
      const precoConferido =
        !!nova.unidadeDiferenteDaComposicao && !!e.unidadeDiferenteDaComposicao && !!e.sinapiItem?.isOverride && mesmaUnidade(e.sinapiItem.unit, nova.sinapiItem?.unit);
      budget.push({
        ...daPessoa,
        ...nova,
        ...(precoConferido ? { sinapiItem: { ...nova.sinapiItem, price: e.sinapiItem.price, isOverride: true } } : {}),
        ...(item ? { sinapiItem: e.sinapiItem } : {}),
        ...(t?.etapa ? { group: e.group, phase: e.phase, ...(e.subPhase ? { subPhase: e.subPhase } : {}) } : {}),
        ...(Object.keys(trocado).length > 0 ? { trocadoNoOrcamento: trocado } : {}),
      });
      novas.delete(id);
      atualizadas++;
    } else if (tirar.has(id)) removidas++;
    else budget.push(e);
  }
  budget.push(...novas.values());
  return { budget, adicionadas: novas.size, atualizadas, removidas, trocasDesfeitas };
}
