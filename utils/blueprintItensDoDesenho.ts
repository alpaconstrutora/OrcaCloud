/**
 * OS "ITENS DO DESENHO" NA TELA DO LEVANTAMENTO (15/12/2026, F3b dos 5 níveis).
 *
 * Plano: docs/planos/2026-12-14-levantamento-da-planta-5-niveis.md. A família DIRETA da planta é o que o próprio desenho
 * já diz o item: camadas de parede, acabamentos, esquadrias e as partes delas, guarda-corpos e as peças, estrutura,
 * instalações, partes da escada e componentes. Não passa pelo de-para nem pelo levantamento por nível — cada linha já
 * sai da prévia da versão com o id estável dela (`bp:{estudo}:camada:{item}:{função}`, `…:esquadria:{tipo}` …).
 *
 * Antes ela ia ao orçamento inteira pelo drawer ("Aplicar no orçamento" substituía todas). Agora é uma aba da tela do
 * levantamento, linha a linha, com as MESMAS ações e a MESMA gravação por id do de-para (`aplicarPorId`): marcar,
 * adicionar, atualizar para esta versão, retirar. Puro.
 */
import type { BudgetEntry } from '../types';
import { familiaDaLinha, prefixoDoEstudo } from './blueprintBudget';
import type { AcaoDoEnvio, PlanoDoEnvio, SituacaoDoEnvio } from './blueprintEnvioPorNivel';
import { mesmaUnidade, rotuloDaTroca } from './blueprintTrocaNoOrcamento';

export const ROTULO_DA_FAMILIA: Record<string, string> = {
  camada: 'Camadas de parede',
  acabamento: 'Acabamentos',
  esquadria: 'Esquadrias',
  'esquadria-parte': 'Partes da esquadria',
  'guarda-corpo': 'Guarda-corpos',
  'guarda-corpo-peca': 'Peças do guarda-corpo',
  estrutura: 'Estrutura',
  instalacao: 'Instalações',
  'escada-parte': 'Partes da escada',
  componente: 'Componentes',
};

/** A família da linha direta pelo id (`bp:{estudo}:{família}:…`). */
export function familiaDoDesenho(id: string, studyId: string): string {
  return id.slice(prefixoDoEstudo(studyId).length).split(':')[0];
}

export interface LinhaDoDesenho {
  id: string;
  /** A linha como ESTA versão a gera (item, quantidade, etapa, memória). */
  entrada: BudgetEntry;
  familia: string;
  rotuloDaFamilia: string;
  situacao: SituacaoDoEnvio;
  detalhe: string;
  /** A linha como está no orçamento (item e etapa podem ter sido trocados ali, F3c); `null` = fora dele. */
  noOrcamento: BudgetEntry | null;
  /** "item trocado", "etapa trocada"… neste orçamento; `null` = como a planta gera. */
  troca: string | null;
}

const igual = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));

const ehDoDesenho = (id: string, studyId: string) => familiaDaLinha(id, studyId) === 'DIRETO';

