/**
 * BIBLIOTECA DE MATERIAIS (19/09/2026, roadmap E7.4) — a parte PURA.
 *
 * ─── O QUE É UM MATERIAL, E O QUE ELE NÃO É ─────────────────────────────────
 *
 * Um material é uma LINHA da organização: código, nome, unidade, custo,
 * fabricante, densidade, condutividade, cor, função e espessura usuais. O
 * CÓDIGO é a ponte: é o mesmo `itemCode` opaco que a camada da parede, o piso,
 * o forro, o rodapé e o guarda-corpo carregam no payload canônico desde
 * sempre — SINAPI ("87879") ou interno ("INT-PORC-60"). Nada no kernel mudou
 * e nada muda de hash: a biblioteca resolve o código na hora de mostrar e de
 * orçar, e apagar um material deixa a planta intacta (o código fica, e passa a
 * aparecer "sem material na biblioteca").
 *
 * Isso é o que a fase pediu — "camadas e tipos apontam por id; orçamento lê o
 * custo" — lido com a decisão que `CamadaParede` já documenta: o kernel nunca
 * resolve código, então o "id" que a camada aponta É o código, e é a
 * biblioteca que o torna id de alguma coisa.
 *
 * ─── PROPRIEDADES FÍSICAS (P2) ─────────────────────────────────────────────
 *
 * Densidade dá MASSA (kg = m³ × kg/m³) para o que se compra por volume e para
 * a carga da laje; condutividade dá a RESISTÊNCIA TÉRMICA de uma composição
 * (R = Σ e/λ, m²·K/W) e a transmitância U = 1/(Rsi + R + Rse) — NBR 15220,
 * com Rsi 0,13 e Rse 0,04 para parede. É pré-dimensionamento: sem câmara de
 * ar ventilada, sem ponte térmica, sem umidade.
 */
import type { BlueprintMaterialRow } from '../types/blueprint';
import { assertHachuraDaCamada, FUNCOES_DE_CAMADA, type CamadaParede, type FuncaoCamada, type HachuraDaCamada } from './blueprintKernel';

export type FonteDoMaterial = 'SINAPI' | 'INTERNA';

