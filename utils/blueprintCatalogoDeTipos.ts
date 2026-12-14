// utils/blueprintCatalogoDeTipos.ts
//
// CATÁLOGO DE TIPOS DA ORGANIZAÇÃO (20/09/2026, backlog P2 — P2.3).
//
// Os tipos de elemento são da ORGANIZAÇÃO desde a E1.1 (`blueprint_element_types`),
// mas só nasciam inline, do "salvar tipo" no painel da peça — não havia onde
// vê-los todos, renomear, desativar, saber quantas peças do desenho têm cada
// assinatura, semear os padrões nem levar o catálogo de uma organização para
// outra. Isto aqui é a parte pura dessa tela: as sementes (o "type catalog"
// do Revit: tipos prontos por família), o que falta semear, os usos por
// assinatura e o agrupamento por família. Nada aqui vai ao banco.
//
// O tipo continua MOLDE: a peça carrega o valor copiado, e "N peças com esta
// assinatura" é o único vínculo — apagar um tipo não mexe em planta nenhuma.

import { CATALOGO_DE_COMPONENTES, TIPOS_DE_COMPONENTE, ehConjunto, type BlueprintModel } from './blueprintKernel';
import { pecasPadrao } from './blueprintGuardaCorpoPecas';
import {
  ROTULO_DA_FAMILIA_DE_TIPO,
  assinaturaDoTipo,
  propriedadesDaEscada,
  propriedadesDaEstrutura,
  propriedadesDaVaga,
  propriedadesDoComponente,
  propriedadesDoGuardaCorpo,
  propriedadesDoMuro,
  propriedadesDoTelhado,
  propriedadesDoTerminal,
  type FamiliaDeTipo,
  type PropriedadesDoTipo,
} from './blueprintTipos';
import { SEMENTES_DE_COMPOSICAO } from './blueprintSementesDeComposicao';

/** O mínimo de um tipo para este módulo: o que a tela lista e compara. */
export interface TipoDoCatalogo {
  id: string;
  organizationId: string;
  familia: FamiliaDeTipo;
  nome: string;
  propriedades: PropriedadesDoTipo;
  active: boolean;
}

export interface SementeDeTipo {
  nome: string;
  propriedades: PropriedadesDoTipo;
}

/**
 * Os tipos PADRÃO — medidas usuais de pré-projeto residencial, não norma:
 * pilares e vigas de concreto correntes (NBR 6118 pede pilar ≥ 19 cm de lado,
 * 14 com majoração — os dois estão aqui), laje de 12, fundação rasa; pontos
 * elétricos da NBR 5410 nas cotas usuais; escada e rampa de referência;
 * telhado cerâmico a 30 %. Quem tem outro padrão renomeia, desativa ou
 * salva o seu pelo painel da peça.
 */