/** As linhas diretas que esta versão gera, cada uma com a situação no orçamento aberto. */
export function linhasDoDesenho(
  geradas: readonly BudgetEntry[],
  orcamento: readonly BudgetEntry[],
  studyId: string,
  snapshotId: string,
): LinhaDoDesenho[] {
  const noOrcamento = new Map(orcamento.filter((e) => ehDoDesenho(String(e.id), studyId)).map((e) => [String(e.id), e]));
  return geradas
    .filter((g) => ehDoDesenho(String(g.id), studyId))
    .map((g) => {
      const id = String(g.id);
      const familia = familiaDoDesenho(id, studyId);
      const o = noOrcamento.get(id);
      // Item trocado no orçamento (F3c) não é diferença — a não ser que a versão cote a linha noutra unidade.
      const itemConfere = o?.trocadoNoOrcamento?.item ? mesmaUnidade(o.sinapiItem?.unit, g.sinapiItem?.unit) : o?.sinapiItem?.code === g.sinapiItem?.code;
      const troca = rotuloDaTroca(o?.trocadoNoOrcamento);
      const daTroca = troca ? ` ${troca[0].toUpperCase()}${troca.slice(1)} neste orçamento: "Atualizar para esta versão" mantém.` : '';
      const { situacao, detalhe } = !o
        ? { situacao: 'FORA' as const, detalhe: 'Fora do orçamento.' }
        : !igual(o.quantity, g.quantity) || !itemConfere
          ? {
              situacao: 'QUANTIDADE_MUDOU' as const,
              detalhe: `No orçamento: ${o.quantity.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} ${o.sinapiItem?.unit ?? ''}${!itemConfere ? ` do item ${o.sinapiItem?.code ?? '—'}` : ''}. "Atualizar para esta versão" regrava${o.trocadoNoOrcamento?.item && !itemConfere ? ' com o item da planta (a unidade mudou)' : ''}.${o.trocadoNoOrcamento?.item && !itemConfere ? '' : daTroca}`,
            }
          : o.calculationMemory?.variables?.snapshot !== snapshotId
            ? { situacao: 'VERSAO_ANTERIOR' as const, detalhe: `A quantidade é a mesma, mas a linha veio de uma versão anterior da planta. "Atualizar para esta versão" só troca a procedência.${daTroca}` }
            : { situacao: 'NO_ORCAMENTO' as const, detalhe: `No orçamento, igual a esta versão.${daTroca}` };
      return { id, entrada: g, familia, rotuloDaFamilia: ROTULO_DA_FAMILIA[familia] ?? familia, situacao, detalhe, noOrcamento: o ?? null, troca };
    });
}

/** As linhas diretas desta planta no orçamento que esta versão não gera mais (o material saiu do desenho, por exemplo). */
export function orfasDoDesenho(geradas: readonly BudgetEntry[], orcamento: readonly BudgetEntry[], studyId: string): BudgetEntry[] {
  const ids = new Set(geradas.map((g) => String(g.id)));
  return orcamento.filter((e) => ehDoDesenho(String(e.id), studyId) && !ids.has(String(e.id)));
}

/** O que a ação faz no orçamento com as linhas marcadas — sem fazer. Sem troca de nível: a linha direta não tem nível. */
export function planoDoDesenho(acao: AcaoDoEnvio, linhas: readonly LinhaDoDesenho[]): PlanoDoEnvio {
  const por: BudgetEntry[] = [];
  const tirar: string[] = [];
  let ignoradas = 0;
  for (const l of linhas) {
    const presente = l.situacao !== 'FORA';
    if (acao === 'RETIRAR') {
      if (presente) tirar.push(l.id);
      else ignoradas++;
    } else if (acao === 'ATUALIZAR' && !presente) ignoradas++;
    else por.push(l.entrada);
  }
  return { por, tirar, trocas: [], ignoradas };
}

/** Item e etapa como a tela mostra: os do orçamento quando foram trocados lá (F3c), senão os desta versão. */
export const comoNaTela = (l: LinhaDoDesenho): BudgetEntry => (l.troca && l.noOrcamento ? l.noOrcamento : l.entrada);

/** O Excel da aba: o que está na tela, uma linha por item. */
export function planilhaDoDesenho(linhas: readonly LinhaDoDesenho[], rotuloDaSituacao: Record<SituacaoDoEnvio, string>): (string | number)[][] {
  return [
    ['Família', 'Código', 'Item', 'Quantidade', 'Unidade', 'Grupo', 'Etapa', 'Situação no orçamento', 'Trocado no orçamento', 'Detalhe'],
    ...linhas.map((l) => {
      const e = comoNaTela(l);
      return [
        l.rotuloDaFamilia,
        e.sinapiItem?.code ?? '',
        e.sinapiItem?.description ?? '',
        Math.round(l.entrada.quantity * 1e4) / 1e4,
        e.sinapiItem?.unit ?? '',
        e.group ?? '',
        e.phase ?? '',
        rotuloDaSituacao[l.situacao],
        l.troca ?? '',
        l.detalhe,
      ];
    }),
  ];
}
