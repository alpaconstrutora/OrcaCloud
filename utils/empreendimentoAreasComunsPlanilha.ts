// utils/empreendimentoAreasComunsPlanilha.ts — Áreas comuns do empreendimento ⇄ planilha (regras puras)
//
// Plano: docs/planos/2026-11-28-planilha-unidades-e-areas-comuns.md. Regras:
//   - uma linha por área comum; reconhecida por (Torre, Pavimento, Nome) sem caixa/acento → atualiza; senão é nova;
//   - Torre em branco = área do empreendimento (sem torre); Pavimento = nome do pavimento-modelo da torre (a área é
//     a de UM andar e multiplica pelas repetições dele, como na tela);
//   - célula em branco NÃO apaga; importar nunca exclui;
//   - Andares e Área total são só informativos;
//   - Elevação (29/11/2026): sai a que vale (digitada ou a do 1º andar do pavimento); igual à do pavimento grava null
//     (segue o pavimento), outra grava como digitada (`elevacaoDaPlanilha`).
import type { CommonAreaCategory, EmpreendimentoCommonArea, EmpreendimentoCommonAreaInsert, EmpreendimentoCommonAreaUpdate, EmpreendimentoFloor } from '../types/empreendimento';
import { CATEGORIAS_DE_AREA_COMUM, areaTotalDaAreaComum, repeticoesDaAreaComum, rotuloDaCategoria } from './empreendimentoAreasComuns';
import { chaveBusca } from './catalogoNome';
import type { PisoDaTorre } from './blueprintEstruturaDaTorre';
import { elevacaoDaPlanilha, elevacaoDoAndar, elevacaoEfetiva, textoDaElevacaoGravada } from './empreendimentoElevacao';
import type { ColunaPlanilha } from './planilhaXlsx';
import { lerNumero } from './planilhaXlsx';
import { SIM_NAO, fmtNumero, mapaDeEnum, mapearCabecalho, numeroParaPlanilha, type LinhaPlanejada } from './planilhaImportacao';

export const ABA_AREAS_COMUNS = 'Áreas comuns';

type Campo = 'nome' | 'categoria' | 'torre' | 'pavimento' | 'elevacao' | 'area' | 'andares' | 'total' | 'vendavel' | 'descricao';

const ROTULOS_CATEGORIA = CATEGORIAS_DE_AREA_COMUM.map(c => c.rotulo);

export const COLUNAS_AREAS_COMUNS: (ColunaPlanilha & { campo: Campo })[] = [
  { campo: 'nome', titulo: 'Nome *', largura: 26 },
  { campo: 'categoria', titulo: 'Categoria *', largura: 22, opcoes: ROTULOS_CATEGORIA },
  { campo: 'torre', titulo: 'Torre', largura: 16 },
  { campo: 'pavimento', titulo: 'Pavimento', largura: 20 },
  { campo: 'elevacao', titulo: 'Elevação (m)', largura: 13 },
  { campo: 'area', titulo: 'Área por andar (m²)', largura: 18 },
  { campo: 'andares', titulo: 'Andares', largura: 9, informativa: true },
  { campo: 'total', titulo: 'Área total (m²)', largura: 16, informativa: true },
  { campo: 'vendavel', titulo: 'Vendável', largura: 10, opcoes: ['Sim', 'Não'] },
  { campo: 'descricao', titulo: 'Descrição', largura: 40 },
];

const APELIDOS: Record<Campo, string[]> = {
  nome: ['nome', 'area comum', 'ambiente'],
  categoria: ['categoria', 'tipo'],
  torre: ['torre', 'bloco'],
  pavimento: ['pavimento', 'pavimento-modelo', 'andar'],
  elevacao: ['elevacao (m)', 'elevacao', 'cota', 'nivel'],
  area: ['area por andar (m²)', 'area por andar', 'area (m²)', 'area', 'area por andar (m2)', 'area (m2)'],
  andares: ['andares', 'repeticoes'],
  total: ['area total (m²)', 'area total', 'total'],
  vendavel: ['vendavel'],
  descricao: ['descricao', 'observacao'],
};

