/**
 * A TELA "LEVANTAMENTO DA PLANTA" NO ORÇAMENTO (14/12/2026, F2).
 *
 * Plano: docs/planos/2026-12-14-levantamento-da-planta-5-niveis.md. Pedido do usuário: *"uma tela com os itens
 * importado e salvos para que o usuário possa consultar a qualquer momento … essa tela teria uma tabela com tudo
 * importado com até os 5 niveis"*.
 *
 * Puro: recebe o levantamento congelado na versão (F1), a prévia do envio dessa MESMA versão e o orçamento aberto, e
 * devolve as linhas da tabela, a situação de cada medida no orçamento e as pendências. Nenhuma conta nova de
 * quantidade: a linha é a soma das linhas do levantamento pela chave do nível, a mesma regra de `somarPorNivel`.
 *
 * ─── SITUAÇÃO NO ORÇAMENTO ──────────────────────────────────────────────────
 *
 * Por MEDIDA (o orçamento ainda guarda a medida inteira — o id por nível chega na F3):
 *   - Sem item / Unidade incompatível: o que a `cobertura` da prévia já diz do de-para e do catálogo;
 *   - Fora: o de-para gera linha, e o orçamento não tem nenhuma dela;
 *   - Quantidade mudou: tem, mas difere do que esta versão gera (versão nova, ou linha mexida);
 *   - No orçamento: as linhas que esta versão gera estão lá, com a mesma quantidade.
 * Por LINHA, quando o nível escolhido é mais fino que o alcance da medida: Nível indisponível (com o motivo), e a
 * linha mostra a medida no nível mais fino a que ela chega.
 */
import type { BudgetEntry } from '../types';
import type { Dimensao, MapeamentoOrcamento } from './blueprintBudget';
import { ROTULO_DO_ESTADO, type Cobertura } from './blueprintCoberturaOrcamento';
import type { Levantamento, LinhaDoLevantamento, NivelDoLevantamento } from './blueprintLevantamento';
import { NIVEIS_DO_LEVANTAMENTO } from './blueprintLevantamento';

export type SituacaoNoOrcamento = 'SEM_ITEM' | 'UNIDADE_INCOMPATIVEL' | 'QUANTIDADE_MUDOU' | 'FORA' | 'NIVEL_INDISPONIVEL' | 'NO_ORCAMENTO';

/** Na ordem do que pede ação primeiro (a ordem dos grupos e da coluna). */
export const SITUACOES: readonly SituacaoNoOrcamento[] = ['SEM_ITEM', 'UNIDADE_INCOMPATIVEL', 'QUANTIDADE_MUDOU', 'FORA', 'NIVEL_INDISPONIVEL', 'NO_ORCAMENTO'];

export const ROTULO_DA_SITUACAO: Record<SituacaoNoOrcamento, string> = {
  SEM_ITEM: 'Sem item',
  UNIDADE_INCOMPATIVEL: 'Unidade incompatível',
  QUANTIDADE_MUDOU: 'Quantidade mudou',
  FORA: 'Fora',
  NIVEL_INDISPONIVEL: 'Nível indisponível',
  NO_ORCAMENTO: 'No orçamento',
};

export const ROTULO_DO_NIVEL: Record<NivelDoLevantamento, string> = {
  GLOBAL: 'Global',
  TORRE: 'Torre',
  PAVIMENTO: 'Pavimento',
  UNIDADE: 'Unidade',
  AMBIENTE: 'Ambiente',
};

/** O que fica fora do nível (a chave `null` de `somarPorNivel`). */
const ROTULO_SEM_CHAVE: Record<NivelDoLevantamento, string> = {
  GLOBAL: 'Toda a obra',
  TORRE: 'Sem torre',
  PAVIMENTO: 'Sem pavimento',
  UNIDADE: 'Áreas comuns',
  AMBIENTE: 'Fora de ambiente',
};

const SUFIXO: Record<Dimensao, string> = { M2: 'm²', M: 'm', M3: 'm³', UN: 'un', KG: 'kg' };
const NUM = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const INT = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 0 });

export const sufixoDaDimensao = (d: Dimensao) => SUFIXO[d];

/** "1.234,50 m²", "12 un" (unidade e kg sem casas quando inteiro). */
export function formatarQuantidade(n: number, d: Dimensao): string {
  const inteiro = (d === 'UN' || d === 'KG') && Math.abs(n - Math.round(n)) < 1e-9;
  return `${inteiro ? INT.format(n) : NUM.format(n)} ${SUFIXO[d]}`;
}