export interface Material {
  id: string;
  organizationId: string;
  codigo: string;
  nome: string;
  fonte: FonteDoMaterial;
  unidade: string;
  custo: number;
  fabricante: string | null;
  densidadeKgM3: number | null;
  condutividadeWmK: number | null;
  /** `#rrggbb` ou null (a cor da função). */
  cor: string | null;
  funcao: FuncaoCamada | null;
  espessuraPadraoMm: number | null;
  propriedades: Record<string, unknown>;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export const UNIDADES_DE_MATERIAL: readonly string[] = ['m²', 'm³', 'm', 'un', 'kg'];

export function materialDaLinha(r: BlueprintMaterialRow): Material {
  return {
    id: r.id,
    organizationId: r.organization_id,
    codigo: r.codigo,
    nome: r.nome,
    fonte: r.fonte,
    unidade: r.unidade,
    custo: Number(r.custo ?? 0),
    fabricante: r.fabricante ?? null,
    densidadeKgM3: r.densidade_kg_m3 == null ? null : Number(r.densidade_kg_m3),
    condutividadeWmK: r.condutividade_w_mk == null ? null : Number(r.condutividade_w_mk),
    cor: r.cor ?? null,
    funcao: (r.funcao as FuncaoCamada | null) ?? null,
    espessuraPadraoMm: r.espessura_padrao_mm ?? null,
    propriedades: (r.propriedades ?? {}) as Record<string, unknown>,
    active: r.active,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

/*
 * A PLANTA LÊ O CATÁLOGO (16/12/2026, materiais-em-composicoes C5): o material é o INSUMO de Engenharia › Composições
 * (`custom_items`, base própria): código, nome, unidade e preço do item; o resto vem de `propriedades_desenho`
 * (`dadosDeDesenhoDoJson`). O catálogo não desativa item — todo insumo visível está ativo.
 */
export interface ItemDoCatalogoDaPlanta {
  id: string;
  code: string;
  description: string;
  unit: string;
  price: number | string | null;
  organization_id: string | null;
  propriedades_desenho: unknown;
  created_at: string | null;
}

export function materialDoItem(r: ItemDoCatalogoDaPlanta): Material {
  const preco = Number(r.price ?? 0);
  return {
    id: r.id,
    organizationId: r.organization_id ?? '',
    codigo: r.code,
    nome: r.description,
    fonte: 'INTERNA',
    unidade: r.unit,
    custo: Number.isFinite(preco) && preco > 0 ? preco : 0,
    ...dadosDeDesenhoDoJson(r.propriedades_desenho),
    active: true,
    createdAt: r.created_at ?? '',
    updatedAt: r.created_at ?? '',
  };
}

/** O insumo a gravar na base própria para uma semente: preço zero ("sem preço"), categoria da Planta. */
export function insumoDaSemente(m: Pick<Material, 'codigo' | 'nome' | 'unidade'> & DadosDeDesenho, databaseId: string) {
  return {
    code: m.codigo,
    description: m.nome,
    unit: m.unidade,
    price: 0,
    type: 'INPUT' as const,
    category: 'Planta Inteligente',
    composition: null,
    database_id: databaseId,
    propriedades_desenho: jsonDosDadosDeDesenho(m),
  };
}

/** Erros legíveis antes de gravar; vazio = pode gravar. */
export function validarMaterial(m: { codigo: string; nome: string; unidade: string; custo: number; densidadeKgM3?: number | null; condutividadeWmK?: number | null; cor?: string | null; espessuraPadraoMm?: number | null; propriedades?: Record<string, unknown> }): string[] {
  const erros: string[] = [];
  if (!m.codigo.trim()) erros.push('código é obrigatório (SINAPI ou interno)');
  else if (/\s/.test(m.codigo.trim())) erros.push('código não pode ter espaço');
  if (!m.nome.trim()) erros.push('nome é obrigatório');
  if (!m.unidade.trim()) erros.push('unidade é obrigatória');
  if (!Number.isFinite(m.custo) || m.custo < 0) erros.push('custo tem de ser zero ou positivo');
  return [...erros, ...validarDadosDeDesenho(m)];
}

/*
 * DADOS DE DESENHO (16/12/2026, materiais em Composições — C1; plano docs/planos/2026-12-16-materiais-em-composicoes.md).
 * O que o material diz ao DESENHO, e não ao orçamento: fabricante, densidade, condutividade, função, espessura padrão,
 * cor e as `propriedades` de aparência (hachura de corte e de superfície, opacidade no 3D). É o pedaço que o insumo de
 * Engenharia › Composições passa a levar em `custom_items.propriedades_desenho` — nome, unidade e preço são do item.
 *
 * No banco o JSON é PLANO (`{ cor, funcao, …, hachura, opacidadePct }`): as chaves de `propriedades` sobem ao nível de
 * cima. A leitura é TOLERANTE (valor inválido = ausente, o desenho cai no padrão); a gravação passa pela validação.
 */
export type DadosDeDesenho = Pick<Material, 'fabricante' | 'densidadeKgM3' | 'condutividadeWmK' | 'funcao' | 'espessuraPadraoMm' | 'cor' | 'propriedades'>;

export const DADOS_DE_DESENHO_VAZIOS: DadosDeDesenho = {
  fabricante: null,
  densidadeKgM3: null,
  condutividadeWmK: null,
  funcao: null,
  espessuraPadraoMm: null,
  cor: null,
  propriedades: {},
};

const CHAVES_DE_CAMPO = ['fabricante', 'densidadeKgM3', 'condutividadeWmK', 'funcao', 'espessuraPadraoMm', 'cor'] as const;

/** Erros legíveis dos dados de desenho; vazio = pode gravar. As mesmas regras (e frases) de `validarMaterial`. */
export function validarDadosDeDesenho(m: Partial<Pick<DadosDeDesenho, 'densidadeKgM3' | 'condutividadeWmK' | 'cor' | 'espessuraPadraoMm' | 'propriedades'>>): string[] {
  const erros: string[] = [];
  if (m.densidadeKgM3 != null && !(m.densidadeKgM3 > 0)) erros.push('densidade tem de ser positiva');
  if (m.condutividadeWmK != null && !(m.condutividadeWmK > 0)) erros.push('condutividade tem de ser positiva');
  if (m.cor && !/^#[0-9a-fA-F]{6}$/.test(m.cor)) erros.push('cor tem de ser #rrggbb');
  if (m.espessuraPadraoMm != null && !(Number.isInteger(m.espessuraPadraoMm) && m.espessuraPadraoMm > 0)) erros.push('espessura padrão tem de ser inteira e positiva');
  const p = m.propriedades ?? {};
  if (p.hachura !== undefined && hachuraValida(p.hachura) === null) erros.push('hachura inválida');
  if (p.hachuraSuperficie !== undefined && hachuraValida(p.hachuraSuperficie) === null) erros.push('padrão de superfície inválido');
  if (p.opacidadePct !== undefined && opacidadePctValida(p.opacidadePct) === null) erros.push('opacidade tem de ser inteira entre 10 e 100 %');
  return erros;
}

const positivo = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);

/** Lê `custom_items.propriedades_desenho` (ou qualquer JSON): tolerante — o que não vale fica ausente. */
export function dadosDeDesenhoDoJson(json: unknown): DadosDeDesenho {
  if (json == null || typeof json !== 'object' || Array.isArray(json)) return { ...DADOS_DE_DESENHO_VAZIOS, propriedades: {} };
  const o = json as Record<string, unknown>;
  const propriedades: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) if (!(CHAVES_DE_CAMPO as readonly string[]).includes(k)) propriedades[k] = v;
  if (propriedades.hachura !== undefined && hachuraValida(propriedades.hachura) === null) delete propriedades.hachura;
  if (propriedades.hachuraSuperficie !== undefined && hachuraValida(propriedades.hachuraSuperficie) === null) delete propriedades.hachuraSuperficie;
  if (propriedades.opacidadePct !== undefined && opacidadePctValida(propriedades.opacidadePct) === null) delete propriedades.opacidadePct;
  const esp = positivo(o.espessuraPadraoMm);
  return {
    fabricante: typeof o.fabricante === 'string' && o.fabricante.trim() ? o.fabricante.trim() : null,
    densidadeKgM3: positivo(o.densidadeKgM3),
    condutividadeWmK: positivo(o.condutividadeWmK),
    funcao: typeof o.funcao === 'string' && (FUNCOES_DE_CAMADA as readonly string[]).includes(o.funcao) ? (o.funcao as FuncaoCamada) : null,
    espessuraPadraoMm: esp !== null && Number.isInteger(esp) ? esp : null,
    cor: typeof o.cor === 'string' && /^#[0-9a-fA-F]{6}$/.test(o.cor) ? o.cor : null,
    propriedades,
  };
}

/** O JSON plano para gravar; `null` quando não há nada declarado (a coluna volta a NULL). */
export function jsonDosDadosDeDesenho(d: DadosDeDesenho): Record<string, unknown> | null {
  const saida: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(d.propriedades ?? {})) if (v !== undefined && v !== null) saida[k] = v;
  const fabricante = d.fabricante?.trim();
  if (fabricante) saida.fabricante = fabricante;
  for (const k of ['densidadeKgM3', 'condutividadeWmK', 'funcao', 'espessuraPadraoMm', 'cor'] as const) {
    const v = d[k];
    if (v !== null && v !== undefined && v !== '') saida[k] = v;
  }
  return Object.keys(saida).length > 0 ? saida : null;
}

/*
 * APARÊNCIA DO MATERIAL (frente 3a, 10/12/2026): a hachura (o mesmo tipo e a mesma regra da hachura de camada) e a
 * opacidade no 3D moram em `propriedades` — `hachura` e `opacidadePct` (inteiro 10–100). A cor é a coluna `cor`.
 * A leitura é TOLERANTE: valor antigo ou inválido = null (o desenho cai no de hoje); a gravação passa por
 * `validarMaterial`. Quem desenha resolve código → aparência em `blueprintAparenciaDaParte`.
 */
function hachuraValida(h: unknown): HachuraDaCamada | null {
  if (h == null) return null;
  try {
    assertHachuraDaCamada(h, 'Material');
  } catch {
    return null;
  }
  const x = h as HachuraDaCamada;
  return { padrao: x.padrao, escalaPct: x.escalaPct, rotacaoGraus: x.rotacaoGraus };
}

function opacidadePctValida(v: unknown): number | null {
  return typeof v === 'number' && Number.isInteger(v) && v >= 10 && v <= 100 ? v : null;
}

export function hachuraDoMaterial(m: Pick<Material, 'propriedades'>): HachuraDaCamada | null {
  return hachuraValida(m.propriedades?.hachura);
}

/**
 * PADRÃO DE SUPERFÍCIE (13/12/2026, modelos de parede): o desenho da FACE na fachada/elevação — separado do padrão de
 * CORTE (`hachura`, planta e corte), como no Revit. Mora em `propriedades.hachuraSuperficie`, mesma forma e mesma regra.
 */
export function hachuraDeSuperficieDoMaterial(m: Pick<Material, 'propriedades'>): HachuraDaCamada | null {
  return hachuraValida(m.propriedades?.hachuraSuperficie);
}

/** A opacidade no 3D em 0–1; null = o material não declara. */
export function opacidadeDoMaterial(m: Pick<Material, 'propriedades'>): number | null {
  const v = opacidadePctValida(m.propriedades?.opacidadePct);
  return v === null ? null : v / 100;
}

/** Índice por código — o que as telas usam para resolver `itemCode`. */
export function indicePorCodigo(materiais: readonly Material[]): Map<string, Material> {
  return new Map(materiais.map((m) => [m.codigo, m]));
}

/** A camada pronta a partir do material: função e espessura usuais, descrição = nome. */
export function camadaDoMaterial(m: Material, espessuraMm?: number): CamadaParede {
  return {
    espessuraMm: espessuraMm ?? m.espessuraPadraoMm ?? 25,
    itemCode: m.codigo,
    descricao: m.nome,
    funcao: m.funcao ?? 'REVESTIMENTO',
  };
}

/** Massa de um volume, quando a densidade é conhecida. */
export function massaKg(volumeM3: number, m: Material | undefined): number | null {
  if (!m?.densidadeKgM3) return null;
  return volumeM3 * m.densidadeKgM3;
}

export interface DesempenhoTermico {
  /** Σ e/λ das camadas com condutividade conhecida, m²·K/W. */
  resistenciaM2KW: number;
  /** U = 1/(Rsi + R + Rse), W/m²·K. `null` quando alguma camada não tem λ. */
  transmitanciaWm2K: number | null;
  camadasSemLambda: string[];
}

/** NBR 15220: Rsi 0,13 + Rse 0,04 (parede). Câmara de ar sem material vale R = 0,17 (não ventilada, 2–5 cm). */
export function desempenhoTermico(camadas: readonly CamadaParede[], porCodigo: Map<string, Material>, rsi = 0.13, rse = 0.04): DesempenhoTermico {
  let r = 0;
  const semLambda: string[] = [];
  for (const c of camadas) {
    if (c.funcao === 'CAMARA_AR' && !c.itemCode) {
      r += 0.17;
      continue;
    }
    const m = porCodigo.get(c.itemCode);
    if (!m?.condutividadeWmK) {
      semLambda.push(c.descricao || c.itemCode || c.funcao);
      continue;
    }
    r += c.espessuraMm / 1000 / m.condutividadeWmK;
  }
  return { resistenciaM2KW: r, transmitanciaWm2K: semLambda.length ? null : 1 / (rsi + r + rse), camadasSemLambda: semLambda };
}

/** Custo de uma quantidade na unidade do material; `null` quando a grandeza não casa com a unidade. */
export function custoDe(m: Material, grandezas: { areaM2?: number; volumeM3?: number; comprimentoM?: number; unidades?: number; kg?: number }): number | null {
  const u = m.unidade.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[\s.]/g, '');
  const q =
    u === 'm2' || u === 'm²' ? grandezas.areaM2
      : u === 'm3' || u === 'm³' ? grandezas.volumeM3
        : u === 'm' || u === 'ml' ? grandezas.comprimentoM
          : u === 'un' || u === 'und' || u === 'pc' ? grandezas.unidades
            : u === 'kg' ? grandezas.kg
              : undefined;
  return q == null ? null : q * m.custo;
}

