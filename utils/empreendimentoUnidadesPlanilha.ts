// utils/empreendimentoUnidadesPlanilha.ts — Unidades do empreendimento ⇄ planilha (regras puras)
//
// Plano: docs/planos/2026-11-28-planilha-unidades-e-areas-comuns.md. O arquivo .xlsx é de utils/planilhaXlsx.ts;
// a gravação é da tela (createUnit/updateUnit). Regras:
//   - uma linha por unidade, de TODAS as torres (coluna Torre); a unidade é reconhecida por (Torre, Unidade) sem
//     caixa/acento → atualiza; senão é nova. A torre precisa existir (não se cria torre por planilha);
//   - célula em branco NÃO apaga; importar nunca exclui;
//   - Andar → pavimento do cadastro da torre (andaresDoCadastro), como o campo Pavimento do formulário: grava andar,
//     tipo e vínculo (`floor_id`); andar fora do cadastro grava só o número, sem vínculo;
//   - área privativa/comum mudando recalcula a área total (privativa + comum), como o formulário;
//   - Elevação (29/11/2026): sai a que vale (digitada ou a do pavimento); igual à do pavimento grava null (segue o
//     pavimento), outra grava como digitada (`elevacaoDaPlanilha`);
//   - Pavimento, Área total e os status são só informativos: saem na exportação e a importação ignora.
import type {
  EmpreendimentoFloor, EmpreendimentoUnit, EmpreendimentoUnitInsert, EmpreendimentoUnitUpdate,
  UnitPositionType, UnitSunOrientation, UnitViewType,
} from '../types/empreendimento';
import { POSITION_LABEL, RENTAL_STATUS_LABEL, SUN_LABEL, UNIT_STATUS_LABEL, VIEW_LABEL } from './empreendimentoComercial';
import { andaresDoCadastro, type TorreParaEstrutura } from './blueprintEstruturaDaTorre';
import { elevacaoDaPlanilha, elevacaoDoAndar, elevacaoEfetiva, pisosDaTorre, textoDaElevacaoGravada } from './empreendimentoElevacao';
import { chaveBusca } from './catalogoNome';
import type { ColunaPlanilha } from './planilhaXlsx';
import { lerNumero } from './planilhaXlsx';
import { fmtNumero, mapaDeEnum, mapearCabecalho, numeroParaPlanilha, type LinhaPlanejada } from './planilhaImportacao';

export const ABA_UNIDADES = 'Unidades';

type Campo =
  | 'torre' | 'unidade' | 'andar' | 'pavimento' | 'elevacao' | 'tipologia' | 'privativa' | 'comum' | 'total'
  | 'dormitorios' | 'banheiros' | 'suites' | 'vagas' | 'posicao' | 'vista' | 'orientacao' | 'preco' | 'aluguel'
  | 'status' | 'statusLocacao';

export const COLUNAS_UNIDADES: (ColunaPlanilha & { campo: Campo })[] = [
  { campo: 'torre', titulo: 'Torre *', largura: 16 },
  { campo: 'unidade', titulo: 'Unidade *', largura: 14 },
  { campo: 'andar', titulo: 'Andar', largura: 9 },
  { campo: 'pavimento', titulo: 'Pavimento', largura: 20, informativa: true },
  { campo: 'elevacao', titulo: 'Elevação (m)', largura: 13 },
  { campo: 'tipologia', titulo: 'Tipologia', largura: 16 },
  { campo: 'privativa', titulo: 'Área privativa (m²)', largura: 18 },
  { campo: 'comum', titulo: 'Área comum (m²)', largura: 17 },
  { campo: 'total', titulo: 'Área total (m²)', largura: 16, informativa: true },
  { campo: 'dormitorios', titulo: 'Dormitórios', largura: 12 },
  { campo: 'banheiros', titulo: 'Banheiros', largura: 11 },
  { campo: 'suites', titulo: 'Suítes', largura: 9 },
  { campo: 'vagas', titulo: 'Vagas', largura: 9 },
  { campo: 'posicao', titulo: 'Posição', largura: 11, opcoes: Object.values(POSITION_LABEL) },
  { campo: 'vista', titulo: 'Vista', largura: 11, opcoes: Object.values(VIEW_LABEL) },
  { campo: 'orientacao', titulo: 'Orientação solar', largura: 16, opcoes: Object.values(SUN_LABEL) },
  { campo: 'preco', titulo: 'Preço de venda (R$)', largura: 18 },
  { campo: 'aluguel', titulo: 'Aluguel (R$)', largura: 14 },
  { campo: 'status', titulo: 'Status de venda', largura: 15, informativa: true },
  { campo: 'statusLocacao', titulo: 'Status de locação', largura: 16, informativa: true },
];

