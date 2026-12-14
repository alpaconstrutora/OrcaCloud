import type { OpuraMarketListing } from '../types';
import type { ImovibLeituraDoMercado } from '../types/imovib';
import type { TabelaDoRelatorio } from './imovibRelatorio';
import {
  calcularPainel, ofertaPorBairro, padraoEfetivo, faixaDaRegua, rotuloDaFaixa, produtoPorDormitorios,
  m2Do, diasDesdeAPublicacao, percentil, mediana,
  AMOSTRA_MINIMA, LIMIAR_DIAS_NO_AR, MESES_DE_SAIDAS, SEM_BAIRRO, SEM_PADRAO, TODOS,
  type DadosDoPainel, type CalculoDoPainel, type LinhaDeProduto, type ReguaDoTipo,
} from './opuraMarketPainel';
import { cruzar, DIMENSOES, MEDIDAS, MEDIDAS_POR_TIPO, type Dimensao, type Medida, type Celula } from './opuraMarketCruzamento';

/**
 * Leituras do Painel do mercado para o estudo de viabilidade (plano
 * docs/planos/2026-12-14-imovib-mercado-do-painel.md): cada card do Painel vira
 * uma tabela CONGELADA (`TabelaDoRelatorio`, o formato que o relatório, o Excel e
 * a tela já desenham), com o recorte, a data e o número de anúncios.
 *
 * As contas são as do Painel (`calcularPainel`): o número da leitura é o mesmo
 * que o Market mostra com o mesmo recorte. Aqui só se escolhe o que vira linha e
 * se formata. Grupo com menos de AMOSTRA_MINIMA não vira número: vira "—".
 */

export type IdDaLeitura =
  | 'posicao_do_estudo' | 'indicadores' | 'm2_por_bairro' | 'anuncios_por_bairro' | 'faixas_de_preco'
  | 'produto_tipico' | 'padrao_pela_regua' | 'viabilidade_por_bairro' | 'cruzamento' | 'oportunidades'
  | 'tempo_no_ar' | 'velocidade' | 'm2_mes_a_mes' | 'reducoes_de_preco' | 'participacao_por_fonte' | 'comodidades';

/** O recorte de uma leitura, com os nomes (a leitura congelada não depende de o bairro continuar existindo). */
export interface RecorteDaLeitura {
  praca: { id: string; nome: string };
  /** null = a cidade toda. */
  bairro: { id: string; nome: string } | null;
  tipo: string;
  padrao: string;
  /** Nome da fonte quando o Painel estava recortado por uma; null = todas. */
  fonte?: string | null;
  cruzamento?: { linha: Dimensao; coluna: Dimensao | null; medida: Medida };
}

export interface LeituraMontada {
  leitura: IdDaLeitura;
  titulo: string;
  recorte: RecorteDaLeitura;
  tabela: TabelaDoRelatorio;
  nota: string | null;
  nAnuncios: number;
}

export type ResultadoDaLeitura = { ok: true; leitura: LeituraMontada } | { ok: false; motivo: string };

/** O que o usuário escolhe importar (todo card do Painel, menos Qualidade dos dados, que é manutenção do Market). */
export const CATALOGO_DE_LEITURAS: readonly { id: Exclude<IdDaLeitura, 'posicao_do_estudo'>; titulo: string; descricao: string }[] = [
  { id: 'indicadores', titulo: 'Indicadores do mercado', descricao: 'Anúncios ativos, R$/m², preço e área medianos, dias no ar.' },
  { id: 'm2_por_bairro', titulo: 'R$/m² por bairro', descricao: 'Mediana e faixa do meio (P25–P75) de cada bairro com amostra.' },
  { id: 'anuncios_por_bairro', titulo: 'Anúncios por bairro', descricao: 'Quantos anúncios cada bairro tem.' },
  { id: 'faixas_de_preco', titulo: 'Faixas de preço', descricao: 'Onde a oferta se concentra, pelo preço pedido.' },
  { id: 'produto_tipico', titulo: 'Produto típico', descricao: 'Área, preço e R$/m² por dormitórios (ou por faixa de lote).' },
  { id: 'padrao_pela_regua', titulo: 'Padrão pela régua da praça', descricao: 'Oferta, preço e tempo no ar em cada faixa de padrão.' },
  { id: 'viabilidade_por_bairro', titulo: 'Viabilidade por bairro', descricao: 'Terreno × casa × apartamento e venda ÷ CUB.' },
  { id: 'cruzamento', titulo: 'Cruzamento', descricao: 'Linha × coluna × medida escolhidos.' },
  { id: 'oportunidades', titulo: 'Oportunidades', descricao: 'Os anúncios mais abaixo da mediana do mesmo grupo.' },
  { id: 'tempo_no_ar', titulo: 'Tempo no ar', descricao: 'Dias desde a publicação, em faixas.' },
  { id: 'velocidade', titulo: 'Velocidade de saída (aproximada)', descricao: 'Saídas do ar por mês e meses de estoque.' },
  { id: 'm2_mes_a_mes', titulo: 'R$/m² mediano mês a mês', descricao: 'A mediana de cada mês e a variação.' },
  { id: 'reducoes_de_preco', titulo: 'Reduções de preço', descricao: 'Anúncios que baixaram o preço pedido.' },
  { id: 'participacao_por_fonte', titulo: 'Participação por fonte', descricao: 'Anúncios e R$/m² de cada imobiliária.' },
  { id: 'comodidades', titulo: 'Comodidades mais frequentes', descricao: 'O que os anúncios oferecem.' },
];

