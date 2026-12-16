/**
 * AS CAMADAS DO MODELO NO ENVIO POR NÍVEL (C4, C4b e C4c de `docs/planos/2026-12-16-materiais-em-composicoes.md`, 16/12/2026).
 *
 * Pedido: a Planta informa QUANTIDADES (m² de parede, m³ de reboco…) nos 5 níveis e o ORÇAMENTO monta a composição.
 * Na C3 cada camada do modelo ganhou a composição e o "Medir em"; aqui elas viram linhas do orçamento — na C4 as do
 * modelo de PAREDE, na C4b as dos modelos de PISO, FORRO e REVESTIMENTO, na C4c as da LAJE (modelo de ESTRUTURA) e da
 * COBERTURA (modelo de TELHADO).
 *
 * ─── COMO ENTRAM ────────────────────────────────────────────────────────────
 *
 * O levantamento ganhou uma medida por MODELO (`PAREDE~<nome>`, `PISO~<nome>`, `FORRO~<nome>`, `REVESTIMENTO~<nome>`,
 * `ESTRUTURA~<nome>`, `TELHADO~<nome>`),
 * uma linha por peça desenhada com ele (`pecasComModelo`): a área, o comprimento e as camadas DA PEÇA (código e mm, na
 * ordem dela). Cada camada com composição vira um MAPEAMENTO dessa medida (`cmp~<modelo>~<camada>`), e o envio por
 * nível faz o resto como faz com o de-para — níveis, ids estáveis, atualizar e retirar.
 *
 * Que peça é de cada modelo:
 *   - PAREDE: a parede NOVA com modelo e camadas — a área da face líquida e o comprimento;
 *   - PISO e FORRO: o ambiente cuja etiqueta declara o modelo (`modeloDoPiso`/`modeloDoForro`) — a área de piso
 *     líquida (a de cada camada no kernel) e o perímetro;
 *   - REVESTIMENTO: o declarado no ambiente (sem trecho) — a área da faixa e o perímetro —, e cada TRECHO desenhado —
 *     a área do trecho e o comprimento dele;
 *   - LAJE: a laje NOVA com modelo e camadas — a área em planta menos os furos (escada, shaft) e o perímetro;
 *   - COBERTURA: a água de telhado com modelo e camadas — a área REAL (inclinada, a que compra telha) e o beiral.
 *
 * A laje e a água guardam as camadas no desenho, e o quantitativo dá a área delas: cada camada tem a área da peça
 * (como no piso), então a quantidade da camada sai das duas coisas, sem o kernel medir camada por camada.
 *
 * ─── A CAMADA CERTA DA PEÇA ─────────────────────────────────────────────────
 *
 * Só a PAREDE inverte: o modelo vai da face externa para a interna; a parede, da esquerda para a direita — aplicar o
 * modelo inverte as camadas quando a face externa fica à direita (`camadasOrientadas`). A parede diz a ordem dela: a
 * sequência (código e mm) igual à do modelo é direta, igual ao inverso é invertida; quando não decide (modelo
 * simétrico, ou parede mexida depois), vale o lado de fora gravado na linha. Piso, forro e revestimento recebem as
 * camadas na ordem do modelo: a camada `i` do modelo é a `i` da peça (laje e cobertura também, de cima para baixo).
 */
import type { SinapiItem } from '../types';
import { acabamentosDoAmbiente, contornoEmPlanta, type BlueprintModel, type Quantitativos } from './blueprintKernel';
import { dimensaoDaUnidade, resolverUnidadeDaMedida, type Dimensao, type Divergencia, type UnidadeResolvida } from './blueprintBudget';
import type { EquivalenciasPorItem } from './equivalenciaUnidades';
import type { TipoDoCatalogo } from './blueprintCatalogoDeTipos';
import type { MedirCamadaEm } from './blueprintTipos';
import { camadasDoModelo, composicoesDoModelo, ladoExterno, UNIDADE_DA_MEDIDA_DA_CAMADA } from './blueprintModelosDeComposicao';
import type { MapeamentoDoEnvio } from './blueprintEnvioPorNivel';

