// utils/blueprintCoberturaOrcamento.ts
//
// QUANTO DA PLANTA JÁ TEM PREÇO (P2.55, 24/09/2026).
//
// ─── A PERGUNTA QUE NINGUÉM RESPONDIA ───────────────────────────────────────
//
// O painel de orçamento tem PREVER e APLICAR: mostra as linhas que saem e as
// divergências que impedem cada uma. O que ele não diz é o contrário — **o que
// a planta mede e não vira linha nenhuma**, porque ninguém mapeou aquela medida
// para um item. Essa parte não aparece como divergência: divergência é
// mapeamento que falhou; aqui nem há mapeamento.
//
// O efeito prático é um total que parece completo. A planta mede 1.240 m² de
// alvenaria e 90 esquadrias; se só o piso está mapeado, o orçamento sai com o
// piso, sem um aviso de que o resto do prédio ficou fora. A P2.49 encontrou a
// mesma classe de silêncio na esquadria sem tipo, e a saída é a mesma: contar e
// dizer.
//
// ─── COBERTURA SE CONTA EM MEDIDA, NÃO EM DINHEIRO ──────────────────────────
//
// ⚠️ "X% do orçamento coberto" seria mentira: não se sabe o preço do que não tem
// item — é exatamente o que falta. O que dá para afirmar é quantas MEDIDAS da
// planta têm de-para com item e preço, e qual é a quantidade medida de cada uma
// que ficou fora. Com isso a pessoa prioriza: 1.240 m² sem item importa mais que
// 3 un sem item, e a lista mostra os dois com a quantidade ao lado.

import { MEDIDA_POR_ID, resolverUnidadeDaMedida, type Dimensao, type MapeamentoOrcamento } from './blueprintBudget';
import type { EquivalenciasPorItem } from './equivalenciaUnidades';

export type EstadoDaMedida =
  /** Tem mapeamento ativo, item no catálogo e unidade compatível: vira linha. */
  | 'COM_PRECO'
  /** Ninguém mapeou esta medida para um item. */
  | 'SEM_MAPEAMENTO'
  /** Mapeada, mas o item não foi achado no catálogo. */
  | 'ITEM_AUSENTE'
  /** Mapeada, item existe, mas a unidade dele não casa com a dimensão da medida. */
  | 'UNIDADE_INCOMPATIVEL'
  /** Mapeamento desligado à mão. */
  | 'DESLIGADO';

export interface LinhaDeCobertura {
  medidaId: string;
  rotulo: string;
  dimensao: Dimensao;
  /** Quanto a planta mede disto. `0` = a planta não tem este elemento. */
  quantidade: number;
  estado: EstadoDaMedida;
  itemCode: string;
  /** Preço unitário do catálogo, quando há item. */
  precoUnitario: number | null;
  /** Quantidade × preço, quando dá para calcular. */
  valor: number | null;
}

export interface Cobertura {
  linhas: LinhaDeCobertura[];
  /** Medidas que a planta realmente tem (quantidade > 0). */
  medidasComQuantidade: number;
  /** Destas, quantas viram linha de orçamento. */
  comPreco: number;
  /** A soma do que tem preço. */
  totalEstimado: number;
  /** As que a planta mede e o orçamento ignora, da maior quantidade para a menor. */
  faltando: LinhaDeCobertura[];
}

export interface ItemDoCatalogo {
  code: string;
  unit?: string | null;
  price?: number | null;
}

/**
 * Cruza o que a planta MEDE com o de-para e o catálogo.
 *
 * `medidos` vem de `resumoDasMedidas` (o mesmo `medir` que gera as linhas, para
 * que cobertura e orçamento nunca discordem sobre a quantidade).
 */
export function coberturaDoOrcamento(
  medidos: readonly { medidaId: string; quantidade: number }[],
  mapeamentos: readonly MapeamentoOrcamento[],
  itens: ReadonlyMap<string, ItemDoCatalogo>,
  /** Equivalência de unidades (21/11/2026): com ela, a medida converte em vez de ficar incompatível. */
  equivalencias: EquivalenciasPorItem = new Map(),
): Cobertura {
  const linhas: LinhaDeCobertura[] = [];

  for (const m of medidos) {
    const def = MEDIDA_POR_ID.get(m.medidaId);
    if (!def) continue;
    // ⚠️ Um mapeamento por medida é o que a tela mostra; havendo mais de um, o
    // ATIVO manda — um desligado ao lado de um ativo não é "desligado".
    const doMapa = mapeamentos.filter((x) => x.medida === m.medidaId);
    const mapeamento = doMapa.find((x) => x.active) ?? doMapa[0] ?? null;
    const item = mapeamento ? itens.get(mapeamento.item_code) ?? null : null;

    let estado: EstadoDaMedida;
    const conv = item && mapeamento ? resolverUnidadeDaMedida({ code: mapeamento.item_code, unit: item.unit }, [def.dimensao], equivalencias) : null;
    if (!mapeamento) estado = 'SEM_MAPEAMENTO';
    else if (!mapeamento.active) estado = 'DESLIGADO';
    else if (!item) estado = 'ITEM_AUSENTE';
    else if (!conv) estado = 'UNIDADE_INCOMPATIVEL';
    else estado = 'COM_PRECO';

    // Preço por unidade MEDIDA: com equivalência, preço do item × fator (1 M de aço = 0,245 KG).
    const precoUnitario = item?.price == null ? null : item.price * (conv?.fator ?? 1);
    linhas.push({
      medidaId: m.medidaId,
      rotulo: def.rotulo,
      dimensao: def.dimensao,
      quantidade: m.quantidade,
      estado,
      itemCode: mapeamento?.item_code ?? '',
      precoUnitario,
      valor: estado === 'COM_PRECO' && precoUnitario !== null ? m.quantidade * precoUnitario : null,
    });
  }

  const comQuantidade = linhas.filter((l) => l.quantidade > 0);
  return {
    linhas,
    medidasComQuantidade: comQuantidade.length,
    comPreco: comQuantidade.filter((l) => l.estado === 'COM_PRECO').length,
    totalEstimado: comQuantidade.reduce((s, l) => s + (l.valor ?? 0), 0),
    // Ordenar pela quantidade é o que torna a lista acionável: o que tem mais
    // metro quadrado fora do orçamento aparece primeiro. Dimensões diferentes
    // não se comparam em rigor, mas a ordem ainda separa o grande do miúdo.
    faltando: comQuantidade
      .filter((l) => l.estado !== 'COM_PRECO')
      .sort((a, b) => b.quantidade - a.quantidade || a.rotulo.localeCompare(b.rotulo)),
  };
}