// ── Formatação (texto pronto: a tabela congelada não se recalcula) ───────────

const brl = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(v);
const dec = (v: number, casas = 0) => v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });
const pct = (fracao: number) => `${dec(fracao * 100, 1)}%`;
const area = (v: number) => `${dec(v)} m²`;
const ou = (v: number | null | undefined, f: (n: number) => string) => (v == null ? '—' : f(v));
const plural = (n: number, um: string, muitos: string) => `${n} ${n === 1 ? um : muitos}`;
const nomeDaFonte = (f: string) => f.replace(/^Site\s+/i, '');
const valorComAmostra = (v: number | null, n: number) => (v != null ? `${brl(v)} (${n})` : n > 0 ? `amostra pequena (${n})` : '—');

/** "Cambuí › Centro · Apartamento · todos os padrões". */
export function descreverRecorte(r: RecorteDaLeitura): string {
  const lugar = r.bairro ? `${r.praca.nome} › ${r.bairro.nome}` : `${r.praca.nome} (cidade toda)`;
  const tipo = r.tipo === TODOS ? 'todos os tipos' : r.tipo;
  const padrao = r.padrao === TODOS ? 'todos os padrões' : r.padrao === SEM_PADRAO ? 'sem padrão' : r.padrao;
  return [lugar, tipo, padrao, r.fonte ? nomeDaFonte(r.fonte) : null].filter(Boolean).join(' · ');
}

/** Rótulo da medida do cruzamento para o texto ("R$/m² (mediana)"). */
const nomeDaMedida = (m: Medida) => MEDIDAS.find(x => x.valor === m)?.rotulo ?? m;
const nomeDaDimensao = (d: Dimensao) => DIMENSOES.find(x => x.valor === d)?.rotulo ?? d;

function formatarMedida(m: Medida, v: number): string {
  if (m === 'm2' || m === 'preco') return brl(v);
  if (m === 'area') return area(v);
  return dec(v);
}

function celula(m: Medida, c: Celula): string {
  if (c.n === 0) return '';
  if (c.valor == null) return `— (${c.n})`;
  return m === 'n' ? dec(c.valor) : `${formatarMedida(m, c.valor)} (${c.n})`;
}

function linhasDeProduto(ls: readonly LinhaDeProduto[]): string[][] {
  return ls.map(l => [l.rotulo, String(l.n), ou(l.areaMediana, area), ou(l.precoMediano, brl), ou(l.m2Mediano, brl)]);
}

// ── Montagem ─────────────────────────────────────────────────────────────────

const recorteDoPainel = (r: RecorteDaLeitura) => ({ tipo: r.tipo, padrao: r.padrao, bairroId: r.bairro?.id ?? TODOS });

const falha = (motivo: string): ResultadoDaLeitura => ({ ok: false, motivo });

/**
 * Monta uma leitura do catálogo. `calc` pode vir pronto (várias leituras do
 * mesmo recorte); senão é calculado aqui.
 */