// ─── A medida do modelo no levantamento ──────────────────────────────────────

/** As famílias de modelo cujas camadas vão ao orçamento pela composição. */
export type FamiliaNoEnvio = 'PAREDE' | 'PISO' | 'FORRO' | 'REVESTIMENTO' | 'ESTRUTURA' | 'TELHADO';
export const FAMILIAS_NO_ENVIO: readonly FamiliaNoEnvio[] = ['PAREDE', 'PISO', 'FORRO', 'REVESTIMENTO', 'ESTRUTURA', 'TELHADO'];

/** Na ESTRUTURA só a laje tem camadas: a peça é sempre laje. */
export const ROTULO_DA_FAMILIA_NO_ENVIO: Record<FamiliaNoEnvio, string> = {
  PAREDE: 'Parede',
  PISO: 'Piso',
  FORRO: 'Forro',
  REVESTIMENTO: 'Revestimento',
  ESTRUTURA: 'Laje',
  TELHADO: 'Cobertura',
};
/** O grupo das linhas no orçamento. */
export const GRUPO_DAS_CAMADAS: Record<FamiliaNoEnvio, string> = {
  PAREDE: 'Camadas de parede',
  PISO: 'Camadas de piso',
  FORRO: 'Camadas de forro',
  REVESTIMENTO: 'Camadas de revestimento',
  ESTRUTURA: 'Camadas de laje',
  TELHADO: 'Camadas de cobertura',
};
/** A peça medida (uma, várias) e o que a área e o comprimento dela são — a fórmula da linha do orçamento. */
export const PECA_DA_FAMILIA: Record<FamiliaNoEnvio, { uma: string; varias: string; area: string; comprimento: string }> = {
  PAREDE: { uma: 'uma parede', varias: 'paredes', area: 'área da face', comprimento: 'comprimento' },
  PISO: { uma: 'um ambiente', varias: 'ambientes', area: 'área', comprimento: 'perímetro' },
  FORRO: { uma: 'um ambiente', varias: 'ambientes', area: 'área', comprimento: 'perímetro' },
  REVESTIMENTO: { uma: 'um revestimento', varias: 'revestimentos', area: 'área', comprimento: 'comprimento' },
  ESTRUTURA: { uma: 'uma laje', varias: 'lajes', area: 'área', comprimento: 'perímetro' },
  TELHADO: { uma: 'uma água', varias: 'águas', area: 'área inclinada', comprimento: 'beiral' },
};

export const medidaDoModelo = (familia: FamiliaNoEnvio, nome: string) => `${familia}~${nome}`;
/** A família e o nome do modelo, quando a medida é de um modelo; null nas medidas do catálogo. */
export function modeloDaMedida(medida: string): { familia: FamiliaNoEnvio; nome: string } | null {
  const i = medida.indexOf('~');
  if (i < 0) return null;
  const familia = medida.slice(0, i) as FamiliaNoEnvio;
  return FAMILIAS_NO_ENVIO.includes(familia) ? { familia, nome: medida.slice(i + 1) } : null;
}

/** Uma camada como a peça a tem: o código e a espessura em mm. */
export interface CamadaMedida {
  codigo: string;
  mm: number;
}

/** As variáveis da linha: comprimento, cada camada na ordem DA PEÇA e (parede) se a face externa fica à direita. */
export function variaveisDasCamadas(comprimentoM: number, camadas: readonly { itemCode: string; espessuraM: number }[], externaADireita = false): Record<string, number | string> {
  const out: Record<string, number | string> = { comprimentoM, camadas: camadas.length, externaADireita: externaADireita ? 1 : 0 };
  camadas.forEach((c, i) => {
    out[`camada${i + 1}`] = c.itemCode;
    out[`camada${i + 1}Mm`] = Math.round(c.espessuraM * 1000 * 10) / 10;
  });
  return out;
}

function camadasDasVariaveis(v: Record<string, number | string>): { camadas: CamadaMedida[]; externaADireita: boolean } {
  const n = Number(v.camadas) || 0;
  const camadas = Array.from({ length: n }, (_x, i) => ({ codigo: String(v[`camada${i + 1}`] ?? ''), mm: Number(v[`camada${i + 1}Mm`]) || 0 }));
  return { camadas, externaADireita: Number(v.externaADireita) === 1 };
}