const APELIDOS: Record<Campo, string[]> = {
  torre: ['torre', 'bloco', 'torre/bloco'],
  unidade: ['unidade', 'numero', 'nº', 'n', 'apartamento', 'apto', 'identificacao'],
  andar: ['andar', 'pavimento (andar)', 'piso'],
  pavimento: ['pavimento'],
  elevacao: ['elevacao (m)', 'elevacao', 'cota', 'nivel'],
  tipologia: ['tipologia', 'tipo'],
  privativa: ['area privativa (m²)', 'area privativa', 'privativa', 'area privativa (m2)', 'privativa m²', 'privativa (m²)'],
  comum: ['area comum (m²)', 'area comum', 'comum', 'area comum (m2)', 'comum m²', 'comum (m²)'],
  total: ['area total (m²)', 'area total', 'total'],
  dormitorios: ['dormitorios', 'quartos', 'dorms'],
  banheiros: ['banheiros', 'wc'],
  suites: ['suites'],
  vagas: ['vagas', 'vagas de garagem', 'garagem'],
  posicao: ['posicao'],
  vista: ['vista'],
  orientacao: ['orientacao solar', 'orientacao', 'sol'],
  preco: ['preco de venda (r$)', 'preco de venda', 'preco', 'valor', 'preco (r$)'],
  aluguel: ['aluguel (r$)', 'aluguel', 'aluguel-alvo', 'preco de locacao', 'locacao'],
  status: ['status de venda', 'status'],
  statusLocacao: ['status de locacao'],
};

const OBRIGATORIOS = [{ campo: 'torre' as const, titulo: 'Torre' }, { campo: 'unidade' as const, titulo: 'Unidade' }];

const posicaoDe = mapaDeEnum<UnitPositionType>(POSITION_LABEL);
const vistaDe = mapaDeEnum<UnitViewType>(VIEW_LABEL);
const orientacaoDe = mapaDeEnum<UnitSunOrientation>(SUN_LABEL);

export const INSTRUCOES_UNIDADES = [
  'Como preencher — Empreendimento › Torres & Unidades › Unidades',
  '',
  '• Uma linha por unidade, de todas as torres. Torre e Unidade são obrigatórias.',
  '• A torre precisa existir no empreendimento (crie em Torres & Unidades › Torres). A planilha não cria torre.',
  '• Unidade que já existe na torre é reconhecida pelo número, ignorando maiúsculas e acentos — a linha ATUALIZA em vez de duplicar.',
  '• Célula em branco não apaga nada: só o que estiver preenchido é gravado. A importação nunca exclui unidade.',
  '• Andar: número do andar (0 = térreo, negativo = subsolo). Se a torre tem cadastro de pavimentos, a unidade fica ligada ao pavimento desse andar.',
  '• Elevação (m): sai a que vale para a unidade. Igual à do pavimento = segue o pavimento (muda junto se ele mudar); outro valor fica digitado na unidade.',
  '• Áreas em m² e preços em R$, com vírgula ou ponto decimal. A área total é recalculada (privativa + comum).',
  `• Posição: ${Object.values(POSITION_LABEL).join(', ')}. Vista: ${Object.values(VIEW_LABEL).join(', ')}. Orientação solar: ${Object.values(SUN_LABEL).join(', ')}.`,
  '• Colunas em cinza (Pavimento, Área total, Status de venda e de locação) são só informativas: a importação as ignora.',
  '• Antes de gravar, o sistema mostra o que cada linha vai fazer (nova, atualiza, sem mudança ou erro).',
];