export function montarLeitura(
  id: Exclude<IdDaLeitura, 'posicao_do_estudo'>,
  dados: DadosDoPainel,
  recorte: RecorteDaLeitura,
  calc: CalculoDoPainel = calcularPainel(dados, recorteDoPainel(recorte)),
): ResultadoDaLeitura {
  const titulo = CATALOGO_DE_LEITURAS.find(c => c.id === id)!.titulo;
  const doTipo = calc.todosOsTipos ? 'todos os tipos' : recorte.tipo.toLowerCase();
  const { r } = calc;
  const pronta = (tabela: TabelaDoRelatorio, nota: string | null, nAnuncios = r.total, tituloProprio = titulo): ResultadoDaLeitura =>
    ({ ok: true, leitura: { leitura: id, titulo: tituloProprio, recorte, tabela, nota, nAnuncios } });
  const precisaDeTipo = () => falha(`Escolha um tipo de imóvel: com todos juntos, o R$/m² misturaria terreno e apartamento.`);

  if (r.total === 0 && id !== 'viabilidade_por_bairro') return falha(`Nenhum anúncio de ${doTipo} neste recorte.`);

  switch (id) {
    case 'indicadores': {
      const linhas: string[][] = [['Anúncios ativos', String(r.total)]];
      if (!calc.todosOsTipos) {
        linhas.push(['R$/m² mediano', r.m2Mediano != null ? `${brl(r.m2Mediano)} (metade entre ${brl(r.m2P25!)} e ${brl(r.m2P75!)}; ${r.comM2} com R$/m²)` : '—']);
      }
      linhas.push(
        ['Preço mediano', ou(r.precoMediano, brl)],
        ['Área mediana', calc.todosOsTipos ? '—' : ou(r.areaMediana, area)],
        ['Dias no ar (mediana)', r.comData > 0 ? `${dec(r.diasMedianos ?? 0)} (${r.comData} de ${r.total} publicam a data)` : 'nenhuma fonte publica a data'],
        [`Mais de ${LIMIAR_DIAS_NO_AR} dias no ar`, r.comData > 0 ? pct(r.acimaDoLimiar / r.comData) : '—'],
        ['Bairros', String(r.bairros)],
        ['Fontes', String(r.fontes)],
        ['Sem bairro', String(r.semBairro)],
      );
      return pronta({ colunas: ['Indicador', 'Valor'], linhas }, 'Preços pela mediana, nunca pela média.');
    }
    case 'm2_por_bairro': {
      if (calc.todosOsTipos) return precisaDeTipo();
      const { linhas, pequenos } = calc.bairros;
      if (linhas.length === 0) return falha(`Nenhum bairro tem ${AMOSTRA_MINIMA} anúncios de ${doTipo} com R$/m².`);
      return pronta(
        { colunas: ['Bairro', 'R$/m² mediano', 'Metade entre', 'Anúncios'], linhas: linhas.map(b => [b.nome, brl(b.m2Mediano), `${brl(b.p25)} e ${brl(b.p75)}`, String(b.n)]) },
        pequenos ? `${plural(pequenos, 'bairro com menos de 5 anúncios ficou', 'bairros com menos de 5 anúncios ficaram')} de fora.` : null,
      );
    }
    case 'anuncios_por_bairro': {
      const oferta = ofertaPorBairro(calc.recorte, dados.nomes);
      if (oferta.length === 0) return falha('Nenhum anúncio deste recorte tem bairro.');
      return pronta({ colunas: ['Bairro', 'Anúncios'], linhas: oferta.map(b => [b.nome, String(b.n)]) },
        r.semBairro ? `${plural(r.semBairro, 'anúncio sem bairro fica', 'anúncios sem bairro ficam')} de fora.` : null);
    }
    case 'faixas_de_preco': {
      const total = calc.faixas.reduce((s, f) => s + f.n, 0);
      if (total === 0) return falha(`Nenhum anúncio de ${doTipo} com preço neste recorte.`);
      return pronta({ colunas: ['Faixa de preço', 'Anúncios', 'Participação'], linhas: calc.faixas.map(f => [f.rotulo, String(f.n), pct(f.n / total)]) }, null);
    }
    case 'produto_tipico': {
      if (calc.produto.length === 0) return falha(`Nenhum anúncio de ${doTipo} informa ${calc.ehTerreno ? 'a área' : 'dormitórios'} neste recorte.`);
      const rotulo = calc.todosOsTipos ? 'Tipo' : calc.ehTerreno ? 'Faixa de lote' : 'Dormitórios';
      const regra = calc.regraDoProduto;
      const nota = regra && regra.tipologias.length > 0
        ? `Mix sugerido para ${regra.standard} (o R$/m² mediano cai em ${rotuloDaFaixa(regra)}): ${regra.tipologias.map(t => `${t.tipo}, ${area(t.area)} (${t.mix}%)`).join(' · ')}.`
        : null;
      return pronta({ colunas: [rotulo, 'Anúncios', 'Área', 'Preço', 'R$/m²'], linhas: linhasDeProduto(calc.produto) },
        [nota, `Medianas; linha com menos de ${AMOSTRA_MINIMA} anúncios sai "—".`].filter(Boolean).join(' '));
    }
    case 'padrao_pela_regua': {
      if (recorte.tipo !== 'Apartamento' && recorte.tipo !== 'Casa') return falha('Escolha Apartamento ou Casa: cada um tem a sua régua.');
      if (!calc.porRegua) return falha('A régua de casa ainda não foi definida nas Regras da Praça.');
      const comSugerido = recorte.tipo === 'Apartamento';
      const colunas = ['Padrão', 'Faixa', 'Anúncios', 'Participação', 'R$/m²', 'Ticket', ...(comSugerido ? ['Ticket sugerido'] : []), 'Dias no ar', `+${LIMIAR_DIAS_NO_AR} dias`];
      const linhas = calc.porRegua.linhas.map(l => [
        l.padrao, l.faixa, String(l.n), pct(l.participacao),
        l.amostraPequena ? '—' : ou(l.m2Mediano, brl),
        l.amostraPequena ? '—' : ou(l.precoMediano, brl),
        ...(comSugerido ? [ou(l.ticketSugerido, brl)] : []),
        l.amostraPequena ? '—' : ou(l.diasMedianos, v => dec(v)),
        l.comData > 0 && !l.amostraPequena ? pct(l.acimaDoLimiar / l.comData) : '—',
      ]);
      const regua = calc.reguaDoRecorte!;
      return pronta({ colunas, linhas },
        `Régua ${regua.origem === 'praca' ? 'salva nas Regras da Praça' : 'padrão do sistema'}. Não segue o filtro de padrão.${calc.porRegua.semM2 ? ` ${plural(calc.porRegua.semM2, 'anúncio sem R$/m² fica', 'anúncios sem R$/m² ficam')} fora das faixas.` : ''}`);
    }
    case 'viabilidade_por_bairro': {
      if (calc.viabilidade.length === 0) return falha(`Nenhum bairro tem ${AMOSTRA_MINIMA} anúncios de casa ou apartamento com R$/m².`);
      const ref = (recorte.padrao === TODOS ? dados.cubs['R8-N'] : calc.cub)?.referencia;
      return pronta({
        colunas: ['Bairro', 'Terreno', 'Casa', 'Apartamento', 'Venda ÷ CUB'],
        linhas: calc.viabilidade.map(v => [
          v.nome, valorComAmostra(v.terrenoM2, v.nTerreno), valorComAmostra(v.casaM2, v.nCasa), valorComAmostra(v.apartamentoM2, v.nApartamento),
          v.vendaSobreCub != null ? `${dec(v.vendaSobreCub, 1)}×${v.cubCodigo && recorte.padrao === TODOS ? ` (${v.cubCodigo})` : ''}` : '—',
        ]),
      }, `R$/m² mediano de cada tipo no bairro (entre parênteses, os anúncios). Venda ÷ CUB${ref ? ` (CUB ${ref})` : ''}: indicador de margem bruta, sem terreno, impostos, projeto nem corretagem.`,
      calc.viabilidade.reduce((s, v) => s + v.nTerreno + v.nCasa + v.nApartamento, 0));
    }
    case 'cruzamento': {
      const cz = recorte.cruzamento;
      if (!cz) return falha('Escolha a linha, a coluna e a medida do cruzamento.');
      const coluna = cz.coluna === cz.linha ? null : cz.coluna;
      if (calc.todosOsTipos && MEDIDAS_POR_TIPO.includes(cz.medida) && cz.linha !== 'tipo' && coluna !== 'tipo') return precisaDeTipo();
      const c = cruzar(calc.recorte, cz.linha, coluna, cz.medida, { reguas: calc.reguas, nomes: dados.nomes, agora: dados.agora });
      const colunas = [nomeDaDimensao(cz.linha), ...c.colunas.map(x => x.rotulo), coluna ? 'Total' : nomeDaMedida(cz.medida)];
      const linhas = c.linhas.map(l => [l.rotulo, ...c.colunas.map(x => celula(cz.medida, l.celulas[x.chave])), celula(cz.medida, l.total)]);
      if (coluna) linhas.push(['Total', ...c.colunas.map(x => celula(cz.medida, c.totalDaColuna[x.chave])), celula(cz.medida, c.total)]);
      const ocultas = [c.linhasOcultas ? plural(c.linhasOcultas, 'linha ficou', 'linhas ficaram') : null, c.colunasOcultas ? plural(c.colunasOcultas, 'coluna ficou', 'colunas ficaram') : null].filter(Boolean).join(' e ');
      return pronta({ colunas, linhas },
        `${nomeDaMedida(cz.medida)} por ${nomeDaDimensao(cz.linha).toLowerCase()}${coluna ? ` e ${nomeDaDimensao(coluna).toLowerCase()}` : ''}. Entre parênteses, os anúncios; com menos de ${AMOSTRA_MINIMA}, só a contagem.${ocultas ? ` ${ocultas} de fora (as de menos anúncios).` : ''}`,
        r.total, `Cruzamento: ${nomeDaMedida(cz.medida)} por ${nomeDaDimensao(cz.linha).toLowerCase()}${coluna ? ` × ${nomeDaDimensao(coluna).toLowerCase()}` : ''}`);
    }
    case 'oportunidades': {
      if (calc.oportunidades.length === 0) return falha(`Nenhum bairro tem ${AMOSTRA_MINIMA} anúncios de ${doTipo} para comparar.`);
      return pronta({
        colunas: ['Bairro', 'Preço', 'R$/m²', 'Abaixo da mediana', 'Mediana do grupo', 'Fonte'],
        linhas: calc.oportunidades.map(o => [
          dados.nomes.get(o.anuncio.neighborhoodId!) ?? 'Bairro sem nome', brl(o.anuncio.price), brl(o.m2), pct(o.abaixo),
          `${brl(o.m2MedianoDoGrupo)}${o.comparadoCom ? ` (${o.comparadoCom})` : ''}`,
          `${nomeDaFonte(o.anuncio.source)}${o.anuncio.sourceCode ? ` · código ${o.anuncio.sourceCode}` : ''}`,
        ]),
      }, 'Comparados com o mesmo bairro e tipo (casa e apartamento pelo número de dormitórios quando há 5+; terreno pela faixa de lote). Mais de 70% abaixo fica de fora: é provável erro de preço.');
    }
    case 'tempo_no_ar': {
      if (calc.tempo.length === 0) return falha('Nenhuma fonte deste recorte publica a data do anúncio.');
      return pronta({ colunas: ['Tempo no ar', 'Anúncios'], linhas: calc.tempo.map(t => [t.rotulo, String(t.n)]) },
        `${r.comData} de ${plural(r.total, 'anúncio publica', 'anúncios publicam')} a data. Pesquisa FipeZap: oferta com mais de ${LIMIAR_DIAS_NO_AR} dias tende a fechar com desconto maior.`, r.comData);
    }
    case 'velocidade': {
      if (!dados.saidas) return falha('As saídas do ar ainda não foram lidas.');
      const v = calc.velocidade;
      if (!v) return falha(`Nenhum anúncio deste recorte saiu do ar nos últimos ${MESES_DE_SAIDAS} meses.`);
      return pronta({ colunas: ['Mês', 'Saíram do ar'], linhas: v.meses.map(m => [m.rotulo, String(m.n)]) },
        [`${dec(v.mediaMensal, 1)} saídas por mês`, v.vsoMensal != null ? `${pct(v.vsoMensal)} da oferta por mês` : null,
          v.mesesDeEstoque != null ? `oferta atual dura ${dec(v.mesesDeEstoque)} meses nesse ritmo` : null].filter(Boolean).join(' · ')
          + '. Sair do ar não é vender: o anúncio pode ter sido retirado.');
    }
    case 'm2_mes_a_mes': {
      if (calc.todosOsTipos) return precisaDeTipo();
      if (calc.meses.length === 0) return falha(`Nenhum anúncio de ${doTipo} deste recorte tem histórico de preço ainda.`);
      return pronta({
        colunas: ['Mês', 'Anúncios', 'R$/m² mediano', 'Variação'],
        linhas: calc.meses.map(m => [m.rotulo, String(m.n), ou(m.m2Mediano, brl), m.variacao != null ? `${m.variacao > 0 ? '+' : ''}${pct(m.variacao)}` : '—']),
      }, 'Último preço visto até o fim de cada mês; entra quem estava no ar no mês.');
    }
    case 'reducoes_de_preco': {
      const rd = calc.reducoes;
      if (rd.mudaram === 0) return falha(rd.acompanhados === 0 ? `Nenhum anúncio de ${doTipo} deste recorte tem histórico de preço ainda.` : `Nenhum dos ${rd.acompanhados} anúncios acompanhados mudou de preço.`);
      return pronta({
        colunas: ['Bairro', 'Fonte', 'De', 'Para', 'Queda', 'Quando'],
        linhas: rd.maiores.map(q => [
          q.anuncio.neighborhoodId ? dados.nomes.get(q.anuncio.neighborhoodId) ?? 'Bairro sem nome' : 'Sem bairro', nomeDaFonte(q.anuncio.source),
          brl(q.anterior), brl(q.atual), `−${pct(q.queda)}`, new Date(q.quando).toLocaleDateString('pt-BR'),
        ]),
      }, `${plural(rd.reduziram, 'reduziu', 'reduziram')} · ${plural(rd.subiram, 'subiu', 'subiram')} · de ${plural(rd.acompanhados, 'anúncio acompanhado', 'anúncios acompanhados')}${rd.quedaMediana != null ? ` · queda mediana de ${pct(rd.quedaMediana)}` : ''}.`, rd.acompanhados);
    }
    case 'participacao_por_fonte':
      return pronta({
        colunas: ['Fonte', 'Anúncios', ...(calc.todosOsTipos ? [] : ['R$/m² mediano'])],
        linhas: calc.fontes.map(f => [nomeDaFonte(f.fonte), String(f.n), ...(calc.todosOsTipos ? [] : [ou(f.m2Mediano, brl)])]),
      }, null);
    case 'comodidades': {
      const cm = calc.comodidades;
      if (cm.linhas.length === 0) return falha('Nenhuma fonte deste recorte publica comodidades.');
      return pronta({ colunas: ['Comodidade', 'Anúncios'], linhas: cm.linhas.map(c => [c.rotulo, String(c.n)]) },
        `${cm.base} de ${plural(r.total, 'anúncio publica', 'anúncios publicam')} comodidades.`, cm.base);
    }
  }
}