export interface SituacaoDaMedida {
  situacao: Exclude<SituacaoNoOrcamento, 'NIVEL_INDISPONIVEL'>;
  /** A frase que explica (vai no `title` da célula e nas pendências). */
  detalhe: string;
  /** Os itens do de-para (código e descrição, quando o catálogo achou). */
  itens: { codigo: string; descricao: string | null }[];
}

const igual = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));

/**
 * A situação de cada medida do levantamento no orçamento aberto. `entradas` e `cobertura` são da prévia da MESMA
 * versão do levantamento; `mapeamentos`, os que ela usou.
 */
export function situacoesDasMedidas({
  studyId,
  levantamento,
  cobertura,
  mapeamentos,
  entradas,
  orcamento,
}: {
  studyId: string;
  levantamento: Pick<Levantamento, 'medidas'>;
  cobertura: Pick<Cobertura, 'linhas'>;
  mapeamentos: readonly Pick<MapeamentoOrcamento, 'id' | 'medida' | 'active' | 'item_code'>[];
  entradas: readonly BudgetEntry[];
  orcamento: readonly BudgetEntry[];
}): Map<string, SituacaoDaMedida> {
  const out = new Map<string, SituacaoDaMedida>();
  const cob = new Map(cobertura.linhas.map((l) => [l.medidaId, l]));
  for (const m of levantamento.medidas) {
    const c = cob.get(m.medida);
    const estado = c?.estado ?? 'SEM_MAPEAMENTO';
    const codigo = c?.itemCode ?? '';
    if (estado === 'UNIDADE_INCOMPATIVEL') {
      out.set(m.medida, {
        situacao: 'UNIDADE_INCOMPATIVEL',
        detalhe: `A medida sai em ${SUFIXO[m.dimensao]}, e o item ${codigo} do de-para é cotado em outra unidade: nenhuma linha sai.`,
        itens: codigo ? [{ codigo, descricao: null }] : [],
      });
      continue;
    }
    if (estado !== 'COM_PRECO') {
      out.set(m.medida, {
        situacao: 'SEM_ITEM',
        detalhe:
          estado === 'SEM_MAPEAMENTO'
            ? 'Nenhum item do de-para para esta medida.'
            : estado === 'ITEM_AUSENTE'
              ? `O item ${codigo} do de-para não está no catálogo.`
              : `O de-para desta medida está desligado (${ROTULO_DO_ESTADO.DESLIGADO}).`,
        itens: codigo ? [{ codigo, descricao: null }] : [],
      });
      continue;
    }

    const prefixos = mapeamentos.filter((x) => x.medida === m.medida && x.active).map((x) => `bp:${studyId}:${x.id}:`);
    const daMedida = (e: BudgetEntry) => prefixos.some((p) => e.id.startsWith(p));
    const esperadas = entradas.filter(daMedida);
    const presentes = orcamento.filter(daMedida);
    const itens = new Map<string, string | null>();
    for (const e of esperadas) if (e.sinapiItem?.code) itens.set(e.sinapiItem.code, e.sinapiItem.description ?? null);
    if (itens.size === 0 && codigo) itens.set(codigo, null);
    const listaDeItens = [...itens].map(([codigo, descricao]) => ({ codigo, descricao }));

    if (presentes.length === 0) {
      out.set(m.medida, {
        situacao: 'FORA',
        detalhe:
          esperadas.length === 0
            ? 'O de-para desta medida não gera linha nesta versão (o filtro de ambientes não pega nenhum).'
            : `Nenhuma das ${esperadas.length} linha(s) desta medida está no orçamento.`,
        itens: listaDeItens,
      });
      continue;
    }
    const noOrcamento = new Map(presentes.map((e) => [e.id, e]));
    const iguais = esperadas.filter((e) => {
      const o = noOrcamento.get(e.id);
      return !!o && igual(o.quantity, e.quantity);
    }).length;
    const diferem = esperadas.length - iguais + presentes.filter((e) => !esperadas.some((x) => x.id === e.id)).length;
    out.set(
      m.medida,
      diferem === 0
        ? { situacao: 'NO_ORCAMENTO', detalhe: `${presentes.length} linha(s) no orçamento, iguais às desta versão.`, itens: listaDeItens }
        : {
            situacao: 'QUANTIDADE_MUDOU',
            detalhe: `${diferem} linha(s) do orçamento diferem do que esta versão gera (versão nova da planta, ou linha mexida à mão).`,
            itens: listaDeItens,
          },
    );
  }
  return out;
}