/** Como a tela nomeia cada estado. */
export const ROTULO_DO_ESTADO: Record<EstadoDaMedida, string> = {
  COM_PRECO: 'com preço',
  SEM_MAPEAMENTO: 'sem item vinculado',
  ITEM_AUSENTE: 'item fora do catálogo',
  UNIDADE_INCOMPATIVEL: 'unidade incompatível',
  DESLIGADO: 'de-para desligado',
};

/**
 * O que procurar no catálogo para uma medida sem item (P2.56).
 *
 * ⚠️ É TERMO DE BUSCA, não sugestão de item. A esquadria pode casar por medida
 * (o SINAPI escreve "80X210" no nome); "área de parede" não casa com nada — o
 * item certo depende de bloco, espessura, argamassa e de como a obra orça. O
 * que dá para fazer sem adivinhar é abrir o catálogo já buscando a palavra
 * certa, e deixar a escolha com quem monta o orçamento.
 *
 * O fallback é a primeira palavra do rótulo, que é melhor que caixa vazia.
 *
 * ⚠️ Com ACENTO, como o SINAPI escreve: a busca é `ilike` palavra a palavra, e "RODAPE"/"CERAMICO" não acham
 * "RODAPÉ"/"CERÂMICO". Termos conferidos contra o catálogo 12/2025 na F5 do plano Planta → Orçamento (13/12/2026):
 * cada um acha, na unidade da medida, serviço cujo nome COMEÇA por ele (o palpite forte da sugestão).
 */
const TERMO_POR_MEDIDA: Record<string, string> = {
  AREA_PISO: 'CONTRAPISO',
  AREA_PISO_COM_PERDA: 'REVESTIMENTO CERÂMICO PARA PISO',
  AREA_CONSTRUIDA: 'LAJE',
  COMPRIMENTO_RODAPE: 'RODAPÉ',
  AREA_RODAPE: 'RODAPÉ',
  PERIMETRO: 'ALVENARIA',
  AREA_PAREDE_UMA_FACE: 'CHAPISCO',
  // Parede interna (as duas faces): "MASSA ÚNICA… EM PAREDES INTERNAS". "REBOCO" não existe no SINAPI.
  AREA_PAREDE_DUAS_FACES: 'MASSA ÚNICA',
  AREA_CORTINA: 'PELE DE VIDRO',
  COMPRIMENTO_MONTANTE: 'PERFIL ALUMINIO',
  AREA_BRISE: 'BRISE',
  COMPRIMENTO_PAREDE: 'ALVENARIA',
  VOLUME_ALVENARIA: 'ALVENARIA BLOCO',
  CONTAGEM_PORTAS: 'PORTA',
  CONTAGEM_JANELAS: 'JANELA',
  AREA_ESQUADRIAS: 'ESQUADRIA',
  VOLUME_CONCRETO_PILAR: 'CONCRETAGEM DE PILARES',
  VOLUME_CONCRETO_VIGA: 'CONCRETAGEM DE VIGAS',
  VOLUME_CONCRETO_LAJE: 'CONCRETAGEM DE LAJES',
  VOLUME_CONCRETO_FUNDACAO: 'CONCRETO FUNDACAO',
  AREA_FORMA_PILAR: 'MONTAGEM E DESMONTAGEM DE FÔRMA DE PILARES',
  AREA_FORMA_VIGA: 'MONTAGEM E DESMONTAGEM DE FÔRMA DE VIGA',
  AREA_FORMA_LAJE: 'MONTAGEM E DESMONTAGEM DE FÔRMA DE LAJE',
  AREA_FORMA_FUNDACAO: 'FORMA FUNDACAO',
};

export function termoDeBuscaDaMedida(medidaId: string, rotulo: string): string {
  const direto = TERMO_POR_MEDIDA[medidaId];
  if (direto) return direto;
  // Sem entrada no mapa: a primeira palavra "de conteúdo" do rótulo. "Área de
  // forma da viga" → "forma"; artigos e preposições não ajudam ninguém.
  const vazias = new Set(['area', 'de', 'do', 'da', 'com', 'em', 'por', 'volume', 'comprimento', 'contagem', 'perimetro']);
  // A palavra sai COM o acento do r\u00f3tulo: o cat\u00e1logo \u00e9 acentuado ("ESCAVA\u00c7\u00c3O" em 350 itens, "ESCAVACAO" em 3,
  // 12/2025) e a busca \u00e9 ilike. S\u00f3 a compara\u00e7\u00e3o com as vazias ignora acento.
  const semAcento = (w: string) => w.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const palavras = rotulo.split(/[^\p{L}0-9]+/u).filter((w) => w.length > 2 && !vazias.has(semAcento(w)));
  return (palavras[0] ?? rotulo).toUpperCase();
}