// ── A posição do preço do estudo (card "Leitura do bairro") ──────────────────

export interface PosicaoDoEstudo {
  precoM2: number;
  /** Régua do tipo (apartamento ou casa); null = tipo sem régua. */
  regua: ReguaDoTipo | null;
  /** Faixa da régua em que o preço do estudo cai. */
  padrao: string | null;
  faixa: string | null;
  bairro: { m2Mediano: number | null; p25: number | null; p75: number | null; comM2: number; percentil: number | null } | null;
  cidade: { m2Mediano: number | null; p25: number | null; p75: number | null; comM2: number; percentil: number | null };
  /** Preço do estudo ÷ mediana − 1 (no bairro, ou na cidade sem amostra no bairro). */
  diferenca: number | null;
  diferencaContra: 'bairro' | 'cidade' | null;
  /** Concorrência direta: anúncios do mesmo tipo na mesma faixa da régua. */
  concorrencia: {
    noBairro: number | null;
    naCidade: number;
    comData: number;
    acimaDoLimiar: number;
    /** Produto típico da faixa: no bairro quando há AMOSTRA_MINIMA, senão na cidade. */
    produto: LinhaDeProduto[];
    produtoDe: 'bairro' | 'cidade';
  } | null;
}

/** Fração dos valores menor ou igual a `v` (0–1); null sem amostra. */
function posicaoEm(valores: readonly number[], v: number): number | null {
  if (valores.length < AMOSTRA_MINIMA) return null;
  return valores.filter(x => x <= v).length / valores.length;
}