/** Um elemento que compõe a linha da tela, com a fração dele que cai na linha (torre dividida). */
export interface ParteDaLinha {
  linha: LinhaDoLevantamento;
  fracao: number;
}

export interface LinhaDaTela {
  /** `medida|chave` (chave vazia = fora do nível). */
  id: string;
  medida: string;
  rotuloDaMedida: string;
  dimensao: Dimensao;
  /** O nível em que a linha está: o escolhido, ou o mais fino a que a medida chega. */
  nivel: NivelDoLevantamento;
  chave: string | null;
  local: string;
  /** Posição natural do local no nível (pavimento pela elevação, torre na ordem do Empreendimento…). */
  ordemDoLocal: number;
  torre: string;
  pavimento: string;
  unidade: string;
  quantidade: number;
  partes: ParteDaLinha[];
  situacao: SituacaoNoOrcamento;
  detalhe: string;
  itens: { codigo: string; descricao: string | null }[];
}

const indiceDoNivel = (n: NivelDoLevantamento) => NIVEIS_DO_LEVANTAMENTO.indexOf(n);

/** O nível que a medida mostra quando o escolhido é `nivel`, e o motivo quando não é o escolhido. */
export function nivelDaMedida(
  lev: Pick<Levantamento, 'motivoSemTorre'>,
  medida: { nivel: NivelDoLevantamento; motivo: string | null },
  nivel: NivelDoLevantamento,
): { nivel: NivelDoLevantamento; motivo: string | null } {
  if (nivel === 'TORRE' && lev.motivoSemTorre) return { nivel: 'GLOBAL', motivo: lev.motivoSemTorre };
  if (indiceDoNivel(nivel) <= indiceDoNivel(medida.nivel)) return { nivel, motivo: null };
  return {
    nivel: medida.nivel,
    motivo: `Chega até ${ROTULO_DO_NIVEL[medida.nivel].toLowerCase()}. ${medida.motivo ?? ''}`.trim(),
  };
}

/** Texto de um conjunto: o único valor, "A e B", ou "3 pavimentos". */
function resumoDe(valores: Set<string>, plural: string): string {
  const v = [...valores];
  if (v.length === 0) return '';
  if (v.length === 1) return v[0];
  if (v.length === 2) return `${v[0]} e ${v[1]}`;
  return `${v.length} ${plural}`;
}

const natural = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' });

/**
 * As linhas da tabela no nível escolhido: uma por medida × chave do nível, na ordem das medidas e, dentro delas, na
 * ordem natural do local. Linha com quantidade zero (nada da medida naquele local) não entra.
 */