export const SEMENTES_DE_TIPOS: readonly SementeDeTipo[] = [
  { nome: 'Pilar 14×30', propriedades: { familia: 'ESTRUTURA', kind: 'PILAR', larguraMm: 140, profundidadeMm: 300, alturaMm: 2800, baseMm: 0, circular: false } },
  { nome: 'Pilar 19×40', propriedades: { familia: 'ESTRUTURA', kind: 'PILAR', larguraMm: 190, profundidadeMm: 400, alturaMm: 2800, baseMm: 0, circular: false } },
  { nome: 'Pilar 20×40', propriedades: { familia: 'ESTRUTURA', kind: 'PILAR', larguraMm: 200, profundidadeMm: 400, alturaMm: 2800, baseMm: 0, circular: false } },
  { nome: 'Pilar 25×50', propriedades: { familia: 'ESTRUTURA', kind: 'PILAR', larguraMm: 250, profundidadeMm: 500, alturaMm: 2800, baseMm: 0, circular: false } },
  { nome: 'Pilar circular Ø30', propriedades: { familia: 'ESTRUTURA', kind: 'PILAR', larguraMm: 300, profundidadeMm: 300, alturaMm: 2800, baseMm: 0, circular: true } },
  { nome: 'Viga 14×40', propriedades: { familia: 'ESTRUTURA', kind: 'VIGA', larguraMm: 140, profundidadeMm: 400, alturaMm: 400, baseMm: 2400, circular: false } },
  { nome: 'Viga 19×50', propriedades: { familia: 'ESTRUTURA', kind: 'VIGA', larguraMm: 190, profundidadeMm: 500, alturaMm: 500, baseMm: 2300, circular: false } },
  { nome: 'Laje maciça 12', propriedades: { familia: 'ESTRUTURA', kind: 'LAJE', larguraMm: 120, profundidadeMm: 120, alturaMm: 120, baseMm: 2800, circular: false } },
  { nome: 'Viga baldrame 20×40', propriedades: { familia: 'ESTRUTURA', kind: 'VIGA_FUNDACAO', larguraMm: 200, profundidadeMm: 400, alturaMm: 400, baseMm: -400, circular: false } },
  { nome: 'Estaca Ø30 · 6 m', propriedades: { familia: 'ESTRUTURA', kind: 'ESTACA', larguraMm: 300, profundidadeMm: 300, alturaMm: 6000, baseMm: -6400, circular: true } },
  { nome: 'TUG 100 VA a 30 cm', propriedades: { familia: 'TERMINAL', disciplina: 'ELETRICA', tipo: 'Tomada baixa', cotaMm: 300, tipoEletrico: 'TUG', potenciaW: 100 } },
  { nome: 'TUG 100 VA a 110 cm', propriedades: { familia: 'TERMINAL', disciplina: 'ELETRICA', tipo: 'Tomada média', cotaMm: 1100, tipoEletrico: 'TUG', potenciaW: 100 } },
  { nome: 'TUE 600 VA a 220 cm', propriedades: { familia: 'TERMINAL', disciplina: 'ELETRICA', tipo: 'Tomada de uso específico', cotaMm: 2200, tipoEletrico: 'TUE', potenciaW: 600 } },
  { nome: 'Luz de teto 100 VA', propriedades: { familia: 'TERMINAL', disciplina: 'ELETRICA', tipo: 'Luz de teto', cotaMm: 2800, tipoEletrico: 'ILUMINACAO_TETO', potenciaW: 100 } },
  { nome: 'Escada 1,20 m · espelho 17,5', propriedades: { familia: 'ESCADA', tipo: 'ESCADA', larguraMm: 1200, alvoEspelhoMm: 175 } },
  { nome: 'Rampa 1,20 m (NBR 9050)', propriedades: { familia: 'ESCADA', tipo: 'RAMPA', larguraMm: 1200, alvoEspelhoMm: 175 } },
  // CLIMATIZAÇÃO E4.1 (04/10/2026): as capacidades comerciais de split hi-wall — o
  // CATÁLOGO que a seleção automática consulta. A potência elétrica é a típica de
  // placa (HIPÓTESE, CONFERIR com o fabricante); quem tem o modelo real salva o seu.
  ...([
    [9000, 850],
    [12000, 1100],
    [18000, 1700],
    [24000, 2300],
    [30000, 2900],
    [36000, 3500],
    [48000, 4700],
    [60000, 5900],
  ] as const).map(([btu, va]) => ({
    nome: `Split hi-wall ${btu.toLocaleString('pt-BR')} BTU/h`,
    propriedades: { familia: 'TERMINAL', disciplina: 'FRIGORIGENA', tipo: `Split hi-wall ${btu.toLocaleString('pt-BR')} BTU/h`, cotaMm: 2200, tipoHidraulico: 'EVAPORADORA_HI_WALL', capacidadeBtuH: btu, potenciaW: va, larguraMm: 900, profundidadeMm: 220, alturaMm: 300 } as PropriedadesDoTipo,
  })),
  { nome: 'Telhado cerâmico 30 %', propriedades: { familia: 'TELHADO', inclinacaoPct: 30, baseMm: 2800, espessuraMm: 150 } },
  { nome: 'Telhado fibrocimento 10 %', propriedades: { familia: 'TELHADO', inclinacaoPct: 10, baseMm: 2800, espessuraMm: 100 } },
  // MODELOS DE COMPONENTES (09/12/2026): guarda-corpo pela NBR 14718 (1,10 m), muro de divisa usual e as vagas do
  // kernel (`DIMENSAO_DA_VAGA`). Quem tem outro padrão cria o seu na tela Modelos de componentes.
  // Guarda-corpo por peças (10/12/2026): as sementes já vêm detalhadas (organização que já as tem não muda).
  { nome: 'Guarda-corpo metálico 1,10 m', propriedades: { familia: 'GUARDA_CORPO', tipo: 'GUARDA_CORPO', material: 'METALICO', alturaMm: 1100, espessuraMm: 50, itemCode: '', descricao: '', pecas: pecasPadrao('GUARDA_CORPO', 'METALICO', 1100, 50) } },
  { nome: 'Guarda-corpo de vidro 1,10 m', propriedades: { familia: 'GUARDA_CORPO', tipo: 'GUARDA_CORPO', material: 'VIDRO', alturaMm: 1100, espessuraMm: 50, itemCode: '', descricao: '', pecas: pecasPadrao('GUARDA_CORPO', 'VIDRO', 1100, 50) } },
  { nome: 'Muro de alvenaria 2,00 m · 15 cm', propriedades: { familia: 'MURO', tipo: 'ALVENARIA', alturaMm: 2000, espessuraMm: 150 } },
  { nome: 'Vaga comum 2,50 × 5,00 m', propriedades: { familia: 'VAGA', tipo: 'COMUM', larguraMm: 2500, comprimentoMm: 5000 } },
  { nome: 'Vaga PCD 3,70 × 5,00 m', propriedades: { familia: 'VAGA', tipo: 'PCD', larguraMm: 3700, comprimentoMm: 5000 } },
  { nome: 'Vaga de moto 1,00 × 2,00 m', propriedades: { familia: 'VAGA', tipo: 'MOTO', larguraMm: 1000, comprimentoMm: 2000 } },
  // MÓVEIS E LOUÇAS (frente 3c, 11/12/2026): um modelo por tipo do catálogo, com o rótulo e as medidas dele ("Vaso
  // sanitário 40×65"). Conjunto (agrupa os filhos) e Outro (genérico — o usuário dá o nome) não têm semente.
  ...TIPOS_DE_COMPONENTE.filter((t) => !ehConjunto(t) && t !== 'OUTRO').map((tipoId): SementeDeTipo => {
    const f = CATALOGO_DE_COMPONENTES[tipoId];
    return {
      nome: `${f.rotulo} ${Math.round(f.larguraMm / 10)}×${Math.round(f.profundidadeMm / 10)}`,
      propriedades: { familia: 'COMPONENTE', tipoId, familiaDoComponente: f.familia, larguraMm: f.larguraMm, profundidadeMm: f.profundidadeMm, alturaMm: f.alturaMm, ...(f.cotaMm ? { cotaMm: f.cotaMm } : {}) },
    };
  }),
  // MODELOS DE COMPOSIÇÃO (13/12/2026): paredes, pisos, forros, revestimentos, estrutura com material e coberturas —
  // no fim, para a ordem das sementes de antes não mudar.
  ...SEMENTES_DE_COMPOSICAO,
];