function estatisticas(ls: readonly OpuraMarketListing[], preco: number) {
  const m2 = ls.map(m2Do).filter((x): x is number => x != null);
  const pequeno = m2.length < AMOSTRA_MINIMA;
  return {
    m2Mediano: pequeno ? null : mediana(m2), p25: pequeno ? null : percentil(m2, 0.25), p75: pequeno ? null : percentil(m2, 0.75),
    comM2: m2.length, percentil: posicaoEm(m2, preco),
  };
}

/**
 * Onde o preço/m² do estudo fica no mercado do mesmo tipo: a faixa da régua da
 * praça, a posição no bairro e na cidade, e quantos anúncios disputam a mesma faixa.
 */
export function posicaoDoEstudo(dados: DadosDoPainel, tipo: string, bairroId: string | null, precoM2: number): PosicaoDoEstudo {
  const calcCidade = calcularPainel(dados, { tipo, padrao: TODOS, bairroId: TODOS });
  const regua = tipo === 'Apartamento' ? calcCidade.reguaApto : tipo === 'Casa' ? calcCidade.reguaCasa : null;
  const daCidade = calcCidade.recorte;
  const doBairro = bairroId ? daCidade.filter(l => l.neighborhoodId === bairroId) : null;
  const cidade = estatisticas(daCidade, precoM2);
  const bairro = doBairro ? estatisticas(doBairro, precoM2) : null;
  const base = bairro?.m2Mediano != null ? 'bairro' : cidade.m2Mediano != null ? 'cidade' : null;
  const medianaBase = base === 'bairro' ? bairro!.m2Mediano : base === 'cidade' ? cidade.m2Mediano : null;
  const faixaDoEstudo = regua ? faixaDaRegua(precoM2, regua.regras) : null;

  let concorrencia: PosicaoDoEstudo['concorrencia'] = null;
  if (faixaDoEstudo) {
    const naFaixa = (ls: readonly OpuraMarketListing[]) => ls.filter(l => padraoEfetivo(l, calcCidade.reguas) === faixaDoEstudo.standard);
    const faixaCidade = naFaixa(daCidade);
    const faixaBairro = doBairro ? naFaixa(doBairro) : null;
    const comFaixa = faixaBairro ?? faixaCidade;
    const dias = comFaixa.map(l => diasDesdeAPublicacao(l, dados.agora)).filter((d): d is number => d != null);
    const produtoDe = faixaBairro && faixaBairro.length >= AMOSTRA_MINIMA ? 'bairro' : 'cidade';
    concorrencia = {
      noBairro: faixaBairro ? faixaBairro.length : null,
      naCidade: faixaCidade.length,
      comData: dias.length,
      acimaDoLimiar: dias.filter(d => d > LIMIAR_DIAS_NO_AR).length,
      produto: tipo === 'Apartamento' || tipo === 'Casa' ? produtoPorDormitorios(produtoDe === 'bairro' ? faixaBairro! : faixaCidade) : [],
      produtoDe,
    };
  }
  return {
    precoM2, regua,
    padrao: faixaDoEstudo?.standard ?? null,
    faixa: faixaDoEstudo ? rotuloDaFaixa(faixaDoEstudo) : null,
    bairro, cidade,
    diferenca: medianaBase ? precoM2 / medianaBase - 1 : null,
    diferencaContra: base,
    concorrencia,
  };
}