export function linhasDaTela(
  lev: Levantamento,
  nivel: NivelDoLevantamento,
  situacoes: ReadonlyMap<string, SituacaoDaMedida>,
): LinhaDaTela[] {
  const nomeDaTorre = new Map(lev.torres.map((t) => [t.id, t.nome]));
  const pavimentos = [...lev.pavimentos].sort((a, b) => a.elevacaoMm - b.elevacaoMm);
  const ordemDoPavimento = new Map(pavimentos.map((p, i) => [p.uid, i]));
  const nomeDoPavimento = new Map(pavimentos.map((p) => [p.uid, p.nome]));
  const unidades = [...lev.unidades].sort((a, b) => natural.compare(a.numero, b.numero));
  const ordemDaUnidade = new Map(unidades.map((u, i) => [u.chave, i]));
  const nomeDaUnidade = new Map(unidades.map((u) => [u.chave, `Un. ${u.numero}`]));
  // O ambiente se chama pelo rótulo da própria linha (a do ambiente, cujo ref é ele mesmo).
  const ambientes = new Map<string, { nome: string; pavimento: string | null }>();
  for (const l of lev.linhas) if (l.ambiente && l.ambiente === l.ref && !ambientes.has(l.ref)) ambientes.set(l.ref, { nome: l.rotulo, pavimento: l.pavimento });
  const ordemDoAmbiente = new Map(
    [...ambientes]
      .sort(([, a], [, b]) => (ordemDoPavimento.get(a.pavimento ?? '') ?? 1e9) - (ordemDoPavimento.get(b.pavimento ?? '') ?? 1e9) || natural.compare(a.nome, b.nome))
      .map(([ref], i) => [ref, i]),
  );

  const rotuloDaChave = (n: NivelDoLevantamento, chave: string | null): string => {
    if (chave === null) return ROTULO_SEM_CHAVE[n];
    if (n === 'TORRE') return nomeDaTorre.get(chave) ?? chave;
    if (n === 'PAVIMENTO') return nomeDoPavimento.get(chave) ?? chave;
    if (n === 'UNIDADE') return nomeDaUnidade.get(chave) ?? chave;
    if (n === 'AMBIENTE') return ambientes.get(chave)?.nome ?? chave;
    return ROTULO_SEM_CHAVE.GLOBAL;
  };
  const ordemDaChave = (n: NivelDoLevantamento, chave: string | null): number => {
    if (chave === null) return 1e9;
    if (n === 'TORRE') return lev.torres.findIndex((t) => t.id === chave);
    if (n === 'PAVIMENTO') return ordemDoPavimento.get(chave) ?? 1e8;
    if (n === 'UNIDADE') return ordemDaUnidade.get(chave) ?? 1e8;
    if (n === 'AMBIENTE') return ordemDoAmbiente.get(chave) ?? 1e8;
    return 0;
  };
  /** As chaves da linha do levantamento no nível, com a fração de cada (a mesma regra de `somarPorNivel`). */
  const chavesDe = (l: LinhaDoLevantamento, n: NivelDoLevantamento): { chave: string | null; fracao: number }[] => {
    if (n === 'GLOBAL') return [{ chave: null, fracao: 1 }];
    if (n === 'TORRE') return l.torres.length === 0 ? [{ chave: null, fracao: 1 }] : l.torres.map((p) => ({ chave: p.torreId, fracao: p.fracao }));
    if (n === 'PAVIMENTO') return [{ chave: l.pavimento, fracao: 1 }];
    if (n === 'UNIDADE') return [{ chave: l.unidade, fracao: 1 }];
    return [{ chave: l.ambiente, fracao: 1 }];
  };

  const linhasDaMedida = new Map<string, LinhaDoLevantamento[]>();
  for (const l of lev.linhas) {
    const lista = linhasDaMedida.get(l.medida) ?? [];
    lista.push(l);
    linhasDaMedida.set(l.medida, lista);
  }

  const out: LinhaDaTela[] = [];
  for (const m of lev.medidas) {
    const daMedida = linhasDaMedida.get(m.medida);
    if (!daMedida || daMedida.length === 0) continue;
    const alcance = nivelDaMedida(lev, m, nivel);
    const sit = situacoes.get(m.medida);
    const grupos = new Map<string | null, ParteDaLinha[]>();
    for (const l of daMedida) {
      for (const { chave, fracao } of chavesDe(l, alcance.nivel)) {
        const lista = grupos.get(chave) ?? [];
        lista.push({ linha: l, fracao });
        grupos.set(chave, lista);
      }
    }
    const daMedidaNaTela: LinhaDaTela[] = [];
    for (const [chave, partes] of grupos) {
      const quantidade = partes.reduce((s, p) => s + p.linha.valor * p.fracao, 0);
      if (Math.abs(quantidade) < 1e-9) continue;
      const torres = new Set<string>();
      const pavs = new Set<string>();
      const uns = new Set<string>();
      for (const { linha } of partes) {
        for (const t of linha.torres) torres.add(nomeDaTorre.get(t.torreId) ?? t.torreId);
        if (linha.pavimento) pavs.add(nomeDoPavimento.get(linha.pavimento) ?? linha.pavimento);
        if (linha.unidade) uns.add(nomeDaUnidade.get(linha.unidade) ?? linha.unidade);
      }
      daMedidaNaTela.push({
        id: `${m.medida}|${chave ?? ''}`,
        medida: m.medida,
        rotuloDaMedida: m.rotulo,
        dimensao: m.dimensao,
        nivel: alcance.nivel,
        chave,
        local: rotuloDaChave(alcance.nivel, chave),
        ordemDoLocal: ordemDaChave(alcance.nivel, chave),
        torre: alcance.nivel === 'TORRE' ? rotuloDaChave('TORRE', chave) : resumoDe(torres, 'torres'),
        pavimento: alcance.nivel === 'PAVIMENTO' ? rotuloDaChave('PAVIMENTO', chave) : resumoDe(pavs, 'pavimentos'),
        unidade: alcance.nivel === 'UNIDADE' ? rotuloDaChave('UNIDADE', chave) : resumoDe(uns, 'unidades'),
        quantidade,
        partes,
        situacao: alcance.motivo ? 'NIVEL_INDISPONIVEL' : (sit?.situacao ?? 'SEM_ITEM'),
        detalhe: alcance.motivo ?? sit?.detalhe ?? 'Nenhum item do de-para para esta medida.',
        itens: sit?.itens ?? [],
      });
    }
    daMedidaNaTela.sort((a, b) => a.ordemDoLocal - b.ordemDoLocal || natural.compare(a.local, b.local));
    out.push(...daMedidaNaTela);
  }
  return out;
}

