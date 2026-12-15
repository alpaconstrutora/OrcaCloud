/**
 * TROCAR ITEM / TROCAR ETAPA NA LINHA DO ORÇAMENTO (15/12/2026, F3c dos 5 níveis).
 *
 * Plano: docs/planos/2026-12-14-levantamento-da-planta-5-niveis.md. Na tela "Levantamento da Planta" a pessoa marca
 * linhas que já estão no orçamento e troca o item ou a etapa delas. Decisão do usuário (15/12): a troca muda SÓ a linha
 * deste orçamento — o de-para da organização fica como está — e "Atualizar para esta versão" MANTÉM o trocado (traz só a
 * quantidade nova). A linha guarda a marca `trocadoNoOrcamento`; quem a respeita na regravação é `aplicarPorId`.
 *
 * O item novo tem de ser cotado na MESMA unidade da linha: a quantidade é a da planta, na unidade do item dela, e não se
 * converte aqui (a conversão de unidade é do de-para). "Voltar ao da planta" devolve item e etapa desta versão e tira a
 * marca. Puro.
 */
import type { BudgetEntry, SinapiItem } from '../types';
import { familiaDaLinha } from './blueprintBudget';

export type TrocaNaLinha =
  | { tipo: 'ITEM'; /** O código que sai (a linha marcada pode ter mais de um item: um por mapeamento da medida). */ de: string; para: SinapiItem }
  | { tipo: 'ETAPA'; group: string; phase: string }
  | { tipo: 'VOLTAR' };

export interface ResultadoDaTroca {
  budget: BudgetEntry[];
  trocadas: number;
  /** Linhas em que a troca não cabe, com o porquê (unidade diferente, linha que a versão não gera mais). */
  recusadas: { id: string; motivo: string }[];
}

/** Unidade comparável: "M2" = "m²" = " m2 ". */
export function mesmaUnidade(a: string | undefined | null, b: string | undefined | null): boolean {
  const n = (u: string | undefined | null) => (u ?? '').trim().toLowerCase().replace('²', '2').replace('³', '3');
  return n(a) === n(b);
}

const daTela = (id: string, studyId: string) => {
  const f = familiaDaLinha(id, studyId);
  return f === 'DE_PARA' || f === 'DIRETO';
};

/** Os itens distintos das linhas do orçamento com esses ids — o "qual item trocar?" quando há mais de um. */
export function itensDasLinhas(orcamento: readonly BudgetEntry[], ids: ReadonlySet<string>): { item: SinapiItem; linhas: number }[] {
  const porCodigo = new Map<string, { item: SinapiItem; linhas: number }>();
  for (const e of orcamento) {
    if (!ids.has(String(e.id)) || !e.sinapiItem) continue;
    const atual = porCodigo.get(e.sinapiItem.code);
    if (atual) atual.linhas++;
    else porCodigo.set(e.sinapiItem.code, { item: e.sinapiItem, linhas: 1 });
  }
  return [...porCodigo.values()];
}

/** A marca sem as partes falsas; sem nenhuma, some (`undefined`). */
function marca(m: { item?: boolean; etapa?: boolean }): BudgetEntry['trocadoNoOrcamento'] {
  const r = { ...(m.item ? { item: true } : {}), ...(m.etapa ? { etapa: true } : {}) };
  return Object.keys(r).length > 0 ? r : undefined;
}

function comMarca(e: BudgetEntry, m: BudgetEntry['trocadoNoOrcamento']): BudgetEntry {
  const { trocadoNoOrcamento: _antiga, ...resto } = e;
  return m ? { ...resto, trocadoNoOrcamento: m } : resto;
}

/**
 * Troca o item ou a etapa das linhas do orçamento com esses ids (só as desta planta que a tela envia), ou as devolve ao
 * que esta versão gera (`VOLTAR`). `versao` = a linha como ESTA versão a gera, pelo id: trocar para o mesmo item ou a
 * mesma etapa da planta tira a marca daquela parte, e o `VOLTAR` copia dela.
 */
export function trocarNoOrcamento(
  orcamento: readonly BudgetEntry[],
  ids: ReadonlySet<string>,
  troca: TrocaNaLinha,
  versao: ReadonlyMap<string, BudgetEntry>,
  studyId: string,
): ResultadoDaTroca {
  let trocadas = 0;
  const recusadas: ResultadoDaTroca['recusadas'] = [];
  const budget = orcamento.map((e) => {
    const id = String(e.id);
    if (!ids.has(id) || !daTela(id, studyId)) return e;
    const daPlanta = versao.get(id);
    const m = e.trocadoNoOrcamento ?? {};
    if (troca.tipo === 'ITEM') {
      if (e.sinapiItem?.code !== troca.de) return e;
      if (!mesmaUnidade(e.sinapiItem.unit, troca.para.unit)) {
        recusadas.push({ id, motivo: `o item ${troca.para.code} é cotado em ${troca.para.unit} e a linha em ${e.sinapiItem.unit}` });
        return e;
      }
      trocadas++;
      const igualAPlanta = daPlanta?.sinapiItem?.code === troca.para.code;
      return comMarca({ ...e, sinapiItem: troca.para }, marca({ ...m, item: !igualAPlanta }));
    }
    if (troca.tipo === 'ETAPA') {
      trocadas++;
      const igualAPlanta = daPlanta?.group === troca.group && daPlanta?.phase === troca.phase;
      const { subPhase: _sub, ...semSub } = e;
      return comMarca({ ...semSub, group: troca.group, phase: troca.phase }, marca({ ...m, etapa: !igualAPlanta }));
    }
    if (!e.trocadoNoOrcamento) return e;
    if (!daPlanta) {
      recusadas.push({ id, motivo: 'esta versão da planta não gera mais a linha' });
      return e;
    }
    trocadas++;
    const { subPhase: _sub, ...semSub } = e;
    return comMarca(
      { ...semSub, sinapiItem: daPlanta.sinapiItem, group: daPlanta.group, phase: daPlanta.phase, ...(daPlanta.subPhase ? { subPhase: daPlanta.subPhase } : {}) },
      undefined,
    );
  });
  return { budget, trocadas, recusadas };
}

/** "item trocado", "etapa trocada", "item e etapa trocados" — ou `null` sem troca. */
export function rotuloDaTroca(m: BudgetEntry['trocadoNoOrcamento']): string | null {
  if (m?.item && m?.etapa) return 'item e etapa trocados';
  if (m?.item) return 'item trocado';
  if (m?.etapa) return 'etapa trocada';
  return null;
}