/**
 * Sementes para a biblioteca nascer útil — código INTERNO, custo zero (a org preenche). Desde a C5
 * (materiais-em-composicoes) "semear" cria INSUMOS na base própria: nome e unidade são os do insumo (o que se compra),
 * os mesmos que a C2 gravou em "Base: ALPA" (`aplicar_20271216200000_materiais_da_planta_na_base_propria.sql`).
 */
export const MATERIAIS_SEMENTE: ReadonlyArray<Omit<Material, 'id' | 'organizationId' | 'active' | 'createdAt' | 'updatedAt'>> = [
  { codigo: 'INT-BLOCO-CER-14', nome: 'Bloco cerâmico de vedação 14 cm', fonte: 'INTERNA', unidade: 'UN', custo: 0, fabricante: null, densidadeKgM3: 1300, condutividadeWmK: 0.9, cor: '#c4a484', funcao: 'VEDACAO', espessuraPadraoMm: 140, propriedades: {} },
  { codigo: 'INT-CONCRETO', nome: 'Concreto usinado (estrutura)', fonte: 'INTERNA', unidade: 'M3', custo: 0, fabricante: null, densidadeKgM3: 2500, condutividadeWmK: 1.75, cor: '#94a3b8', funcao: 'ESTRUTURAL', espessuraPadraoMm: 150, propriedades: {} },
  { codigo: 'INT-REBOCO', nome: 'Argamassa de reboco/emboço', fonte: 'INTERNA', unidade: 'M3', custo: 0, fabricante: null, densidadeKgM3: 1900, condutividadeWmK: 1.15, cor: '#e2e8f0', funcao: 'REVESTIMENTO', espessuraPadraoMm: 25, propriedades: {} },
  { codigo: 'INT-CONTRAPISO', nome: 'Argamassa de contrapiso', fonte: 'INTERNA', unidade: 'M3', custo: 0, fabricante: null, densidadeKgM3: 2000, condutividadeWmK: 1.15, cor: '#cbd5e1', funcao: 'REVESTIMENTO', espessuraPadraoMm: 40, propriedades: {} },
  { codigo: 'INT-PORCELANATO', nome: 'Porcelanato', fonte: 'INTERNA', unidade: 'M2', custo: 0, fabricante: null, densidadeKgM3: 2300, condutividadeWmK: 1.05, cor: '#f1f5f9', funcao: 'ACABAMENTO', espessuraPadraoMm: 10, propriedades: {} },
  { codigo: 'INT-CERAMICA', nome: 'Cerâmica', fonte: 'INTERNA', unidade: 'M2', custo: 0, fabricante: null, densidadeKgM3: 2000, condutividadeWmK: 0.9, cor: '#fde68a', funcao: 'ACABAMENTO', espessuraPadraoMm: 8, propriedades: {} },
  { codigo: 'INT-GESSO', nome: 'Placa de gesso acartonado', fonte: 'INTERNA', unidade: 'M2', custo: 0, fabricante: null, densidadeKgM3: 750, condutividadeWmK: 0.35, cor: '#f8fafc', funcao: 'ACABAMENTO', espessuraPadraoMm: 13, propriedades: {} },
  { codigo: 'INT-EPS', nome: 'EPS (isopor)', fonte: 'INTERNA', unidade: 'M2', custo: 0, fabricante: null, densidadeKgM3: 20, condutividadeWmK: 0.04, cor: '#fef3c7', funcao: 'ISOLAMENTO', espessuraPadraoMm: 50, propriedades: {} },
  { codigo: 'INT-LA-ROCHA', nome: 'Lã de rocha', fonte: 'INTERNA', unidade: 'M2', custo: 0, fabricante: null, densidadeKgM3: 32, condutividadeWmK: 0.045, cor: '#fde68a', funcao: 'ISOLAMENTO', espessuraPadraoMm: 50, propriedades: {} },
  { codigo: 'INT-RODAPE-PORC', nome: 'Rodapé de porcelanato', fonte: 'INTERNA', unidade: 'M', custo: 0, fabricante: null, densidadeKgM3: null, condutividadeWmK: null, cor: null, funcao: 'ACABAMENTO', espessuraPadraoMm: null, propriedades: {} },
  { codigo: 'INT-GC-VIDRO', nome: 'Guarda-corpo de vidro laminado', fonte: 'INTERNA', unidade: 'M2', custo: 0, fabricante: null, densidadeKgM3: 2500, condutividadeWmK: null, cor: '#bae6fd', funcao: null, espessuraPadraoMm: null, propriedades: {} },
  { codigo: 'INT-GC-INOX', nome: 'Corrimão de aço inox', fonte: 'INTERNA', unidade: 'M', custo: 0, fabricante: null, densidadeKgM3: null, condutividadeWmK: null, cor: null, funcao: null, espessuraPadraoMm: null, propriedades: {} },
  // MODELOS DE PAREDE (13/12/2026): os materiais que as sementes de composição citam (`blueprintSementesDeComposicao`).
  // Densidade e condutividade de referência (NBR 15220-2, valores típicos) — HIPÓTESE, a org confere com o fabricante.
  { codigo: 'INT-BLOCO-CER-9', nome: 'Bloco cerâmico de vedação 9 cm', fonte: 'INTERNA', unidade: 'UN', custo: 0, fabricante: null, densidadeKgM3: 1300, condutividadeWmK: 0.9, cor: '#c4a484', funcao: 'VEDACAO', espessuraPadraoMm: 90, propriedades: {} },
  { codigo: 'INT-BLOCO-CER-19', nome: 'Bloco cerâmico de vedação 19 cm', fonte: 'INTERNA', unidade: 'UN', custo: 0, fabricante: null, densidadeKgM3: 1300, condutividadeWmK: 0.9, cor: '#c4a484', funcao: 'VEDACAO', espessuraPadraoMm: 190, propriedades: {} },
  { codigo: 'INT-BLOCO-CONC-14', nome: 'Bloco de concreto 14 cm', fonte: 'INTERNA', unidade: 'UN', custo: 0, fabricante: null, densidadeKgM3: 1400, condutividadeWmK: 1.0, cor: '#a8a29e', funcao: 'VEDACAO', espessuraPadraoMm: 140, propriedades: {} },
  { codigo: 'INT-BLOCO-CONC-19', nome: 'Bloco de concreto 19 cm', fonte: 'INTERNA', unidade: 'UN', custo: 0, fabricante: null, densidadeKgM3: 1400, condutividadeWmK: 1.0, cor: '#a8a29e', funcao: 'VEDACAO', espessuraPadraoMm: 190, propriedades: {} },
  { codigo: 'INT-CHAPISCO', nome: 'Argamassa de chapisco', fonte: 'INTERNA', unidade: 'M3', custo: 0, fabricante: null, densidadeKgM3: 1900, condutividadeWmK: 1.15, cor: '#d6d3d1', funcao: 'REVESTIMENTO', espessuraPadraoMm: 5, propriedades: {} },
  { codigo: 'INT-PINTURA-ACRILICA', nome: 'Tinta acrílica', fonte: 'INTERNA', unidade: 'L', custo: 0, fabricante: null, densidadeKgM3: null, condutividadeWmK: null, cor: '#f8fafc', funcao: 'ACABAMENTO', espessuraPadraoMm: 1, propriedades: {} },
  { codigo: 'INT-PLACA-ST', nome: 'Placa de gesso ST 12,5 mm', fonte: 'INTERNA', unidade: 'M2', custo: 0, fabricante: null, densidadeKgM3: 750, condutividadeWmK: 0.35, cor: '#f1f5f9', funcao: 'ACABAMENTO', espessuraPadraoMm: 13, propriedades: {} },
  { codigo: 'INT-PLACA-RU', nome: 'Placa de gesso RU 12,5 mm', fonte: 'INTERNA', unidade: 'M2', custo: 0, fabricante: null, densidadeKgM3: 800, condutividadeWmK: 0.35, cor: '#dcfce7', funcao: 'ACABAMENTO', espessuraPadraoMm: 13, propriedades: {} },
  { codigo: 'INT-MONTANTE-70', nome: 'Montante de aço 70 mm e câmara', fonte: 'INTERNA', unidade: 'M2', custo: 0, fabricante: null, densidadeKgM3: null, condutividadeWmK: null, cor: '#e5e7eb', funcao: 'CAMARA_AR', espessuraPadraoMm: 70, propriedades: {} },
  { codigo: 'INT-CONCRETO-C25', nome: 'Concreto usinado fck 25 MPa', fonte: 'INTERNA', unidade: 'M3', custo: 0, fabricante: null, densidadeKgM3: 2500, condutividadeWmK: 1.75, cor: '#94a3b8', funcao: 'ESTRUTURAL', espessuraPadraoMm: 150, propriedades: {} },
  { codigo: 'INT-CONCRETO-C30', nome: 'Concreto usinado fck 30 MPa', fonte: 'INTERNA', unidade: 'M3', custo: 0, fabricante: null, densidadeKgM3: 2500, condutividadeWmK: 1.75, cor: '#94a3b8', funcao: 'ESTRUTURAL', espessuraPadraoMm: 150, propriedades: {} },
  { codigo: 'INT-ARGAMASSA-COLANTE', nome: 'Argamassa colante', fonte: 'INTERNA', unidade: 'KG', custo: 0, fabricante: null, densidadeKgM3: 1900, condutividadeWmK: 1.15, cor: '#e7e5e4', funcao: 'REVESTIMENTO', espessuraPadraoMm: 5, propriedades: {} },
  { codigo: 'INT-LAMINADO', nome: 'Piso laminado', fonte: 'INTERNA', unidade: 'M2', custo: 0, fabricante: null, densidadeKgM3: 800, condutividadeWmK: 0.17, cor: '#d6b48a', funcao: 'ACABAMENTO', espessuraPadraoMm: 8, propriedades: {} },
  { codigo: 'INT-MANTA-ACUSTICA', nome: 'Manta acústica', fonte: 'INTERNA', unidade: 'M2', custo: 0, fabricante: null, densidadeKgM3: 30, condutividadeWmK: 0.04, cor: '#fef3c7', funcao: 'ISOLAMENTO', espessuraPadraoMm: 2, propriedades: {} },
  { codigo: 'INT-TELHA-CERAMICA', nome: 'Telha cerâmica', fonte: 'INTERNA', unidade: 'M2', custo: 0, fabricante: null, densidadeKgM3: 2000, condutividadeWmK: 1.05, cor: '#b45309', funcao: 'REVESTIMENTO', espessuraPadraoMm: 20, propriedades: {} },
  { codigo: 'INT-TELHA-FIBROCIMENTO', nome: 'Telha de fibrocimento', fonte: 'INTERNA', unidade: 'M2', custo: 0, fabricante: null, densidadeKgM3: 1900, condutividadeWmK: 0.95, cor: '#9ca3af', funcao: 'REVESTIMENTO', espessuraPadraoMm: 6, propriedades: {} },
  { codigo: 'INT-MADEIRAMENTO', nome: 'Madeira para telhado (ripa, caibro e terça)', fonte: 'INTERNA', unidade: 'M3', custo: 0, fabricante: null, densidadeKgM3: null, condutividadeWmK: null, cor: '#a16207', funcao: 'ESTRUTURAL', espessuraPadraoMm: 130, propriedades: {} },
  { codigo: 'INT-IMPERMEABILIZACAO', nome: 'Manta asfáltica', fonte: 'INTERNA', unidade: 'M2', custo: 0, fabricante: null, densidadeKgM3: 1000, condutividadeWmK: 0.23, cor: '#1f2937', funcao: 'ISOLAMENTO', espessuraPadraoMm: 4, propriedades: {} },
];