/** A posição do estudo como leitura congelada ("Registrar leitura"). */
export function leituraDaPosicao(p: PosicaoDoEstudo, recorte: RecorteDaLeitura, nomeDoEstudo: string): LeituraMontada {
  const est = (e: PosicaoDoEstudo['cidade']) => (e.m2Mediano != null ? `${brl(e.m2Mediano)} (metade entre ${brl(e.p25!)} e ${brl(e.p75!)}; ${e.comM2} com R$/m²)` : `amostra pequena (${e.comM2} com R$/m²)`);
  const linhas: string[][] = [[`Preço do estudo (${nomeDoEstudo})`, `${brl(p.precoM2)}/m²`]];
  if (p.padrao) linhas.push(['Faixa da régua da praça', `${p.padrao} (${p.faixa})`]);
  if (p.bairro && recorte.bairro) linhas.push([`Mediana em ${recorte.bairro.nome}`, est(p.bairro)]);
  linhas.push([`Mediana em ${recorte.praca.nome}`, est(p.cidade)]);
  if (p.diferenca != null) linhas.push([`Contra a mediana ${p.diferencaContra === 'bairro' ? 'do bairro' : 'da cidade'}`, `${p.diferenca > 0 ? '+' : ''}${pct(p.diferenca)}`]);
  const pos = p.bairro?.percentil ?? p.cidade.percentil;
  if (pos != null) linhas.push([`Anúncios ${p.bairro?.percentil != null ? 'do bairro' : 'da cidade'} com R$/m² até o do estudo`, pct(pos)]);
  if (p.concorrencia) {
    const c = p.concorrencia;
    linhas.push([`Oferta ativa em ${p.padrao}`, [c.noBairro != null ? `${c.noBairro} no bairro` : null, `${c.naCidade} na cidade`].filter(Boolean).join(' · ')]);
    linhas.push([`${p.padrao}: mais de ${LIMIAR_DIAS_NO_AR} dias no ar`, c.comData > 0 ? `${pct(c.acimaDoLimiar / c.comData)} (${c.acimaDoLimiar} de ${c.comData} que publicam a data)` : 'nenhuma fonte publica a data']);
    for (const l of c.produto) {
      linhas.push([`${p.padrao} ${c.produtoDe === 'bairro' ? 'no bairro' : 'na cidade'}, ${l.rotulo}`,
        l.amostraPequena ? `${l.n} anúncios (amostra pequena)` : `${l.n} anúncios · ${ou(l.areaMediana, area)} · ${ou(l.precoMediano, brl)} · ${ou(l.m2Mediano, brl)}/m²`]);
    }
  }
  return {
    leitura: 'posicao_do_estudo',
    titulo: 'Posição do preço do estudo',
    recorte,
    tabela: { colunas: ['Indicador', 'Valor'], linhas },
    nota: p.regua ? `Régua ${p.regua.origem === 'praca' ? 'salva nas Regras da Praça' : 'padrão do sistema'}. Medianas; com menos de ${AMOSTRA_MINIMA} anúncios, só a contagem.` : null,
    nAnuncios: p.cidade.comM2,
  };
}