const mesmas = (a: readonly CamadaMedida[], b: readonly CamadaMedida[]) => a.length === b.length && a.every((x, i) => x.codigo === b[i].codigo && Math.abs(x.mm - b[i].mm) < 0.5);
const emMm = (camadas: readonly { itemCode: string; espessuraM: number }[]): CamadaMedida[] => camadas.map((c) => ({ codigo: c.itemCode, mm: Math.round(c.espessuraM * 1000 * 10) / 10 }));

/**
 * O índice, na parede, da camada `i` do modelo (e vice-versa: inverter é a mesma conta nos dois sentidos). A sequência
 * da parede decide quando é direta OU invertida; senão, o lado de fora.
 */
export function indiceNaParede(parede: readonly CamadaMedida[], modelo: readonly CamadaMedida[], externaADireita: boolean, i: number): number {
  const n = parede.length;
  const direta = mesmas(parede, modelo);
  const invertida = mesmas(parede, [...modelo].reverse());
  const inverter = direta !== invertida ? invertida : externaADireita;
  return inverter ? n - 1 - i : i;
}

/** O índice, na peça, da camada `i` do modelo: a parede pela orientação; as outras famílias, o mesmo. */
const indiceNaPeca = (familia: FamiliaNoEnvio, peca: readonly CamadaMedida[], modelo: readonly CamadaMedida[], externaADireita: boolean, i: number) =>
  familia === 'PAREDE' ? indiceNaParede(peca, modelo, externaADireita, i) : i;

// ─── As peças desenhadas com modelo ──────────────────────────────────────────

/** Uma peça desenhada com um modelo destas famílias, medida — a linha do levantamento e a base do "coberto". */
export interface PecaComModelo {
  familia: FamiliaNoEnvio;
  modelo: string;
  /** O uid da peça (a parede, o trecho) ou do ambiente (etiqueta; o id, sem etiqueta). */
  ref: string;
  /** O ambiente da peça, quando ela é de um ambiente só (piso, forro, revestimento do ambiente ou trecho dele). */
  ambienteRef: string | null;
  rotulo: string;
  /** m²: a área da face (parede), de piso (piso e forro), da faixa/trecho (revestimento), em planta menos furos (laje) ou
   *  real (cobertura). */
  valor: number;
  formula: string;
  comprimentoM: number;
  camadas: { itemCode: string; espessuraM: number }[];
  externaADireita: boolean;
}