const OBRIGATORIOS = [{ campo: 'nome' as const, titulo: 'Nome' }, { campo: 'categoria' as const, titulo: 'Categoria' }];

const categoriaDe = (() => {
  const rotulos = Object.fromEntries(CATEGORIAS_DE_AREA_COMUM.map(c => [c.id, c.rotulo])) as Record<CommonAreaCategory, string>;
  const ler = mapaDeEnum<CommonAreaCategory>(rotulos);
  // "Circulação" sozinha (o valor antigo) = horizontal, como a migration fez.
  return (t: string) => ler(t) ?? (chaveBusca(t) === 'circulacao' ? 'CIRCULACAO_HORIZONTAL' : undefined);
})();

export const INSTRUCOES_AREAS_COMUNS = [
  'Como preencher — Empreendimento › Torres & Unidades › Áreas comuns',
  '',
  '• Uma linha por área comum. Nome e Categoria são obrigatórios.',
  '• Torre em branco = área do empreendimento (lazer, portaria…). Com torre, a torre precisa existir.',
  '• Pavimento: o nome do pavimento cadastrado na torre (card da torre › Pavimentos). A área informada é a de UM andar e multiplica pelas repetições do pavimento.',
  '• Elevação (m): sai a que vale (a do 1º andar do pavimento, ou a digitada). Igual à do pavimento = segue o pavimento; outro valor fica digitado na área.',
  '• Área comum que já existe é reconhecida por Torre + Pavimento + Nome, ignorando maiúsculas e acentos — a linha ATUALIZA em vez de duplicar.',
  '• Célula em branco não apaga nada. A importação nunca exclui área comum.',
  `• Categoria: ${ROTULOS_CATEGORIA.join(', ')}. Vendável: Sim ou Não (vendável não entra nos totais nem no rateio).`,
  '• Colunas em cinza (Andares, Área total) são só informativas: a importação as ignora.',
  '• Antes de gravar, o sistema mostra o que cada linha vai fazer (nova, atualiza, sem mudança ou erro).',
];

export function linhasDaExportacaoDeAreasComuns(
  areas: readonly EmpreendimentoCommonArea[],
  torres: readonly { id: string; name: string }[],
  pavimentos: ReadonlyMap<string, EmpreendimentoFloor>,
  /** Os andares de cada torre com a elevação (`pisosDaTorre`); sem eles, só a elevação digitada sai. */
  pisosPorTorre: ReadonlyMap<string, ReadonlyMap<number, PisoDaTorre>> = new Map(),
): Record<Campo, string | number>[] {
  const nomeDaTorre = new Map(torres.map(t => [t.id, t.name] as const));
  return areas.map(a => {
    const total = areaTotalDaAreaComum(a, pavimentos);
    return {
      nome: a.name,
      categoria: rotuloDaCategoria(a.category),
      torre: a.tower_id ? nomeDaTorre.get(a.tower_id) ?? '' : '',
      pavimento: a.floor_id ? pavimentos.get(a.floor_id)?.name ?? '' : '',
      elevacao: numeroParaPlanilha(elevacaoEfetiva(a.elevacao_m, (a.tower_id ? pisosPorTorre.get(a.tower_id) : undefined) ?? new Map(),
        a.floor_id ? pavimentos.get(a.floor_id)?.floor_number : a.floor)?.m),
      area: numeroParaPlanilha(a.area),
      andares: repeticoesDaAreaComum(a, pavimentos),
      total: total > 0 ? Math.round(total * 100) / 100 : '',
      vendavel: a.is_vendavel ? 'Sim' : 'Não',
      descricao: a.description ?? '',
    };
  });
}

export type GravacaoDeAreaComum =
  | { tipo: 'criar'; dados: EmpreendimentoCommonAreaInsert }
  | { tipo: 'atualizar'; areaId: string; dados: EmpreendimentoCommonAreaUpdate };