const chaveDe = (familia: FamiliaDeTipo, nome: string) => `${familia}::${nome.trim().toLowerCase()}`;

/** As sementes que a organização ainda não tem (por família + nome, sem distinguir maiúsculas). */
export function faltamSementes(tipos: readonly Pick<TipoDoCatalogo, 'familia' | 'nome'>[]): SementeDeTipo[] {
  const existentes = new Set(tipos.map((t) => chaveDe(t.familia, t.nome)));
  return SEMENTES_DE_TIPOS.filter((s) => !existentes.has(chaveDe(s.propriedades.familia, s.nome)));
}

/**
 * Quantas peças do desenho têm cada ASSINATURA — o vínculo que existe entre
 * tipo e instância. Estrutura, ponto, escada, telhado e componente; piso e
 * forro (por ambiente) ficam com o painel de acabamentos.
 */
export function usosPorAssinatura(model: BlueprintModel): Map<string, number> {
  const mapa = new Map<string, number>();
  const somar = (p: PropriedadesDoTipo) => {
    const a = assinaturaDoTipo(p);
    mapa.set(a, (mapa.get(a) ?? 0) + 1);
  };
  for (const s of model.structures) somar(propriedadesDaEstrutura(s));
  for (const t of model.terminais ?? []) somar(propriedadesDoTerminal(t));
  for (const e of model.stairs ?? []) somar(propriedadesDaEscada(e));
  for (const a of model.roofs ?? []) somar(propriedadesDoTelhado(a));
  for (const c of model.componentes ?? []) somar(propriedadesDoComponente(c));
  for (const g of model.guardaCorpos ?? []) somar(propriedadesDoGuardaCorpo(g));
  for (const mu of model.muros ?? []) somar(propriedadesDoMuro(mu));
  for (const v of model.vagas ?? []) somar(propriedadesDaVaga(v));
  return mapa;
}

/** Quantas peças do desenho são deste tipo (mesma assinatura). */
export function usosDoTipo(tipo: Pick<TipoDoCatalogo, 'propriedades'>, usos: ReadonlyMap<string, number>): number {
  return usos.get(assinaturaDoTipo(tipo.propriedades)) ?? 0;
}