export interface UsoDeMaterial {
  codigo: string;
  descricao: string;
  origem: 'PAREDE' | 'PISO' | 'FORRO' | 'RODAPE' | 'REVESTIMENTO' | 'GUARDA_CORPO';
  areaM2: number;
  volumeM3: number;
  comprimentoM: number;
}

/** Resumo de UM código no desenho, com massa e custo quando a biblioteca sabe. */
export function resumirUso(usos: readonly UsoDeMaterial[], m: Material | undefined): { areaM2: number; volumeM3: number; comprimentoM: number; massaKg: number | null; custo: number | null } {
  const areaM2 = usos.reduce((s, u) => s + u.areaM2, 0);
  const volumeM3 = usos.reduce((s, u) => s + u.volumeM3, 0);
  const comprimentoM = usos.reduce((s, u) => s + u.comprimentoM, 0);
  return { areaM2, volumeM3, comprimentoM, massaKg: massaKg(volumeM3, m), custo: m ? custoDe(m, { areaM2, volumeM3, comprimentoM }) : null };
}

/**
 * O material como ITEM de orçamento (`SinapiItem`): é assim que
 * `gerarLancamentos*` o consome. `type` vem de fora porque o enum mora em
 * `types/budget.ts` e este módulo não importa tipos de orçamento.
 */
export function itemDoMaterial<T extends string>(m: Material, type: T): { code: string; description: string; unit: string; price: number; type: T; category: string; source: 'SINAPI' | 'Própria'; isOverride: boolean } {
  return {
    code: m.codigo,
    description: m.nome,
    unit: m.unidade,
    price: m.custo,
    type,
    category: m.funcao ?? 'Material',
    // `source` só conhece os dois valores do orçamento: o material interno é
    // "Própria" (é da casa); o importado do SINAPI continua "SINAPI".
    source: m.fonte === 'SINAPI' ? 'SINAPI' : 'Própria',
    isOverride: true,
  };
}