/** Linhas da exportação (todas as torres, na ordem das torres e das unidades). */
export function linhasDaExportacaoDeUnidades(
  torres: readonly TorreParaEstrutura[],
  unidadesPorTorre: Readonly<Record<string, readonly EmpreendimentoUnit[] | undefined>>,
  pavimentosPorTorre: Readonly<Record<string, readonly EmpreendimentoFloor[] | undefined>>,
): Record<Campo, string | number>[] {
  return torres.flatMap(t => {
    const nomeDoAndar = new Map(andaresDoCadastro(pavimentosPorTorre[t.id] ?? []).map(a => [a.numero, a.nome] as const));
    const pisos = pisosDaTorre({ ...t, units: [...(unidadesPorTorre[t.id] ?? [])] }, [...(pavimentosPorTorre[t.id] ?? [])]);
    return (unidadesPorTorre[t.id] ?? []).map(u => ({
      torre: t.name,
      unidade: u.name,
      andar: numeroParaPlanilha(u.floor),
      pavimento: u.floor != null ? nomeDoAndar.get(u.floor) ?? '' : '',
      elevacao: numeroParaPlanilha(elevacaoEfetiva(u.elevacao_m, pisos, u.floor)?.m),
      tipologia: u.typology ?? '',
      privativa: numeroParaPlanilha(u.private_area),
      comum: numeroParaPlanilha(u.common_area),
      total: numeroParaPlanilha(u.total_area),
      dormitorios: numeroParaPlanilha(u.bedrooms),
      banheiros: numeroParaPlanilha(u.bathrooms),
      suites: numeroParaPlanilha(u.suites),
      vagas: numeroParaPlanilha(u.parking_spaces),
      posicao: u.position_type ? POSITION_LABEL[u.position_type] : '',
      vista: u.view_type ? VIEW_LABEL[u.view_type] : '',
      orientacao: u.sun_orientation ? SUN_LABEL[u.sun_orientation] : '',
      preco: numeroParaPlanilha(u.price),
      aluguel: numeroParaPlanilha(u.rental_price),
      status: u.status ? UNIT_STATUS_LABEL[u.status] ?? u.status : '',
      statusLocacao: u.rental_status ? RENTAL_STATUS_LABEL[u.rental_status] ?? u.rental_status : '',
    }));
  });
}

export type GravacaoDeUnidade =
  | { tipo: 'criar'; dados: EmpreendimentoUnitInsert }
  | { tipo: 'atualizar'; unitId: string; dados: EmpreendimentoUnitUpdate };

type CampoNumerico = 'floor' | 'private_area' | 'common_area' | 'bedrooms' | 'bathrooms' | 'suites' | 'parking_spaces' | 'price' | 'rental_price';
const NUMERICOS: { campo: Campo; coluna: CampoNumerico; rotulo: string; inteiro?: boolean; negativo?: boolean }[] = [
  { campo: 'andar', coluna: 'floor', rotulo: 'Andar', inteiro: true, negativo: true },
  { campo: 'privativa', coluna: 'private_area', rotulo: 'Área privativa' },
  { campo: 'comum', coluna: 'common_area', rotulo: 'Área comum' },
  { campo: 'dormitorios', coluna: 'bedrooms', rotulo: 'Dormitórios', inteiro: true },
  { campo: 'banheiros', coluna: 'bathrooms', rotulo: 'Banheiros', inteiro: true },
  { campo: 'suites', coluna: 'suites', rotulo: 'Suítes', inteiro: true },
  { campo: 'vagas', coluna: 'parking_spaces', rotulo: 'Vagas', inteiro: true },
  { campo: 'preco', coluna: 'price', rotulo: 'Preço de venda' },
  { campo: 'aluguel', coluna: 'rental_price', rotulo: 'Aluguel' },
];

const ROTULO_COLUNA: Partial<Record<keyof EmpreendimentoUnitUpdate, string>> = {
  floor: 'Andar', floor_id: 'Pavimento', floor_tipo: 'Tipo do pavimento', typology: 'Tipologia', private_area: 'Área privativa',
  common_area: 'Área comum', total_area: 'Área total', bedrooms: 'Dormitórios', bathrooms: 'Banheiros', suites: 'Suítes',
  parking_spaces: 'Vagas', position_type: 'Posição', view_type: 'Vista', sun_orientation: 'Orientação solar',
  price: 'Preço de venda', rental_price: 'Aluguel', elevacao_m: 'Elevação',
};

const iguais = (a: unknown, b: unknown) => (a ?? null) === (b ?? null)
  || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 0.005);

/**
 * O que cada linha da planilha vai fazer. `linhas[0]` é o cabeçalho; as linhas vazias saem fora.
 * Erro de cabeçalho volta em `erro` (nada é planejado).
 */