export interface GrupoDeTipos {
  familia: FamiliaDeTipo;
  rotulo: string;
  tipos: TipoDoCatalogo[];
}

/** Os tipos por família, na ordem das famílias do kernel, só as que têm tipo. */
export function agruparPorFamilia(tipos: readonly TipoDoCatalogo[]): GrupoDeTipos[] {
  const ordem = Object.keys(ROTULO_DA_FAMILIA_DE_TIPO) as FamiliaDeTipo[];
  return ordem
    .map((familia) => ({ familia, rotulo: ROTULO_DA_FAMILIA_DE_TIPO[familia], tipos: tipos.filter((t) => t.familia === familia).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')) }))
    .filter((g) => g.tipos.length > 0);
}

export function validarNomeDeTipo(nome: string, outros: readonly Pick<TipoDoCatalogo, 'familia' | 'nome' | 'id'>[], familia: FamiliaDeTipo, idAtual: string | null): string | null {
  const n = nome.trim();
  if (n.length < 2) return 'Nome com pelo menos 2 caracteres.';
  if (n.length > 80) return 'Nome maior que 80 caracteres.';
  if (outros.some((o) => o.id !== idAtual && o.familia === familia && o.nome.trim().toLowerCase() === n.toLowerCase())) return 'Já existe um tipo desta família com este nome.';
  return null;
}

/** O que copiar para outra organização: os ativos, sem id — o destino recebe (família, nome, propriedades). */
export function paraCopiar(tipos: readonly TipoDoCatalogo[]): SementeDeTipo[] {
  return tipos.filter((t) => t.active).map((t) => ({ nome: t.nome, propriedades: t.propriedades }));
}

// ─── F15 (10/10/2026): EDITAR as propriedades numéricas de um tipo ───────────

/** O rótulo de cada propriedade numérica conhecida; a desconhecida aparece pela chave. */
const ROTULO_DA_PROPRIEDADE: Record<string, string> = {
  capacidadeBtuH: 'Capacidade (BTU/h)',
  potenciaW: 'Potência (W)',
  vazaoM3h: 'Vazão (m³/h)',
  larguraMm: 'Largura (mm)',
  profundidadeMm: 'Profundidade (mm)',
  alturaMm: 'Altura (mm)',
  cotaMm: 'Cota (mm)',
  baseMm: 'Base (mm)',
  diametroMm: 'Diâmetro (mm)',
  volumeL: 'Volume (L)',
  espessuraMm: 'Espessura (mm)',
};

export interface CampoDoTipo {
  chave: string;
  rotulo: string;
  valor: number;
}

/**
 * F15: os campos NUMÉRICOS de primeiro nível do tipo — o que a tela deixa editar.
 * Texto, família e listas (camadas, pontos) ficam de fora: mudá-los muda o que o
 * tipo É, e isso é outro tipo (salvar de uma peça).
 */
export function camposEditaveisDoTipo(p: PropriedadesDoTipo): CampoDoTipo[] {
  return Object.entries(p as unknown as Record<string, unknown>)
    .filter(([, v]) => typeof v === 'number' && Number.isFinite(v))
    .map(([chave, v]) => ({ chave, rotulo: ROTULO_DA_PROPRIEDADE[chave] ?? chave, valor: v as number }))
    .sort((a, b) => a.rotulo.localeCompare(b.rotulo, 'pt-BR'));
}

/**
 * F15: as propriedades com os valores editados — ou o motivo de recusar (número
 * inválido ou negativo). Só as chaves que já eram numéricas mudam.
 */
export function aplicarCamposAoTipo(p: PropriedadesDoTipo, valores: Readonly<Record<string, string>>): { propriedades: PropriedadesDoTipo } | { erro: string } {
  const atual = p as unknown as Record<string, unknown>;
  const nova: Record<string, unknown> = { ...atual };
  for (const [chave, texto] of Object.entries(valores)) {
    if (typeof atual[chave] !== 'number') continue;
    const v = Number(String(texto).replace(',', '.'));
    const rotulo = ROTULO_DA_PROPRIEDADE[chave] ?? chave;
    if (String(texto).trim() === '' || !Number.isFinite(v)) return { erro: `${rotulo}: informe um número.` };
    if (v < 0) return { erro: `${rotulo}: não pode ser negativo.` };
    nova[chave] = v;
  }
  return { propriedades: nova as unknown as PropriedadesDoTipo };
}