export interface PendenciaDoLevantamento {
  id: string;
  texto: string;
  /** A pendência se resolve no de-para (o botão da faixa abre o drawer). */
  noDePara?: true;
}

const amostra = (nomes: string[], n = 3) => (nomes.length <= n ? nomes.join(', ') : `${nomes.slice(0, n).join(', ')} e mais ${nomes.length - n}`);

/** O que impede o levantamento de chegar inteiro ao orçamento, do mais estrutural ao de-para. Vazio = nada. */
export function pendenciasDoLevantamento(lev: Levantamento, situacoes: ReadonlyMap<string, SituacaoDaMedida>): PendenciaDoLevantamento[] {
  const out: PendenciaDoLevantamento[] = [];
  const medidasComValor = lev.medidas.filter((m) => lev.linhas.some((l) => l.medida === m.medida));
  if (lev.motivoSemTorre) out.push({ id: 'sem-torre', texto: `Nível Torre indisponível: ${lev.motivoSemTorre}` });
  else {
    const soltos = lev.pavimentos.filter((p) => p.situacao.tipo === 'SEM_TORRE').map((p) => p.nome);
    if (soltos.length > 0)
      out.push({
        id: 'pavimentos',
        texto: `${soltos.length} pavimento(s) sem ligação com os andares do Empreendimento: ${amostra(soltos)}. Ligue na Planta, painel Pavimentos › Ligar aos andares.`,
      });
    const semTorre = new Set(lev.linhas.filter((l) => l.torres.length === 0).map((l) => l.ref));
    if (semTorre.size > 0) out.push({ id: 'pecas-sem-torre', texto: `${semTorre.size} peça(s) sem torre: entram em "Sem torre" no nível Torre.` });
  }
  const daSituacao = (s: SituacaoNoOrcamento) => medidasComValor.filter((m) => situacoes.get(m.medida)?.situacao === s).map((m) => m.rotulo);
  const semItem = daSituacao('SEM_ITEM');
  if (semItem.length > 0) out.push({ id: 'sem-item', texto: `${semItem.length} medida(s) sem item no de-para: ${amostra(semItem)}.`, noDePara: true });
  const unidade = daSituacao('UNIDADE_INCOMPATIVEL');
  if (unidade.length > 0) out.push({ id: 'unidade', texto: `${unidade.length} medida(s) com item de unidade incompatível: ${amostra(unidade)}.`, noDePara: true });
  const mudou = daSituacao('QUANTIDADE_MUDOU');
  if (mudou.length > 0) out.push({ id: 'mudou', texto: `${mudou.length} medida(s) com quantidade diferente no orçamento: ${amostra(mudou)}.`, noDePara: true });
  return out;
}

/** A planilha do Excel: cabeçalho + uma linha por linha da tela, números como número. */
export function planilhaDoLevantamento(linhas: readonly LinhaDaTela[]): (string | number)[][] {
  return [
    ['Medida', 'Nível', 'Local', 'Torre', 'Pavimento', 'Unidade', 'Quantidade', 'Unidade de medida', 'Elementos', 'Itens do de-para', 'Situação no orçamento', 'Detalhe'],
    ...linhas.map((l) => [
      l.rotuloDaMedida,
      ROTULO_DO_NIVEL[l.nivel],
      l.local,
      l.torre,
      l.pavimento,
      l.unidade,
      Math.round(l.quantidade * 1e4) / 1e4,
      SUFIXO[l.dimensao],
      l.partes.length,
      l.itens.map((i) => i.codigo).join(', '),
      ROTULO_DA_SITUACAO[l.situacao],
      l.detalhe,
    ]),
  ];
}