export function planejarUnidades(params: {
  linhas: string[][];
  /** Com os campos da torre (pé-direito, térreo): a elevação do pavimento sai da mesma conta da tela. */
  torres: readonly TorreParaEstrutura[];
  unidadesPorTorre: Readonly<Record<string, readonly EmpreendimentoUnit[] | undefined>>;
  pavimentosPorTorre: Readonly<Record<string, readonly EmpreendimentoFloor[] | undefined>>;
}): { plano: LinhaPlanejada<GravacaoDeUnidade>[]; erro?: string } {
  const { linhas, torres, unidadesPorTorre, pavimentosPorTorre } = params;
  const { indices, erro } = mapearCabecalho<Campo>(linhas[0] ?? [], APELIDOS, OBRIGATORIOS);
  if (erro) return { plano: [], erro };

  const torrePorNome = new Map(torres.map(t => [chaveBusca(t.name), t] as const));
  const pisosPorTorre = new Map(torres.map(t => [t.id, pisosDaTorre({ ...t, units: [...(unidadesPorTorre[t.id] ?? [])] }, [...(pavimentosPorTorre[t.id] ?? [])])] as const));
  const andaresPorTorre = new Map(torres.map(t => [t.id, new Map(andaresDoCadastro(pavimentosPorTorre[t.id] ?? []).map(a => [a.numero, a] as const))] as const));
  const vistos = new Map<string, number>();
  const novasPorTorre = new Map<string, number>();
  const plano: LinhaPlanejada<GravacaoDeUnidade>[] = [];

  linhas.slice(1).forEach((celulas, i) => {
    const numero = i + 2;
    if (!celulas.length) return;
    const v = (c: Campo) => (indices[c] === undefined ? '' : String(celulas[indices[c]!] ?? '').replace(/\s+/g, ' ').trim());
    const torreTxt = v('torre');
    const unidadeTxt = v('unidade');
    const editaveis: Campo[] = ['torre', 'unidade', 'andar', 'elevacao', 'tipologia', 'privativa', 'comum', 'dormitorios', 'banheiros', 'suites', 'vagas', 'posicao', 'vista', 'orientacao', 'preco', 'aluguel'];
    if (editaveis.every(c => !v(c))) return;   // só colunas informativas: ignora
    const identificacao = [torreTxt || '—', unidadeTxt || '—'];
    const erros: string[] = [];
    const avisos: string[] = [];

    if (!torreTxt) erros.push('Torre em branco.');
    if (!unidadeTxt) erros.push('Unidade em branco.');
    const torre = torreTxt ? torrePorNome.get(chaveBusca(torreTxt)) : undefined;
    if (torreTxt && !torre) erros.push(`Torre "${torreTxt}" não existe no empreendimento — crie em Torres & Unidades › Torres.`);
    const chave = torre && unidadeTxt ? `${torre.id}|${chaveBusca(unidadeTxt)}` : '';
    if (chave && vistos.has(chave)) erros.push(`Unidade repetida na planilha (também na linha ${vistos.get(chave)}).`);

    // Valores preenchidos (undefined = não mexer).
    const novos: EmpreendimentoUnitUpdate = {};
    for (const n of NUMERICOS) {
      const txt = v(n.campo);
      if (!txt) continue;
      const lido = lerNumero(txt);
      if (lido === false || lido === null) { erros.push(`${n.rotulo}: "${txt}" não é número.`); continue; }
      if (n.inteiro && !Number.isInteger(lido)) { erros.push(`${n.rotulo}: use número inteiro.`); continue; }
      if (!n.negativo && lido < 0) { erros.push(`${n.rotulo}: não pode ser negativo.`); continue; }
      (novos as Record<string, number>)[n.coluna] = lido;
    }
    if (v('tipologia')) novos.typology = v('tipologia');
    const enumDe = <E,>(campo: Campo, rotulo: string, ler: (t: string) => E | undefined, aceitos: string[]) => {
      const txt = v(campo);
      if (!txt) return undefined;
      const e = ler(txt);
      if (e === undefined) erros.push(`${rotulo}: "${txt}" não é ${aceitos.join(', ')}.`);
      return e;
    };
    const posicao = enumDe('posicao', 'Posição', posicaoDe, Object.values(POSITION_LABEL));
    const vista = enumDe('vista', 'Vista', vistaDe, Object.values(VIEW_LABEL));
    const orientacao = enumDe('orientacao', 'Orientação solar', orientacaoDe, Object.values(SUN_LABEL));
    if (posicao) novos.position_type = posicao;
    if (vista) novos.view_type = vista;
    if (orientacao) novos.sun_orientation = orientacao;

    if (erros.length || !torre) {
      plano.push({ numero, identificacao, acao: 'erro', detalhe: erros.join(' ') });
      return;
    }
    vistos.set(chave, numero);

    const existente = (unidadesPorTorre[torre.id] ?? []).find(u => chaveBusca(u.name) === chaveBusca(unidadeTxt));

    // Elevação: comparada com a do pavimento do andar que a unidade vai ter (o da planilha, senão o atual).
    const andarFinal = novos.floor ?? existente?.floor;
    const elevacao = elevacaoDaPlanilha(v('elevacao'), elevacaoDoAndar(pisosPorTorre.get(torre.id) ?? new Map(), andarFinal));
    if (elevacao.erro) {
      plano.push({ numero, identificacao, acao: 'erro', detalhe: elevacao.erro });
      return;
    }
    if (elevacao.valor !== undefined) novos.elevacao_m = elevacao.valor;

    // Andar → pavimento do cadastro, só quando o andar MUDA (ou a unidade é nova): unidade que segue no mesmo
    // andar mantém o vínculo que tem — reimportar a própria exportação não pode "religar" o pavimento.
    if (novos.floor !== undefined && existente && iguais(novos.floor, existente.floor)) delete novos.floor;
    if (novos.floor !== undefined) {
      const andar = andaresPorTorre.get(torre.id)?.get(novos.floor);
      if (andar) { novos.floor_id = andar.floorId; novos.floor_tipo = andar.tipo; }
      else {
        novos.floor_id = null;
        if ((pavimentosPorTorre[torre.id] ?? []).length) avisos.push(`andar ${novos.floor} fora do cadastro de pavimentos (fica sem vínculo)`);
      }
    }

    if (!existente) {
      const sort = (unidadesPorTorre[torre.id] ?? []).length + (novasPorTorre.get(torre.id) ?? 0);
      novasPorTorre.set(torre.id, (novasPorTorre.get(torre.id) ?? 0) + 1);
      const dados: EmpreendimentoUnitInsert = {
        tower_id: torre.id, name: unidadeTxt, ...novos,
        total_area: novos.private_area !== undefined || novos.common_area !== undefined ? (novos.private_area ?? 0) + (novos.common_area ?? 0) : undefined,
        status: 'DISPONIVEL', rental_status: 'DISPONIVEL', is_vendavel: true, sort_order: sort,
      } as EmpreendimentoUnitInsert;
      plano.push({ numero, identificacao, acao: 'nova', detalhe: ['Unidade nova', ...avisos].join(' · '), gravar: { tipo: 'criar', dados } });
      return;
    }

    if (novos.private_area !== undefined || novos.common_area !== undefined) {
      novos.total_area = Math.round(((novos.private_area ?? existente.private_area ?? 0) + (novos.common_area ?? existente.common_area ?? 0)) * 100) / 100;
    }
    const mudancas: EmpreendimentoUnitUpdate = {};
    (Object.keys(novos) as (keyof EmpreendimentoUnitUpdate)[]).forEach(k => {
      if (!iguais(novos[k], existente[k as keyof EmpreendimentoUnit])) (mudancas as Record<string, unknown>)[k] = novos[k];
    });
    const quais = (Object.keys(mudancas) as (keyof EmpreendimentoUnitUpdate)[])
      .filter(k => k !== 'floor_id' && k !== 'floor_tipo' && k !== 'total_area')
      .map(k => {
        const de = existente[k as keyof EmpreendimentoUnit];
        const para = mudancas[k];
        const txt = (x: unknown) => (k === 'elevacao_m' ? textoDaElevacaoGravada(x as number | null)
          : x === null || x === undefined || x === '' ? '—' : typeof x === 'number' ? fmtNumero(x) : String(x));
        return `${ROTULO_COLUNA[k] ?? k} ${txt(de)} → ${txt(para)}`;
      });
    if (!Object.keys(mudancas).length) {
      plano.push({ numero, identificacao, acao: 'sem-mudanca', detalhe: 'Igual ao cadastro' });
      return;
    }
    plano.push({
      numero, identificacao, acao: 'atualiza',
      detalhe: [quais.join('; '), ...avisos].filter(Boolean).join(' · '),
      gravar: { tipo: 'atualizar', unitId: existente.id, dados: mudancas },
    });
  });

  return { plano };
}