export function pecasComModelo(model: BlueprintModel, quant: Quantitativos): PecaComModelo[] {
  const out: PecaComModelo[] = [];
  const paredePorUid = new Map(model.walls.map((w) => [w.uid, w]));
  for (const p of quant.paredes) {
    const w = paredePorUid.get(p.uid);
    if (p.fase !== 'NOVO' || !p.modelo || p.camadas.length === 0 || !w) continue;
    out.push({
      familia: 'PAREDE', modelo: p.modelo, ref: p.uid, ambienteRef: null, rotulo: `Parede ${p.comprimentoM.toFixed(2)} m`,
      valor: p.areaFaceLiquidaM2, formula: 'comprimento × altura − aberturas', comprimentoM: p.comprimentoM, camadas: p.camadas, externaADireita: ladoExterno(model, w) === 'DIREITA',
    });
  }
  const espacoPorId = new Map(model.spaces.map((s) => [s.id, s]));
  for (const a of quant.ambientes) {
    const s = espacoPorId.get(a.spaceId);
    const acab = s ? acabamentosDoAmbiente(model, s) : undefined;
    if (!acab) continue;
    const ref = a.uid ?? a.spaceId;
    const nome = a.nome ?? 'Ambiente sem nome';
    const doAmbiente = { ref, ambienteRef: ref, comprimentoM: a.perimetroEixoM, externaADireita: false };
    if (acab.modeloDoPiso && a.piso?.camadas.length) {
      out.push({ ...doAmbiente, familia: 'PISO', modelo: acab.modeloDoPiso, rotulo: nome, valor: a.areaPisoM2, formula: a.formulaAreaPiso, camadas: a.piso.camadas });
    }
    if (acab.modeloDoForro && a.forro?.camadas.length) {
      out.push({ ...doAmbiente, familia: 'FORRO', modelo: acab.modeloDoForro, rotulo: nome, valor: a.areaPisoM2, formula: a.formulaAreaPiso, camadas: a.forro.camadas });
    }
    if (a.revestimento?.modelo && a.revestimento.camadas.length) {
      out.push({
        ...doAmbiente, familia: 'REVESTIMENTO', modelo: a.revestimento.modelo, rotulo: `${nome} · ${a.revestimento.baseM.toFixed(2)}–${a.revestimento.topoM.toFixed(2)} m`,
        valor: a.revestimento.areaM2, formula: 'perímetro × faixa − vãos', camadas: a.revestimento.camadas,
      });
    }
  }
  const trechoPorUid = new Map((model.revestimentos ?? []).map((r) => [r.uid, r]));
  for (const r of quant.revestimentos ?? []) {
    if (!r.modelo || r.camadas.length === 0) continue;
    out.push({
      familia: 'REVESTIMENTO', modelo: r.modelo, ref: r.uid, ambienteRef: trechoPorUid.get(r.uid)?.spaceUid ?? null,
      rotulo: `Trecho ${r.comprimentoM.toFixed(2)} m`, valor: r.areaM2, formula: 'comprimento × faixa − vãos', comprimentoM: r.comprimentoM, camadas: r.camadas, externaADireita: false,
    });
  }
  // C4c: a laje e a água guardam modelo e camadas no desenho; a área é a do quantitativo (a laje já sem os furos).
  const camadasDaPeca = (camadas: readonly { itemCode: string; espessuraMm: number }[]) => camadas.map((c) => ({ itemCode: c.itemCode, espessuraM: c.espessuraMm / 1000 }));
  const lajePorUid = new Map((model.structures ?? []).map((s) => [s.uid, s]));
  for (const e of quant.estruturas ?? []) {
    const s = lajePorUid.get(e.uid);
    if (e.kind !== 'LAJE' || e.fase !== 'NOVO' || !s?.modelo || !s.camadas?.length) continue;
    out.push({
      familia: 'ESTRUTURA', modelo: s.modelo, ref: e.uid, ambienteRef: null, rotulo: e.rotulo ? `${e.rotulo} · Laje` : 'Laje',
      valor: e.areaPlantaM2, formula: 'área em planta − furos', comprimentoM: perimetroM(contornoEmPlanta(s)), camadas: camadasDaPeca(s.camadas), externaADireita: false,
    });
  }
  const aguaPorUid = new Map((model.roofs ?? []).map((r) => [r.uid, r]));
  (quant.telhados ?? []).forEach((a, i) => {
    const r = aguaPorUid.get(a.uid);
    if (!r?.modelo || !r.camadas?.length) return;
    out.push({
      familia: 'TELHADO', modelo: r.modelo, ref: a.uid, ambienteRef: null, rotulo: `Água ${i + 1} · ${a.inclinacaoPct}%`,
      valor: a.areaRealM2, formula: a.formula, comprimentoM: a.comprimentoBeiralM, camadas: camadasDaPeca(r.camadas), externaADireita: false,
    });
  });
  return out;
}

/** O perímetro do contorno fechado, em m (o contorno vem em mm). */
function perimetroM(pontos: readonly { x: number; y: number }[]): number {
  let mm = 0;
  pontos.forEach((p, i) => {
    const q = pontos[(i + 1) % pontos.length];
    mm += Math.hypot(q.x - p.x, q.y - p.y);
  });
  return mm / 1000;
}

// ─── A quantidade de uma camada numa peça ──────────────────────────────────────

/** O que o envio precisa saber da camada do modelo para medir cada peça. */
export interface CamadaDoEnvio {
  familia: FamiliaNoEnvio;
  /** Índice da camada no MODELO (parede: externa → interna). */
  indice: number;
  medirEm: MedirCamadaEm;
  camadasDoModelo: CamadaMedida[];
}

