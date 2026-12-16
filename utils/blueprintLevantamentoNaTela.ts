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
 * Do DE-PARA, por medida (a `cobertura` da prévia): Sem item / Unidade incompatível — nenhuma linha sai.
 * Do ORÇAMENTO, por LINHA da tela (F3: o id é por nível × local, `utils/blueprintEnvioPorNivel.ts`):
 *   - Fora: nenhuma linha dela no orçamento (o detalhe diz se a medida está lá por outro nível);
 *   - Quantidade mudou: está, mas difere do que esta versão gera (versão nova, de-para mudado, linha mexida);
 *   - Versão anterior: igual na quantidade, mas de uma versão anterior;
 *   - No orçamento: igual ao que esta versão gera.
 * Quando o nível escolhido é mais fino que o alcance da medida e a linha está fora: Nível indisponível (com o
 * motivo), e a linha mostra a medida no nível mais fino a que ela chega — e é nele que ela vai ao orçamento.
 */
import type { Dimensao } from './blueprintBudget';
import { ROTULO_DO_ESTADO, type Cobertura } from './blueprintCoberturaOrcamento';
import type { Levantamento, LinhaDoLevantamento, NivelDoLevantamento } from './blueprintLevantamento';
import { NIVEIS_DO_LEVANTAMENTO } from './blueprintLevantamento';
import type { MapeamentoDoEnvio, OndeDaLinha, SituacaoDoEnvio } from './blueprintEnvioPorNivel';
import { modeloDaMedida } from './blueprintCamadasNoEnvio';

export type SituacaoNoOrcamento = 'SEM_ITEM' | 'UNIDADE_INCOMPATIVEL' | SituacaoDoEnvio | 'NIVEL_INDISPONIVEL';

/** Na ordem do que pede ação primeiro (a ordem dos grupos e da coluna). */
export const SITUACOES: readonly SituacaoNoOrcamento[] = ['SEM_ITEM', 'UNIDADE_INCOMPATIVEL', 'QUANTIDADE_MUDOU', 'VERSAO_ANTERIOR', 'FORA', 'NIVEL_INDISPONIVEL', 'NO_ORCAMENTO'];