/** A leitura montada como linha de `imovib_market_readings` (as duas pontas gravam por aqui). */
export const linhaDaLeitura = (l: LeituraMontada): Pick<ImovibLeituraDoMercado, 'leitura' | 'titulo' | 'recorte' | 'tabela' | 'nota' | 'n_anuncios'> => ({
  leitura: l.leitura,
  titulo: l.titulo,
  recorte: l.recorte as unknown as Record<string, unknown>,
  tabela: l.tabela,
  nota: l.nota,
  n_anuncios: l.nAnuncios,
});

// ── F4: "Atualizar leituras" (refaz com o recorte gravado) ───────────────────

/**
 * Refaz uma leitura gravada com os dados de hoje e o MESMO recorte (praça, bairro,
 * tipo, padrão, fonte e cruzamento). `dados` é da praça do recorte.
 * Recorte que não existe mais (bairro apagado, fonte sem anúncios) ou que hoje dá
 * vazio volta como falha com o motivo: quem chama mantém a leitura antiga, nunca grava vazio.
 * `estudo` só serve à "Posição do preço do estudo", que usa o preço/m² de hoje.
 */
export function releituraDa(
  gravada: { leitura: string; recorte: Record<string, unknown> },
  dados: DadosDoPainel,
  estudo: { nome: string; precoM2: number | null },
): ResultadoDaLeitura {
  const antigo = gravada.recorte as unknown as RecorteDaLeitura;
  let bairro = antigo.bairro;
  if (bairro && bairro.id !== SEM_BAIRRO) {
    const nome = dados.nomes.get(bairro.id);
    if (nome == null) return falha(`O bairro ${bairro.nome} não existe mais no Market.`);
    bairro = { id: bairro.id, nome };
  }
  const recorte: RecorteDaLeitura = { ...antigo, bairro };
  let base = dados;
  if (antigo.fonte) {
    const daFonte = dados.listings.filter(l => l.source === antigo.fonte);
    if (daFonte.length === 0) return falha(`A fonte ${nomeDaFonte(antigo.fonte)} não tem mais anúncios ativos nesta praça.`);
    base = { ...dados, listings: daFonte };
  }
  if (gravada.leitura === 'posicao_do_estudo') {
    if (!estudo.precoM2) return falha('O estudo não tem mais preço por m² (aba Receitas).');
    return { ok: true, leitura: leituraDaPosicao(posicaoDoEstudo(base, recorte.tipo, bairro?.id ?? null, estudo.precoM2), recorte, estudo.nome) };
  }
  const doCatalogo = CATALOGO_DE_LEITURAS.find(c => c.id === gravada.leitura);
  if (!doCatalogo) return falha('Esta leitura não existe mais no Painel do mercado.');
  return montarLeitura(doCatalogo.id, base, recorte);
}

/** A leitura foi refeita depois de gravada? (lida_em anda; created_at fica.) Um minuto de folga para o relógio do banco. */
export const foiAtualizada = (l: { lida_em: string; created_at: string }) =>
  new Date(l.lida_em).getTime() - new Date(l.created_at).getTime() > 60_000;