/** A quantidade da camada numa linha (peça) do levantamento, na grandeza escolhida no modelo. */
export function valorDaCamada(linha: { valor: number; variaveis?: Record<string, number | string> }, c: CamadaDoEnvio): number {
  if (c.medirEm === 'AREA') return linha.valor;
  const v = linha.variaveis ?? {};
  if (c.medirEm === 'COMPRIMENTO') return Number(v.comprimentoM) || 0;
  const { camadas, externaADireita } = camadasDasVariaveis(v);
  const j = indiceNaPeca(c.familia, camadas, c.camadasDoModelo, externaADireita, c.indice);
  // A peça mexida depois (outra quantidade de camadas) fica com a espessura do modelo.
  const mm = camadas.length === c.camadasDoModelo.length ? camadas[j]?.mm : c.camadasDoModelo[c.indice]?.mm;
  return linha.valor * ((mm ?? 0) / 1000);
}

// ─── Os mapeamentos das camadas com composição ────────────────────────────────

/** A Planta mede numa unidade e a composição está noutra: a tela pergunta (C4). `equivalencia` = a do cadastro, se houver. */
export interface UnidadeDiferente {
  unidadeDaPlanta: Dimensao;
  equivalencia: UnidadeResolvida | null;
}

/** Como a pessoa respondeu à unidade diferente: usar a equivalência, ou enviar na unidade da Planta (sem preço). */
export type EscolhaDeUnidade = 'EQUIVALENCIA' | 'PLANTA';

/** O id do mapeamento da camada `i` do modelo — também a parte do id da linha do orçamento. */
export const idDaCamadaDoModelo = (tipoId: string, i: number) => `cmp~${tipoId}~${i}`;

const ehDoEnvio = (t: TipoDoCatalogo): t is TipoDoCatalogo & { familia: FamiliaNoEnvio } => t.active && (FAMILIAS_NO_ENVIO as readonly string[]).includes(t.familia);

export interface CamadasNoEnvio {
  envio: MapeamentoDoEnvio[];
  /** Todos os mapeamentos de camada (com item achado ou não): a linha de um deles no orçamento é desta medida. */
  mapeamentos: { id: string; medida: string }[];
  divergencias: Divergencia[];
  /** As medidas dos modelos com alguma camada com composição — as peças deles saem do de-para que a composição cobre. */
  medidasComComposicao: Set<string>;
}

export function camadasNoEnvio(tipos: readonly TipoDoCatalogo[], itens: ReadonlyMap<string, SinapiItem>, equivalencias: EquivalenciasPorItem = new Map()): CamadasNoEnvio {
  const out: CamadasNoEnvio = { envio: [], mapeamentos: [], divergencias: [], medidasComComposicao: new Set() };
  for (const t of tipos) {
    if (!ehDoEnvio(t)) continue;
    const camadas = camadasDoModelo(t.propriedades);
    const comps = composicoesDoModelo(t.propriedades, camadas.length);
    if (!comps.some(Boolean)) continue;
    const medida = medidaDoModelo(t.familia, t.nome);
    out.medidasComComposicao.add(medida);
    const camadasDoModelo_ = camadas.map((c) => ({ codigo: c.itemCode, mm: c.espessuraMm }));
    comps.forEach((c, i) => {
      if (!c) return;
      const id = idDaCamadaDoModelo(t.id, i);
      out.mapeamentos.push({ id, medida });
      const item = itens.get(c.codigo.trim());
      if (!item) {
        out.divergencias.push({ mapeamentoId: id, medida, itemCode: c.codigo, motivo: `A composição ${c.codigo} da camada ${i + 1} do modelo de ${ROTULO_DA_FAMILIA_NO_ENVIO[t.familia].toLowerCase()} "${t.nome}" não está no catálogo (SINAPI nem base própria).` });
        return;
      }
      const dim = UNIDADE_DA_MEDIDA_DA_CAMADA[c.medirEm] as Dimensao;
      const diferente = dimensaoDaUnidade(item.unit) !== dim;
      out.envio.push({
        mapeamento: { id, medida, phase: '', budget_group: GRUPO_DAS_CAMADAS[t.familia] },
        item,
        conversao: { dimensao: dim, fator: 1 },
        refs: null,
        camada: { familia: t.familia, indice: i, medirEm: c.medirEm, camadasDoModelo: camadasDoModelo_ },
        ...(diferente ? { unidadeDiferente: { unidadeDaPlanta: dim, equivalencia: resolverUnidadeDaMedida(item, [dim], equivalencias) } } : {}),
      });
    });
  }
  return out;
}