export const ROTULO_DA_SITUACAO: Record<SituacaoNoOrcamento, string> = {
  SEM_ITEM: 'Sem item',
  UNIDADE_INCOMPATIVEL: 'Unidade incompatível',
  QUANTIDADE_MUDOU: 'Quantidade mudou',
  VERSAO_ANTERIOR: 'Versão anterior',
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

export interface DeParaDaMedida {
  /** `COM_ITEM` = algum mapeamento ativo gera linha nesta versão (item achado, unidade conferida). */
  estado: 'SEM_ITEM' | 'UNIDADE_INCOMPATIVEL' | 'COM_ITEM';
  /** A frase que explica quando não há item (vai no `title` da célula e nas pendências). */
  detalhe: string;
  /** Os itens do de-para (código e descrição, quando o catálogo achou). */
  itens: { codigo: string; descricao: string | null }[];
}

/**
 * O que o de-para diz de cada medida do levantamento nesta versão: `cobertura` e `envio` são da prévia da MESMA versão.
 */
export function deParaDasMedidas({
  levantamento,
  cobertura,
  envio,
  divergencias = [],
}: {
  levantamento: Pick<Levantamento, 'medidas'>;
  cobertura: Pick<Cobertura, 'linhas'>;
  envio: readonly Pick<MapeamentoDoEnvio, 'mapeamento' | 'item'>[];
  /** C4: as recusas das camadas dos modelos de parede (composição fora do catálogo), pela medida do modelo. */
  divergencias?: readonly { medida: string; motivo: string }[];
}): Map<string, DeParaDaMedida> {
  const out = new Map<string, DeParaDaMedida>();
  const cob = new Map(cobertura.linhas.map((l) => [l.medidaId, l]));
  for (const m of levantamento.medidas) {
    const doEnvio = envio.filter((e) => e.mapeamento.medida === m.medida);
    if (doEnvio.length > 0) {
      const itens = new Map<string, string | null>();
      for (const e of doEnvio) if (!itens.has(e.item.code)) itens.set(e.item.code, e.item.description ?? null);
      out.set(m.medida, { estado: 'COM_ITEM', detalhe: '', itens: [...itens].map(([codigo, descricao]) => ({ codigo, descricao })) });
      continue;
    }
    if (modeloDaMedida(m.medida) !== null) {
      // Medida de modelo de parede (C4): o item é a composição de cada camada, escolhida no modelo — não há de-para.
      const motivos = divergencias.filter((d) => d.medida === m.medida).map((d) => d.motivo);
      out.set(m.medida, { estado: 'SEM_ITEM', detalhe: motivos.join(' ') || 'Nenhuma camada deste modelo tem composição.', itens: [] });
      continue;
    }
    const c = cob.get(m.medida);
    const estado = c?.estado ?? 'SEM_MAPEAMENTO';
    const codigo = c?.itemCode ?? '';
    const itens = codigo ? [{ codigo, descricao: null }] : [];
    out.set(
      m.medida,
      estado === 'UNIDADE_INCOMPATIVEL'
        ? { estado: 'UNIDADE_INCOMPATIVEL', detalhe: `A medida sai em ${SUFIXO[m.dimensao]}, e o item ${codigo} do de-para é cotado em outra unidade: nenhuma linha sai.`, itens }
        : {
            estado: 'SEM_ITEM',
            detalhe:
              estado === 'ITEM_AUSENTE'
                ? `O item ${codigo} do de-para não está no catálogo.`
                : estado === 'DESLIGADO'
                  ? `O de-para desta medida está desligado (${ROTULO_DO_ESTADO.DESLIGADO}).`
                  : 'Nenhum item do de-para para esta medida.',
            itens,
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
  /** Onde a linha fica no orçamento: torre, pavimento, unidade e ambiente quando é de um só (vazio no Global). */
  onde: OndeDaLinha;
  /** Algum item do de-para gera linha dela: pode ir ao orçamento (a caixa de seleção aparece). */
  comItem: boolean;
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

/** A situação de uma linha com item no orçamento (`situacaoDaLinha` de `blueprintEnvioPorNivel`, já com o orçamento). */
export type SituarNoOrcamento = (linha: LinhaDaTela) => { situacao: SituacaoDoEnvio; detalhe: string };

/**
 * As linhas da tabela no nível escolhido: uma por medida × chave do nível, na ordem das medidas e, dentro delas, na
 * ordem natural do local. Linha com quantidade zero (nada da medida naquele local) não entra. Sem `situar` (sem
 * orçamento), a linha com item fica "Fora".
 */
export function linhasDaTela(
  lev: Levantamento,
  nivel: NivelDoLevantamento,
  dePara: ReadonlyMap<string, DeParaDaMedida>,
  situar?: SituarNoOrcamento,
): LinhaDaTela[] {
  const nomeDaTorre = new Map(lev.torres.map((t) => [t.id, t.nome]));
  const pavimentos = [...lev.pavimentos].sort((a, b) => a.elevacaoMm - b.elevacaoMm);
  const ordemDoPavimento = new Map(pavimentos.map((p, i) => [p.uid, i]));
  const nomeDoPavimento = new Map(pavimentos.map((p) => [p.uid, p.nome]));
  const unidades = [...lev.unidades].sort((a, b) => natural.compare(a.numero, b.numero));
  const ordemDaUnidade = new Map(unidades.map((u, i) => [u.chave, i]));
  const nomeDaUnidade = new Map(unidades.map((u) => [u.chave, `Un. ${u.numero}`]));
  const numeroDaUnidade = new Map(unidades.map((u) => [u.chave, u.numero]));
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
    const dp = dePara.get(m.medida);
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
        for (const t of linha.torres) torres.add(t.torreId);
        if (linha.pavimento) pavs.add(linha.pavimento);
        if (linha.unidade) uns.add(linha.unidade);
      }
      const nomes = (ids: Set<string>, nome: Map<string, string>) => new Set([...ids].map((x) => nome.get(x) ?? x));
      const so = (ids: Set<string>) => (ids.size === 1 ? [...ids][0] : null);
      // No orçamento só vai o que é UM: a linha de duas torres não diz torre nenhuma (a Torre diz a dela, pela chave).
      const torreDaLinha = alcance.nivel === 'TORRE' ? chave : so(torres);
      const pavDaLinha = so(pavs);
      const unDaLinha = so(uns);
      const onde: OndeDaLinha =
        alcance.nivel === 'GLOBAL'
          ? {}
          : {
              ...(torreDaLinha ? { tower: nomeDaTorre.get(torreDaLinha) ?? torreDaLinha } : {}),
              ...(alcance.nivel !== 'TORRE' && pavDaLinha ? { floor: nomeDoPavimento.get(pavDaLinha) ?? pavDaLinha } : {}),
              ...((alcance.nivel === 'UNIDADE' || alcance.nivel === 'AMBIENTE') && unDaLinha ? { unit: numeroDaUnidade.get(unDaLinha) ?? unDaLinha } : {}),
              ...(alcance.nivel === 'AMBIENTE' && chave ? { room: rotuloDaChave('AMBIENTE', chave) } : {}),
            };
      const linhaDaTela: LinhaDaTela = {
        id: `${m.medida}|${chave ?? ''}`,
        medida: m.medida,
        rotuloDaMedida: m.rotulo,
        dimensao: m.dimensao,
        nivel: alcance.nivel,
        chave,
        local: rotuloDaChave(alcance.nivel, chave),
        ordemDoLocal: ordemDaChave(alcance.nivel, chave),
        torre: alcance.nivel === 'TORRE' ? rotuloDaChave('TORRE', chave) : resumoDe(nomes(torres, nomeDaTorre), 'torres'),
        pavimento: alcance.nivel === 'PAVIMENTO' ? rotuloDaChave('PAVIMENTO', chave) : resumoDe(nomes(pavs, nomeDoPavimento), 'pavimentos'),
        unidade: alcance.nivel === 'UNIDADE' ? rotuloDaChave('UNIDADE', chave) : resumoDe(nomes(uns, nomeDaUnidade), 'unidades'),
        quantidade,
        partes,
        onde,
        comItem: dp?.estado === 'COM_ITEM',
        situacao: 'SEM_ITEM',
        detalhe: '',
        itens: dp?.itens ?? [],
      };
      if (!dp || dp.estado !== 'COM_ITEM') {
        linhaDaTela.situacao = dp?.estado === 'UNIDADE_INCOMPATIVEL' ? 'UNIDADE_INCOMPATIVEL' : 'SEM_ITEM';
        linhaDaTela.detalhe = dp?.detalhe || 'Nenhum item do de-para para esta medida.';
      } else {
        const s = situar ? situar(linhaDaTela) : { situacao: 'FORA' as const, detalhe: 'Fora do orçamento.' };
        // Fora do orçamento num nível que a medida não alcança: o que importa é por que a linha está noutro nível.
        if (alcance.motivo && s.situacao === 'FORA') {
          linhaDaTela.situacao = 'NIVEL_INDISPONIVEL';
          linhaDaTela.detalhe = `${alcance.motivo} Vai ao orçamento por ${ROTULO_DO_NIVEL[alcance.nivel].toLowerCase()}.`;
        } else {
          linhaDaTela.situacao = s.situacao;
          linhaDaTela.detalhe = s.detalhe;
        }
      }
      daMedidaNaTela.push(linhaDaTela);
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
  /** As linhas de um de-para apagado: a faixa oferece retirá-las. */
  retirarOrfas?: true;
}

const amostra = (nomes: string[], n = 3) => (nomes.length <= n ? nomes.join(', ') : `${nomes.slice(0, n).join(', ')} e mais ${nomes.length - n}`);

/**
 * O que impede o levantamento de chegar inteiro ao orçamento, do mais estrutural ao de-para. Vazio = nada.
 * `linhas` são as da tela (no nível escolhido); `orfas`, as linhas do orçamento de um de-para que não existe mais.
 */
export function pendenciasDoLevantamento(
  lev: Levantamento,
  dePara: ReadonlyMap<string, DeParaDaMedida>,
  linhas: readonly Pick<LinhaDaTela, 'medida' | 'rotuloDaMedida' | 'situacao'>[] = [],
  orfas = 0,
): PendenciaDoLevantamento[] {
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
  const doDePara = (e: DeParaDaMedida['estado']) => medidasComValor.filter((m) => dePara.get(m.medida)?.estado === e).map((m) => m.rotulo);
  const semItem = doDePara('SEM_ITEM');
  if (semItem.length > 0) out.push({ id: 'sem-item', texto: `${semItem.length} medida(s) sem item no de-para: ${amostra(semItem)}.`, noDePara: true });
  const unidade = doDePara('UNIDADE_INCOMPATIVEL');
  if (unidade.length > 0) out.push({ id: 'unidade', texto: `${unidade.length} medida(s) com item de unidade incompatível: ${amostra(unidade)}.`, noDePara: true });
  const mudou = [...new Set(linhas.filter((l) => l.situacao === 'QUANTIDADE_MUDOU').map((l) => l.rotuloDaMedida))];
  if (mudou.length > 0)
    out.push({
      id: 'mudou',
      texto: `${mudou.length} medida(s) com quantidade diferente no orçamento: ${amostra(mudou)}. Marque as linhas e use "Atualizar para esta versão".`,
    });
  if (orfas > 0)
    out.push({
      id: 'orfas',
      texto: `${orfas} linha(s) do orçamento vêm de um de-para que não existe mais: nenhuma versão as atualiza.`,
      retirarOrfas: true,
    });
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