const ROTULO_COLUNA: Partial<Record<keyof EmpreendimentoCommonAreaUpdate, string>> = {
  category: 'Categoria', area: 'Área por andar', is_vendavel: 'Vendável', description: 'Descrição', elevacao_m: 'Elevação',
};

const iguais = (a: unknown, b: unknown) => (a ?? null) === (b ?? null)
  || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 0.005);

export function planejarAreasComuns(params: {
  linhas: string[][];
  empreendimentoId: string;
  areas: readonly EmpreendimentoCommonArea[];
  torres: readonly { id: string; name: string }[];
  pavimentosPorTorre: Readonly<Record<string, readonly EmpreendimentoFloor[] | undefined>>;
  /** Os andares de cada torre com a elevação (`pisosDaTorre`): a do pavimento, para comparar com a da planilha. */
  pisosPorTorre?: ReadonlyMap<string, ReadonlyMap<number, PisoDaTorre>>;
}): { plano: LinhaPlanejada<GravacaoDeAreaComum>[]; erro?: string } {
  const { linhas, empreendimentoId, areas, torres, pavimentosPorTorre, pisosPorTorre = new Map() } = params;
  const { indices, erro } = mapearCabecalho<Campo>(linhas[0] ?? [], APELIDOS, OBRIGATORIOS);
  if (erro) return { plano: [], erro };

  const torrePorNome = new Map(torres.map(t => [chaveBusca(t.name), t] as const));
  const chaveDa = (torreId: string | null | undefined, floorId: string | null | undefined, nome: string) => `${torreId ?? ''}|${floorId ?? ''}|${chaveBusca(nome)}`;
  const existentes = new Map(areas.map(a => [chaveDa(a.tower_id, a.floor_id, a.name), a] as const));
  const vistos = new Map<string, number>();
  let novas = 0;
  const plano: LinhaPlanejada<GravacaoDeAreaComum>[] = [];

  linhas.slice(1).forEach((celulas, i) => {
    const numero = i + 2;
    if (!celulas.length) return;
    const v = (c: Campo) => (indices[c] === undefined ? '' : String(celulas[indices[c]!] ?? '').replace(/\s+/g, ' ').trim());
    const editaveis: Campo[] = ['nome', 'categoria', 'torre', 'pavimento', 'elevacao', 'area', 'vendavel', 'descricao'];
    if (editaveis.every(c => !v(c))) return;
    const nome = v('nome');
    const torreTxt = v('torre');
    const pavTxt = v('pavimento');
    const identificacao = [torreTxt || 'Empreendimento', pavTxt || '—', nome || '—'];
    const erros: string[] = [];

    if (!nome) erros.push('Nome em branco.');
    const categoria = v('categoria') ? categoriaDe(v('categoria')) : undefined;
    if (!v('categoria')) erros.push('Categoria em branco.');
    else if (!categoria) erros.push(`Categoria "${v('categoria')}" não é ${ROTULOS_CATEGORIA.join(', ')}.`);
    const torre = torreTxt ? torrePorNome.get(chaveBusca(torreTxt)) : undefined;
    if (torreTxt && !torre) erros.push(`Torre "${torreTxt}" não existe no empreendimento.`);
    let floor: EmpreendimentoFloor | undefined;
    if (pavTxt) {
      if (!torreTxt) erros.push('Pavimento sem torre: informe a torre do pavimento.');
      else if (torre) {
        const achados = (pavimentosPorTorre[torre.id] ?? []).filter(f => chaveBusca(f.name) === chaveBusca(pavTxt));
        if (achados.length === 0) erros.push(`Pavimento "${pavTxt}" não existe na torre ${torre.name}.`);
        else if (achados.length > 1) erros.push(`Há ${achados.length} pavimentos "${pavTxt}" na torre ${torre.name}: renomeie um deles.`);
        else floor = achados[0];
      }
    }
    let area: number | undefined;
    if (v('area')) {
      const lido = lerNumero(v('area'));
      if (lido === false || lido === null) erros.push(`Área: "${v('area')}" não é número.`);
      else if (lido < 0) erros.push('Área: não pode ser negativa.');
      else area = lido;
    }
    let vendavel: boolean | undefined;
    if (v('vendavel')) {
      vendavel = SIM_NAO.get(chaveBusca(v('vendavel')));
      if (vendavel === undefined) erros.push(`Vendável: "${v('vendavel')}" não é Sim ou Não.`);
    }
    const elevacao = elevacaoDaPlanilha(v('elevacao'),
      torre && floor ? elevacaoDoAndar(pisosPorTorre.get(torre.id) ?? new Map(), floor.floor_number) : undefined);
    if (elevacao.erro) erros.push(elevacao.erro);
    const chave = nome ? chaveDa(torre?.id, floor?.id, nome) : '';
    if (chave && vistos.has(chave)) erros.push(`Área comum repetida na planilha (também na linha ${vistos.get(chave)}).`);

    if (erros.length || !categoria) {
      plano.push({ numero, identificacao, acao: 'erro', detalhe: erros.join(' ') });
      return;
    }
    vistos.set(chave, numero);

    const descricao = v('descricao') || undefined;
    const existente = existentes.get(chave);
    if (!existente) {
      const dados: EmpreendimentoCommonAreaInsert = {
        empreendimento_id: empreendimentoId, name: nome, category: categoria,
        tower_id: torre?.id ?? null, floor_id: floor?.id ?? null, floor: floor ? floor.floor_number : undefined,
        area, is_vendavel: vendavel ?? false, description: descricao, sort_order: areas.length + novas++,
        ...(elevacao.valor !== undefined ? { elevacao_m: elevacao.valor } : {}),
      };
      const total = floor && area !== undefined ? area * Math.max(1, floor.repeat_count || 1) : area;
      plano.push({ numero, identificacao, acao: 'nova', detalhe: `Área comum nova${total ? ` · ${fmtNumero(total)} m² no total` : ''}`, gravar: { tipo: 'criar', dados } });
      return;
    }
    const novos: EmpreendimentoCommonAreaUpdate = { category: categoria };
    if (area !== undefined) novos.area = area;
    if (vendavel !== undefined) novos.is_vendavel = vendavel;
    if (descricao !== undefined) novos.description = descricao;
    if (elevacao.valor !== undefined) novos.elevacao_m = elevacao.valor;
    const mudancas: EmpreendimentoCommonAreaUpdate = {};
    (Object.keys(novos) as (keyof EmpreendimentoCommonAreaUpdate)[]).forEach(k => {
      const atual = k === 'is_vendavel' ? !!existente.is_vendavel : existente[k as keyof EmpreendimentoCommonArea];
      if (!iguais(novos[k], atual)) (mudancas as Record<string, unknown>)[k] = novos[k];
    });
    if (!Object.keys(mudancas).length) {
      plano.push({ numero, identificacao, acao: 'sem-mudanca', detalhe: 'Igual ao cadastro' });
      return;
    }
    const txt = (k: keyof EmpreendimentoCommonAreaUpdate, x: unknown) => (k === 'elevacao_m' ? textoDaElevacaoGravada(x as number | null)
      : x === null || x === undefined || x === '' ? '—'
      : k === 'category' ? rotuloDaCategoria(String(x)) : typeof x === 'boolean' ? (x ? 'Sim' : 'Não') : typeof x === 'number' ? fmtNumero(x) : String(x));
    const detalhe = (Object.keys(mudancas) as (keyof EmpreendimentoCommonAreaUpdate)[])
      .map(k => `${ROTULO_COLUNA[k] ?? k} ${txt(k, k === 'is_vendavel' ? !!existente.is_vendavel : existente[k as keyof EmpreendimentoCommonArea])} → ${txt(k, mudancas[k])}`)
      .join('; ');
    plano.push({ numero, identificacao, acao: 'atualiza', detalhe, gravar: { tipo: 'atualizar', areaId: existente.id, dados: mudancas } });
  });

  return { plano };
}