// ─── O que sai do resto do envio ─────────────────────────────────────────────

/**
 * As medidas do de-para que a composição das camadas já cobre na peça de modelo: somadas, contariam duas vezes.
 * Decisão do usuário (16/12/2026): o de-para por medida é o padrão para o que NÃO tem modelo.
 */
export const MEDIDAS_COBERTAS_PELAS_CAMADAS: Record<FamiliaNoEnvio, readonly string[]> = {
  PAREDE: ['AREA_PAREDE_UMA_FACE', 'AREA_PAREDE_DUAS_FACES', 'VOLUME_ALVENARIA'],
  PISO: ['AREA_PISO', 'AREA_PISO_COM_PERDA'],
  FORRO: [],
  REVESTIMENTO: [],
  // A fôrma e o aço da laje não são camada: seguem pelo de-para.
  ESTRUTURA: ['VOLUME_CONCRETO_LAJE'],
  TELHADO: ['AREA_TELHADO', 'AREA_TELHADO_PROJETADA'],
};

/** A chave de uma camada da peça no "coberto": família, peça e o índice NA PEÇA. */
export const chaveDaCamada = (familia: FamiliaNoEnvio, ref: string, indice: number) => `${familia}:${ref}#${indice}`;

/**
 * As camadas que já vão pela composição do modelo — o material delas sai das linhas de insumo por camada ("Itens do
 * desenho": camadas de parede e acabamentos), que mandariam o bloco ou o porcelanato por fora da composição que já o tem.
 */
export function camadasCobertas(pecas: readonly PecaComModelo[], tipos: readonly TipoDoCatalogo[]): Set<string> {
  const porMedida = new Map<string, { modelo: CamadaMedida[]; com: boolean[] }>();
  for (const t of tipos) {
    if (!ehDoEnvio(t)) continue;
    const camadas = camadasDoModelo(t.propriedades);
    const comps = composicoesDoModelo(t.propriedades, camadas.length);
    if (comps.some(Boolean)) porMedida.set(medidaDoModelo(t.familia, t.nome), { modelo: camadas.map((c) => ({ codigo: c.itemCode, mm: c.espessuraMm })), com: comps.map(Boolean) });
  }
  const out = new Set<string>();
  for (const p of pecas) {
    const m = porMedida.get(medidaDoModelo(p.familia, p.modelo));
    if (!m) continue;
    const daPeca = emMm(p.camadas);
    daPeca.forEach((_c, k) => {
      // Peça mexida depois (outra quantidade de camadas): a composição sai pela espessura do modelo — a peça inteira é
      // dela, e nenhuma camada vai também como insumo.
      if (daPeca.length !== m.modelo.length || m.com[indiceNaPeca(p.familia, daPeca, m.modelo, p.externaADireita, k)]) out.add(chaveDaCamada(p.familia, p.ref, k));
    });
  }
  return out;
}

/** As refs (peça ou ambiente) de cada medida do de-para que a composição do modelo já cobre. */
export function refsCobertasDoDePara(pecas: readonly PecaComModelo[], medidasComComposicao: ReadonlySet<string>): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const p of pecas) {
    if (!medidasComComposicao.has(medidaDoModelo(p.familia, p.modelo))) continue;
    for (const medida of MEDIDAS_COBERTAS_PELAS_CAMADAS[p.familia]) {
      if (!out.has(medida)) out.set(medida, new Set());
      out.get(medida)!.add(p.ref);
    }
  }
  return out;
}
