/**
 * MODELOS DE COMPOSIÇÃO — parede, piso, forro, revestimento, laje e cobertura como FAMÍLIAS do catálogo (13/12/2026,
 * `docs/planos/2026-12-13-modelos-de-parede-e-composicoes.md`).
 *
 * Pedido: "me refiro a modelo de parede como a familia do revit da mesma forma que voce criou modelos de portas e
 * janelas … todo o material que se aplica na planta inteligente tem que ser totalmente editável, assim como revit".
 *
 * A parte PURA da tela Modelos › Construção e do "aplicar no desenho":
 *   - validar e resumir uma composição (espessura, U, kg/m², R$/m², avisos de orçamento);
 *   - variações com a camada que varia (bloco 9/14/19 na mesma família);
 *   - orientar o modelo de parede (externa → interna) na parede (esquerda → direita do sentido a → b);
 *   - aplicar o modelo nas peças e atualizar as que o usam, pela regra do override da 3b: a peça IGUAL ao modelo antigo
 *     (em qualquer orientação) segue o novo; a DIFERENTE fica e é contada;
 *   - gravar o grupo de variações e perguntar se atualiza as peças (o mesmo fluxo de `gravarGrupoDoCatalogo`).
 * Nada aqui vai ao banco: o serviço e o desenho vêm de quem chama.
 */
import {
  assinaturaDasCamadas,
  copiasDeInstancia,
  deslocamentoParaManterFace,
  somaDasCamadas,
  type AcabamentosDoAmbiente,
  type BlueprintModel,
  type CamadaParede,
  type Command,
  type Rodape,
  type Wall,
} from './blueprintKernel';
import { ambienteAberto, noAmbiente } from './blueprintAmbienteAberto';
import { custoDe, desempenhoTermico, massaKg, type Material } from './blueprintMateriais';
import type { TipoDoCatalogo } from './blueprintCatalogoDeTipos';
import type { DepsDaGravacaoDoCatalogo, ModeloDoCatalogo } from './blueprintGravarModeloDoCatalogo';
import { normalizarUnidade } from '../lib/unidadeDeMedida';
import type {
  ComposicaoDaCamada,
  FuncaoDaParede,
  MedirCamadaEm,
  PropriedadesDeEstrutura,
  PropriedadesDeForro,
  PropriedadesDeParede,
  PropriedadesDePiso,
  PropriedadesDeRevestimento,
  PropriedadesDeTelhado,
  PropriedadesDoTipo,
} from './blueprintTipos';

export type FamiliaDeComposicao = 'PAREDE' | 'PISO' | 'FORRO' | 'REVESTIMENTO' | 'ESTRUTURA' | 'TELHADO';
export const FAMILIAS_DE_COMPOSICAO: readonly FamiliaDeComposicao[] = ['PAREDE', 'PISO', 'FORRO', 'REVESTIMENTO', 'ESTRUTURA', 'TELHADO'];

/** Aba, rótulo no singular e o sentido das camadas — o que o editor escreve acima da tabela. */
export const DADOS_DA_FAMILIA_DE_COMPOSICAO: Record<FamiliaDeComposicao, { aba: string; singular: string; ordem: string }> = {
  PAREDE: { aba: 'Paredes', singular: 'parede', ordem: 'da face externa para a interna' },
  PISO: { aba: 'Pisos', singular: 'piso', ordem: 'de baixo para cima' },
  FORRO: { aba: 'Forros', singular: 'forro', ordem: 'de cima para baixo' },
  REVESTIMENTO: { aba: 'Revestimentos', singular: 'revestimento', ordem: 'da parede para fora' },
  ESTRUTURA: { aba: 'Estrutura', singular: 'estrutura', ordem: 'de cima para baixo (laje)' },
  TELHADO: { aba: 'Coberturas', singular: 'cobertura', ordem: 'de cima para baixo' },
};

/** Teto prático da soma das camadas — parede de arrimo grossa cabe; 2 m de "reboco" é erro de digitação. */
export const ESPESSURA_MAXIMA_DA_COMPOSICAO_MM = 2000;

// ─── Validar e resumir ────────────────────────────────────────────────────────

/**
 * O motivo para o Gravar ficar desligado, ou null. Composição sem camada só é válida na estrutura (pilar e viga não
 * têm camadas: o modelo é a seção e o material).
 */
export function validarComposicao(familia: FamiliaDeComposicao, camadas: readonly CamadaParede[]): string | null {
  if (camadas.length === 0) return familia === 'ESTRUTURA' ? null : 'Inclua ao menos uma camada';
  for (const [i, c] of camadas.entries()) {
    if (!Number.isInteger(c.espessuraMm) || c.espessuraMm <= 0) return `Camada ${i + 1}: espessura em mm inteiros, maior que zero`;
  }
  const soma = somaDasCamadas([...camadas]);
  if (soma > ESPESSURA_MAXIMA_DA_COMPOSICAO_MM) return `A soma das camadas (${soma} mm) passa de ${ESPESSURA_MAXIMA_DA_COMPOSICAO_MM} mm`;
  return null;
}

const unidadeNormal = (u: string) => u.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[\s.]/g, '');
const unidadeDeAreaOuVolume = (u: string) => ['m2', 'm²', 'm3', 'm³'].includes(unidadeNormal(u));

/**
 * Os avisos de orçamento — nunca bloqueiam (desenhar antes de escolher o material é legítimo), mas a camada que não
 * vai virar linha de orçamento tem de dizer por quê. `temEquivalencia(codigo)` = a Equivalência de unidades da
 * organização converte o material para m²/m³ (bloco em `un` com consumo por m², por exemplo).
 */
export function avisosDaComposicao(
  camadas: readonly CamadaParede[],
  porCodigo: ReadonlyMap<string, Material>,
  temEquivalencia: (codigo: string) => boolean = () => false,
): string[] {
  const avisos: string[] = [];
  camadas.forEach((c, i) => {
    const n = `Camada ${i + 1}`;
    if (!c.itemCode) {
      if (c.funcao !== 'CAMARA_AR') avisos.push(`${n} sem material — não entra no orçamento`);
      return;
    }
    const m = porCodigo.get(c.itemCode);
    if (!m) {
      avisos.push(`${n}: o material ${c.itemCode} não está na biblioteca`);
      return;
    }
    if (!unidadeDeAreaOuVolume(m.unidade) && !temEquivalencia(m.codigo)) {
      avisos.push(`${n}: ${m.nome} está em ${m.unidade} sem equivalência para m² ou m³ — não entra no orçamento`);
    }
  });
  return avisos;
}

export interface ResumoDaComposicao {
  espessuraMm: number;
  /** W/m²K; null quando alguma camada não tem condutividade. */
  transmitanciaWm2K: number | null;
  /** kg/m²; null quando alguma camada com material não tem densidade (ou nenhuma tem material). */
  massaKgM2: number | null;
  /** R$/m²; null quando alguma camada com material não tem custo calculável por m²/m³. */
  custoM2: number | null;
  avisos: string[];
}

export function resumoDaComposicao(
  camadas: readonly CamadaParede[],
  porCodigo: ReadonlyMap<string, Material>,
  temEquivalencia?: (codigo: string) => boolean,
): ResumoDaComposicao {
  const espessuraMm = somaDasCamadas([...camadas]);
  const termico = camadas.length ? desempenhoTermico([...camadas], new Map(porCodigo)) : null;
  let massa: number | null = 0;
  let custo: number | null = 0;
  let algumMaterial = false;
  for (const c of camadas) {
    const m = c.itemCode ? porCodigo.get(c.itemCode) : undefined;
    if (!m) continue;
    algumMaterial = true;
    const volumeM3 = c.espessuraMm / 1000;
    const kg = massaKg(volumeM3, m);
    massa = massa === null || kg === null ? null : massa + kg;
    const r = custoDe(m, { areaM2: 1, volumeM3 });
    custo = custo === null || r === null ? null : custo + r;
  }
  return {
    espessuraMm,
    transmitanciaWm2K: termico?.transmitanciaWm2K ?? null,
    massaKgM2: algumMaterial ? massa : null,
    custoM2: algumMaterial ? custo : null,
    avisos: avisosDaComposicao(camadas, porCodigo, temEquivalencia),
  };
}

// ─── Composição de cada camada (C3, 16/12/2026) ───────────────────────────────

export const MEDIDAS_DA_CAMADA: readonly MedirCamadaEm[] = ['AREA', 'VOLUME', 'COMPRIMENTO'];
/** A unidade em que a Planta entrega a quantidade de cada grandeza. */
export const UNIDADE_DA_MEDIDA_DA_CAMADA: Record<MedirCamadaEm, string> = { AREA: 'M2', VOLUME: 'M3', COMPRIMENTO: 'M' };
export const ROTULO_DA_MEDIDA_DA_CAMADA: Record<MedirCamadaEm, string> = {
  AREA: 'm² — área da face',
  VOLUME: 'm³ — área × espessura',
  COMPRIMENTO: 'm — comprimento',
};

/** A unidade como a camada a lê: ML (metro linear) é o M da Planta. */
const unidadeDaCamada = (unidade: string) => {
  const u = normalizarUnidade(unidade);
  return u === 'ML' ? 'M' : u;
};

/** A grandeza que a unidade da composição pede (M3 → volume, M → comprimento); qualquer outra começa em área. */
export function medidaDaUnidade(unidade: string): MedirCamadaEm {
  const u = unidadeDaCamada(unidade);
  return u === 'M3' ? 'VOLUME' : u === 'M' ? 'COMPRIMENTO' : 'AREA';
}

/** A Planta mede numa unidade e a composição está em outra: o envio ao orçamento pergunta (C4). */
export const unidadeDiferenteDaComposicao = (c: ComposicaoDaCamada) => unidadeDaCamada(c.unidade) !== UNIDADE_DA_MEDIDA_DA_CAMADA[c.medirEm];

function composicaoValida(x: unknown): ComposicaoDaCamada | null {
  if (!x || typeof x !== 'object') return null;
  const c = x as Record<string, unknown>;
  if (typeof c.codigo !== 'string' || !c.codigo.trim() || typeof c.unidade !== 'string') return null;
  const medirEm = MEDIDAS_DA_CAMADA.includes(c.medirEm as MedirCamadaEm) ? (c.medirEm as MedirCamadaEm) : medidaDaUnidade(c.unidade);
  return { codigo: c.codigo.trim(), descricao: typeof c.descricao === 'string' ? c.descricao : '', unidade: c.unidade, medirEm };
}

/** A composição de cada camada do modelo, alinhada às `n` camadas (null = sem); o que vier malformado do banco vira null. */
export function composicoesDoModelo(p: PropriedadesDoTipo | null | undefined, n: number): (ComposicaoDaCamada | null)[] {
  const lidas = p && 'composicoesDasCamadas' in p && Array.isArray(p.composicoesDasCamadas) ? p.composicoesDasCamadas : [];
  return Array.from({ length: n }, (_x, i) => composicaoValida(lidas[i]));
}

/** O campo a gravar: só quando alguma camada tem composição (modelo antigo continua igual, byte a byte). */
function composicoesGravaveis(comum: ComumDaComposicao, n: number): { composicoesDasCamadas?: (ComposicaoDaCamada | null)[] } {
  const lista = Array.from({ length: n }, (_x, i) => comum.composicoes?.[i] ?? null);
  return lista.some(Boolean) ? { composicoesDasCamadas: lista.map((c) => (c ? { ...c } : null)) } : {};
}

/** As camadas do modelo (qualquer família de composição); `[]` quando ele não as tem. */
export function camadasDoModelo(p: PropriedadesDoTipo): CamadaParede[] {
  return 'camadas' in p && Array.isArray(p.camadas) ? p.camadas : [];
}

// ─── Variações ────────────────────────────────────────────────────────────────

/** O que vale para todas as variações do grupo, por família. */
export interface ComumDaComposicao {
  camadas: CamadaParede[];
  /** C3: a composição de orçamento de cada camada, alinhada a `camadas`; vale para todas as variações. */
  composicoes?: (ComposicaoDaCamada | null)[];
  /** Índice da camada cuja espessura cada variação troca; null = todas as variações com as mesmas camadas. */
  camadaQueVaria: number | null;
  funcaoDaParede?: FuncaoDaParede;
  marca?: string;
  rodape?: Rodape | null;
  rebaixoMm?: number;
  alturaMm?: number | null;
  inclinacaoPct?: number;
  baseMm?: number;
  /** Estrutura: tipo de peça, seção e material. */
  kind?: PropriedadesDeEstrutura['kind'];
  larguraMm?: number;
  profundidadeMm?: number;
  alturaDaPecaMm?: number;
  circular?: boolean;
  itemCode?: string;
  descricao?: string;
}

/** Uma linha da tabela de variações; `id` null = nova. `espessuraMm` = a da camada que varia. */
export interface VariacaoDaComposicao {
  id: string | null;
  nome: string;
  espessuraMm?: number;
}

/** As camadas desta variação: as do comum com a espessura da camada que varia trocada. */
export function camadasDaVariacao(comum: Pick<ComumDaComposicao, 'camadas' | 'camadaQueVaria'>, v: Pick<VariacaoDaComposicao, 'espessuraMm'>): CamadaParede[] {
  return comum.camadas.map((c, i) => ({ ...c, ...(i === comum.camadaQueVaria && v.espessuraMm !== undefined ? { espessuraMm: v.espessuraMm } : {}) }));
}

/** O que gravar: uma linha completa por variação, com o grupo. */
export function propriedadesDasVariacoesDeComposicao(
  familia: FamiliaDeComposicao,
  grupo: string,
  comum: ComumDaComposicao,
  variacoes: readonly VariacaoDaComposicao[],
): { id: string | null; nome: string; propriedades: PropriedadesDoTipo }[] {
  const g = grupo.trim();
  return variacoes.map((v) => {
    const camadas = camadasDaVariacao(comum, v);
    const soma = somaDasCamadas(camadas);
    const comp = composicoesGravaveis(comum, camadas.length);
    let p: PropriedadesDoTipo;
    switch (familia) {
      case 'PAREDE': {
        const x: PropriedadesDeParede = {
          familia: 'PAREDE',
          funcaoDaParede: comum.funcaoDaParede ?? 'INTERNA',
          camadas,
          ...comp,
          ...(comum.marca?.trim() ? { marca: comum.marca.trim() } : {}),
          ...(comum.camadaQueVaria !== null && comum.camadaQueVaria < camadas.length ? { camadaQueVaria: comum.camadaQueVaria } : {}),
          grupo: g,
        };
        p = x;
        break;
      }
      case 'PISO': {
        const x: PropriedadesDePiso = { familia: 'PISO', camadas, ...comp, ...(comum.rodape !== undefined ? { rodape: comum.rodape } : {}), grupo: g };
        p = x;
        break;
      }
      case 'FORRO': {
        const x: PropriedadesDeForro = { familia: 'FORRO', camadas, ...comp, rebaixoMm: comum.rebaixoMm ?? 0, grupo: g };
        p = x;
        break;
      }
      case 'REVESTIMENTO': {
        const x: PropriedadesDeRevestimento = { familia: 'REVESTIMENTO', camadas, ...comp, alturaMm: comum.alturaMm ?? null, grupo: g };
        p = x;
        break;
      }
      case 'TELHADO': {
        const x: PropriedadesDeTelhado = {
          familia: 'TELHADO',
          inclinacaoPct: comum.inclinacaoPct ?? 30,
          baseMm: comum.baseMm ?? 0,
          espessuraMm: soma || 100,
          ...(camadas.length ? { camadas, ...comp } : {}),
          grupo: g,
        };
        p = x;
        break;
      }
      case 'ESTRUTURA': {
        const kind = comum.kind ?? 'LAJE';
        const x: PropriedadesDeEstrutura = {
          familia: 'ESTRUTURA',
          kind,
          larguraMm: comum.larguraMm ?? 0,
          profundidadeMm: comum.profundidadeMm ?? 0,
          // Na laje, a altura É a soma das camadas (quando declaradas).
          alturaMm: kind === 'LAJE' && camadas.length ? soma : comum.alturaDaPecaMm ?? 0,
          baseMm: comum.baseMm ?? 0,
          circular: !!comum.circular,
          ...(kind === 'LAJE' && camadas.length ? { camadas, ...comp } : {}),
          ...(comum.itemCode?.trim() ? { itemCode: comum.itemCode.trim(), descricao: (comum.descricao ?? '').trim() } : {}),
          grupo: g,
        };
        p = x;
        break;
      }
    }
    return { id: v.id, nome: v.nome.trim(), propriedades: p };
  });
}

/** O primeiro motivo para o Gravar ficar desligado, ou null — a mesma regra de nome de `validarGrupoDoCatalogo`. */
export function validarGrupoDeComposicao(
  familia: FamiliaDeComposicao,
  grupo: string,
  comum: ComumDaComposicao,
  variacoes: readonly VariacaoDaComposicao[],
  todos: readonly Pick<TipoDoCatalogo, 'id' | 'familia' | 'nome'>[],
  excluidos: readonly string[] = [],
): string | null {
  if (!grupo.trim()) return 'Dê um nome ao modelo';
  if (variacoes.length === 0) return 'O modelo precisa de pelo menos uma variação';
  const ids = new Set([...variacoes.map((v) => v.id).filter(Boolean), ...excluidos]);
  const vistos = new Set<string>();
  for (const v of variacoes) {
    const nome = v.nome.trim();
    if (!nome) return 'Dê um nome a cada variação';
    const chave = nome.toLowerCase();
    if (vistos.has(chave)) return `Duas variações com o nome '${nome}'`;
    vistos.add(chave);
    if (todos.some((t) => t.familia === familia && t.nome.trim().toLowerCase() === chave && !ids.has(t.id))) return `Já existe um modelo '${nome}' nesta família`;
    const motivo = validarComposicao(familia, camadasDaVariacao(comum, v));
    if (motivo) return `'${nome}': ${motivo.charAt(0).toLowerCase()}${motivo.slice(1)}`;
  }
  if (familia === 'FORRO' && (!Number.isInteger(comum.rebaixoMm ?? 0) || (comum.rebaixoMm ?? 0) < 0)) return 'Rebaixo em mm inteiros, zero ou mais';
  if (familia === 'REVESTIMENTO' && comum.alturaMm !== null && comum.alturaMm !== undefined && !(Number.isInteger(comum.alturaMm) && comum.alturaMm > 0)) {
    return 'Altura do barrado em mm inteiros, maior que zero (ou "até o teto")';
  }
  if (familia === 'ESTRUTURA' && comum.kind !== 'LAJE' && comum.camadas.length > 0) return 'Só a laje tem camadas';
  return null;
}

// ─── Orientação da parede ─────────────────────────────────────────────────────

export type LadoDaParede = 'ESQUERDA' | 'DIREITA';

/**
 * De que lado da parede fica o LADO DE FORA: o lado sem ambiente. A esquerda é a normal (−uy, ux) do sentido a → b —
 * a mesma em que as camadas são gravadas. Os dois lados com ambiente: o ABERTO para o exterior (varanda, área técnica) é
 * o de fora (18/12/2026); nenhum ou os dois abertos (parede interna), sem ambiente (solta) ou parede curva = null.
 */
export function ladoExterno(model: BlueprintModel, wall: Wall): LadoDaParede | null {
  if (wall.arco) return null;
  const L = Math.hypot(wall.b.x - wall.a.x, wall.b.y - wall.a.y);
  if (L === 0) return null;
  const ux = (wall.b.x - wall.a.x) / L;
  const uy = (wall.b.y - wall.a.y) / L;
  const meio = { x: (wall.a.x + wall.b.x) / 2, y: (wall.a.y + wall.b.y) / 2 };
  const d = wall.thicknessMm / 2 + 100;
  const esquerda = { x: meio.x - uy * d, y: meio.y + ux * d };
  const direita = { x: meio.x + uy * d, y: meio.y - ux * d };
  const espacos = model.spaces.filter((s) => s.levelId === wall.levelId);
  const e = espacos.find((s) => noAmbiente(s, esquerda));
  const r = espacos.find((s) => noAmbiente(s, direita));
  if (e && r) {
    const eAberto = ambienteAberto(model, e);
    if (e === r || eAberto === ambienteAberto(model, r)) return null;
    return eAberto ? 'ESQUERDA' : 'DIREITA';
  }
  if (!e && !r) return null;
  return e ? 'DIREITA' : 'ESQUERDA';
}

const clonar = (camadas: readonly CamadaParede[]) => camadas.map((c) => ({ ...c, ...(c.hachura ? { hachura: { ...c.hachura } } : {}) }));

/**
 * As camadas do modelo (externa → interna) na ordem da parede (esquerda → direita): a externa vai para o lado de fora.
 * Parede interna ou sem lado definido: a 1ª camada à esquerda.
 */
export function camadasOrientadas(model: BlueprintModel, wall: Wall, camadasDoModelo: readonly CamadaParede[]): CamadaParede[] {
  const c = clonar(camadasDoModelo);
  return ladoExterno(model, wall) === 'DIREITA' ? c.reverse() : c;
}

/** A composição da parede de volta na ordem do modelo (externa → interna) — "Criar modelo a partir desta parede". */
export function composicaoDaParede(model: BlueprintModel, wall: Wall): CamadaParede[] {
  const c = clonar(wall.camadas ?? []);
  return ladoExterno(model, wall) === 'DIREITA' ? c.reverse() : c;
}

/** A parede tem as camadas do modelo, em qualquer orientação (a descrição não conta — `assinaturaDasCamadas`). */
export function paredeIgualAoModelo(wall: Pick<Wall, 'camadas'>, camadasDoModelo: readonly CamadaParede[]): boolean {
  if (!wall.camadas?.length) return false;
  const a = assinaturaDasCamadas(wall.camadas);
  return a === assinaturaDasCamadas([...camadasDoModelo]) || a === assinaturaDasCamadas([...camadasDoModelo].reverse());
}

/**
 * Trocar as camadas de UMA parede mantendo a face traçada: `SetWallLayers` + a translação do eixo (com `manterJuncoes`,
 * para a vizinha acompanhar e o anel não abrir) quando a soma muda numa parede traçada pela face. `modelo` ausente =
 * o nome fica como está. É a regra única do painel, do aplicar e do atualizar.
 */
export function comandosDeCamadasMantendoFace(parede: Wall, camadas: CamadaParede[] | null, modelo?: string | null): Command[] {
  const delta = deslocamentoParaManterFace(parede, camadas ? somaDasCamadas(camadas) : parede.thicknessMm);
  const out: Command[] = [{ type: 'SetWallLayers', wallId: parede.id, camadas, ...(modelo !== undefined ? { modelo } : {}) }];
  if (delta.x !== 0 || delta.y !== 0) {
    out.push({ type: 'TranslateEntities', wallIds: [parede.id], boundaryIds: [], structuralIds: [], delta, manterJuncoes: true });
  }
  return out;
}

/** Aplicar o modelo a TODAS as paredes escolhidas: num lote só (um Ctrl+Z), cada uma mantendo a face traçada. */
export function comandosParaAplicarModeloDeParede(
  model: BlueprintModel,
  wallIds: readonly string[],
  nome: string,
  camadasDoModelo: readonly CamadaParede[],
): Command[] {
  const porId = new Map(model.walls.map((w) => [w.id, w]));
  return comandosDeCamadasEmVarias(
    [...new Set(wallIds)].flatMap((id) => {
      const w = porId.get(id);
      return w && !w.arco ? [{ w, camadas: camadasOrientadas(model, w, camadasDoModelo), modelo: nome }] : [];
    }),
  );
}

/** O `comandosDeCamadasMantendoFace` de várias: as camadas num comando só (uma remontagem dos ambientes), depois as translações. */
function comandosDeCamadasEmVarias(paredes: readonly { w: Wall; camadas: CamadaParede[]; modelo: string }[]): Command[] {
  const umaAUma = paredes.flatMap((p) => comandosDeCamadasMantendoFace(p.w, p.camadas, p.modelo));
  if (paredes.length <= 1) return umaAUma;
  return [
    { type: 'SetWallsLayers', paredes: paredes.map((p) => ({ wallId: p.w.id, camadas: p.camadas, modelo: p.modelo })) },
    ...umaAUma.filter((c) => c.type !== 'SetWallLayers'),
  ];
}

// ─── Quem usa o modelo e atualizar as peças ───────────────────────────────────

/**
 * A peça é editada à mão? A cópia do pavimento-tipo e a cópia de instância de grupo NÃO: o kernel recusa editá-las
 * (`LEVEL_LINKED`) e elas seguem a origem pela sincronização — contá-las inflaria "N peças", e mandá-las no lote
 * derrubaria a atualização inteira (revisão final, 13/12/2026).
 */
export function pecaEditavel(model: BlueprintModel): (p: { levelId?: string; uid?: string }) => boolean {
  const vinculados = new Set(model.levels.filter((l) => l.tipoDeId !== undefined).map((l) => l.id));
  const copias = (model.grupos ?? []).some((g) => g.instancias.length > 0) ? copiasDeInstancia(model) : null;
  return (p) => !(p.levelId && vinculados.has(p.levelId)) && !(p.uid && copias?.has(p.uid as never));
}

/** Quantas peças do desenho levam algum destes nomes de modelo, na família (as editáveis — sem as cópias vinculadas). */
export function pecasComModeloDeComposicao(model: BlueprintModel, familia: FamiliaDeComposicao, nomes: readonly string[]): number {
  const ok = pecaEditavel(model);
  const tem = (n: string | undefined) => !!n && nomes.includes(n);
  switch (familia) {
    case 'PAREDE':
      return model.walls.filter((w) => ok(w) && tem(w.modelo)).length;
    case 'ESTRUTURA':
      return model.structures.filter((s) => ok(s) && tem(s.modelo)).length;
    case 'TELHADO':
      return model.roofs.filter((r) => ok(r) && tem(r.modelo)).length;
    case 'PISO':
      return model.labels.filter((l) => ok(l) && tem(l.acabamentos?.modeloDoPiso)).length;
    case 'FORRO':
      return model.labels.filter((l) => ok(l) && tem(l.acabamentos?.modeloDoForro)).length;
    case 'REVESTIMENTO':
      return model.labels.filter((l) => ok(l) && tem(l.acabamentos?.parede?.modelo)).length + (model.revestimentos ?? []).filter((r) => ok(r) && tem(r.modelo)).length;
  }
}

export interface ParDeComposicao {
  antes: ModeloDoCatalogo;
  depois: ModeloDoCatalogo;
}

const iguaisCamadas = (a: readonly CamadaParede[] | undefined, b: readonly CamadaParede[] | undefined) =>
  assinaturaDasCamadas(a?.length ? [...a] : undefined) === assinaturaDasCamadas(b?.length ? [...b] : undefined);
const mesmo = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Os comandos (num lote) que levam as peças de cada `antes` ao `depois`, pela regra do override: peça igual ao modelo
 * antigo (camadas e os campos da família; na parede, em qualquer orientação) segue o novo e leva o nome novo; peça
 * diferente fica como está e é contada em `ajustadas`. A parede mantém a orientação que tinha — e, quando o modelo
 * antigo é simétrico (não diz de que lado era a face externa), o modelo novo é orientado pelo ambiente. Cópias
 * vinculadas (pavimento-tipo, instância de grupo) ficam de fora: seguem a origem pela sincronização.
 */
export function comandosParaAtualizarComposicoes(
  model: BlueprintModel,
  familia: FamiliaDeComposicao,
  pares: readonly ParDeComposicao[],
): { comandos: Command[]; pecas: number; ajustadas: number } {
  const comandos: Command[] = [];
  let pecas = 0;
  let ajustadas = 0;
  const ok = pecaEditavel(model);
  const parDe = (nome: string | undefined) => (nome ? pares.find((p) => p.antes.nome === nome) : undefined);

  if (familia === 'PAREDE') {
    const paredes: { w: Wall; camadas: CamadaParede[]; modelo: string }[] = [];
    for (const w of model.walls) {
      if (!ok(w)) continue;
      const par = parDe(w.modelo);
      if (!par) continue;
      pecas++;
      const antes = camadasDoModelo(par.antes.propriedades);
      const depois = camadasDoModelo(par.depois.propriedades);
      if (!w.camadas?.length || !depois.length) {
        ajustadas++;
        continue;
      }
      const a = assinaturaDasCamadas(w.camadas);
      const direto = a === assinaturaDasCamadas([...antes]);
      const invertido = !direto && a === assinaturaDasCamadas([...antes].reverse());
      if (!direto && !invertido) {
        ajustadas++;
        continue;
      }
      const simetrico = assinaturaDasCamadas([...antes]) === assinaturaDasCamadas([...antes].reverse());
      const camadas = simetrico ? camadasOrientadas(model, w, depois) : invertido ? clonar(depois).reverse() : clonar(depois);
      paredes.push({ w, camadas, modelo: par.depois.nome });
    }
    return { comandos: comandosDeCamadasEmVarias(paredes), pecas, ajustadas };
  }

  if (familia === 'ESTRUTURA') {
    for (const s of model.structures) {
      if (!ok(s)) continue;
      const par = parDe(s.modelo);
      if (!par || par.antes.propriedades.familia !== 'ESTRUTURA' || par.depois.propriedades.familia !== 'ESTRUTURA') continue;
      pecas++;
      const antes = par.antes.propriedades;
      const depois = par.depois.propriedades;
      const igual = iguaisCamadas(s.camadas, antes.camadas) && mesmo(s.itemCode, antes.itemCode);
      if (!igual) {
        ajustadas++;
        continue;
      }
      comandos.push({
        type: 'SetStructuralProps',
        structuralId: s.id,
        ...(s.kind === 'LAJE' ? { camadas: depois.camadas?.length ? clonar(depois.camadas) : null } : {}),
        itemCode: depois.itemCode ?? null,
        descricao: depois.itemCode ? depois.descricao ?? null : null,
        modelo: par.depois.nome,
      });
    }
    return { comandos, pecas, ajustadas };
  }

  if (familia === 'TELHADO') {
    for (const r of model.roofs) {
      if (!ok(r)) continue;
      const par = parDe(r.modelo);
      if (!par || par.antes.propriedades.familia !== 'TELHADO' || par.depois.propriedades.familia !== 'TELHADO') continue;
      pecas++;
      if (!iguaisCamadas(r.camadas, par.antes.propriedades.camadas)) {
        ajustadas++;
        continue;
      }
      const depois = par.depois.propriedades;
      comandos.push({
        type: 'SetAguaProps',
        aguaId: r.id,
        camadas: depois.camadas?.length ? clonar(depois.camadas) : null,
        ...(depois.camadas?.length ? {} : { espessuraMm: depois.espessuraMm }),
        modelo: par.depois.nome,
      });
    }
    return { comandos, pecas, ajustadas };
  }

  // PISO, FORRO e REVESTIMENTO moram nos acabamentos da etiqueta; o revestimento também nos trechos.
  for (const l of model.labels) {
    const a = l.acabamentos;
    if (!a || !ok(l)) continue;
    let novo: AcabamentosDoAmbiente | null = null;
    if (familia === 'PISO') {
      const par = parDe(a.modeloDoPiso);
      if (!par || par.antes.propriedades.familia !== 'PISO' || par.depois.propriedades.familia !== 'PISO') continue;
      pecas++;
      const antes = par.antes.propriedades;
      const depois = par.depois.propriedades;
      const rodapeIgual = antes.rodape === undefined || mesmo(a.rodape, antes.rodape);
      if (!iguaisCamadas(a.piso, antes.camadas) || !rodapeIgual) {
        ajustadas++;
        continue;
      }
      novo = { ...a, piso: clonar(depois.camadas), modeloDoPiso: par.depois.nome };
      if (depois.rodape !== undefined) novo.rodape = depois.rodape ? { ...depois.rodape } : null;
    } else if (familia === 'FORRO') {
      const par = parDe(a.modeloDoForro);
      if (!par || par.antes.propriedades.familia !== 'FORRO' || par.depois.propriedades.familia !== 'FORRO') continue;
      pecas++;
      const antes = par.antes.propriedades;
      const depois = par.depois.propriedades;
      if (!a.forro || !iguaisCamadas(a.forro.camadas, antes.camadas) || a.forro.rebaixoMm !== antes.rebaixoMm) {
        ajustadas++;
        continue;
      }
      novo = { ...a, forro: { camadas: clonar(depois.camadas), rebaixoMm: depois.rebaixoMm }, modeloDoForro: par.depois.nome };
    } else if (familia === 'REVESTIMENTO') {
      const par = parDe(a.parede?.modelo);
      if (!par || !a.parede || par.antes.propriedades.familia !== 'REVESTIMENTO' || par.depois.propriedades.familia !== 'REVESTIMENTO') continue;
      pecas++;
      const antes = par.antes.propriedades;
      const depois = par.depois.propriedades;
      if (!iguaisCamadas(a.parede.camadas, antes.camadas) || a.parede.topoMm !== antes.alturaMm) {
        ajustadas++;
        continue;
      }
      novo = { ...a, parede: { camadas: clonar(depois.camadas), baseMm: a.parede.baseMm, topoMm: depois.alturaMm, modelo: par.depois.nome } };
    }
    if (novo) comandos.push({ type: 'SetSpaceLabelProps', labelId: l.id, acabamentos: novo });
  }
  if (familia === 'REVESTIMENTO') {
    for (const r of model.revestimentos ?? []) {
      if (!ok(r)) continue;
      const par = parDe(r.modelo);
      if (!par || par.antes.propriedades.familia !== 'REVESTIMENTO' || par.depois.propriedades.familia !== 'REVESTIMENTO') continue;
      pecas++;
      const antes = par.antes.propriedades;
      const depois = par.depois.propriedades;
      if (!iguaisCamadas(r.camadas, antes.camadas)) {
        ajustadas++;
        continue;
      }
      // A faixa do trecho segue o modelo só quando era a do modelo — o azulejo atrás da pia, ajustado, fica.
      comandos.push({
        type: 'SetRevestimentoProps',
        revestimentoId: r.id,
        camadas: clonar(depois.camadas),
        ...(r.topoMm === antes.alturaMm ? { topoMm: depois.alturaMm } : {}),
        modelo: par.depois.nome,
      });
    }
  }
  return { comandos, pecas, ajustadas };
}

// ─── Gravar o grupo e perguntar ───────────────────────────────────────────────

export interface GravacaoDeComposicao {
  familia: FamiliaDeComposicao;
  organizationId?: string | null;
  criar: ModeloDoCatalogo[];
  atualizar: { id: string; nome: string; propriedades: PropriedadesDoTipo; antes: ModeloDoCatalogo }[];
  excluir: string[];
}

/** O mesmo fluxo de `gravarGrupoDoCatalogo`: exclui, atualiza, cria; depois pergunta e atualiza as peças num lote. */
export async function gravarGrupoDeComposicao(g: GravacaoDeComposicao, deps: DepsDaGravacaoDoCatalogo): Promise<void> {
  for (const id of g.excluir) await deps.excluir(id);
  for (const a of g.atualizar) await deps.atualizar(a.id, a.nome, a.propriedades);
  if (g.criar.length > 0) await deps.criar(g.criar);

  const model = deps.model();
  const pares: ParDeComposicao[] = g.atualizar.map((a) => ({ antes: a.antes, depois: { nome: a.nome, propriedades: a.propriedades } }));
  if (!model || pares.length === 0) return;
  const pecas = pecasComModeloDeComposicao(model, g.familia, pares.map((p) => p.antes.nome));
  if (pecas === 0) return;
  const primeira = g.atualizar[0];
  const modelo = (primeira.propriedades as { grupo?: string }).grupo ?? primeira.nome;
  if (!(await deps.perguntar(pecas, modelo))) return;
  const r = comandosParaAtualizarComposicoes(deps.model() ?? model, g.familia, pares);
  const recusa = r.comandos.length > 0 ? deps.tentarLote(r.comandos) : null;
  if (recusa) {
    deps.avisar(`O modelo foi gravado, mas o desenho recusou a atualização das peças (${recusa}) — elas ficaram como estavam.`);
    return;
  }
  if (r.ajustadas > 0) deps.avisar(`${r.ajustadas} peça(s) ajustada(s) à mão ficaram como estavam.`);
}

/** Um grupo do total por modelo de parede: `modelo: null` = as paredes sem modelo. */
export interface TotalDoModeloDeParede {
  modelo: string | null;
  paredes: number;
  comprimentoM: number;
  /** m² de UMA face, líquida (vãos e estrutura descontados) — a mesma área do resumo, por modelo. */
  areaFaceM2: number;
}

/**
 * QUANTITATIVOS › total por MODELO DE PAREDE (13/12/2026): só o que se CONSTRÓI (fase NOVO), um grupo por modelo em
 * ordem de nome e "sem modelo" por último. Nenhuma parede com modelo = lista vazia (a tela não mostra o bloco).
 */
export function totaisPorModeloDeParede(
  paredes: readonly { modelo?: string; fase?: string; comprimentoM: number; areaFaceLiquidaM2: number }[],
): TotalDoModeloDeParede[] {
  const novas = paredes.filter((p) => !p.fase || p.fase === 'NOVO');
  if (!novas.some((p) => p.modelo)) return [];
  const grupos = new Map<string | null, TotalDoModeloDeParede>();
  for (const p of novas) {
    const chave = p.modelo || null;
    const g = grupos.get(chave) ?? { modelo: chave, paredes: 0, comprimentoM: 0, areaFaceM2: 0 };
    g.paredes++;
    g.comprimentoM += p.comprimentoM;
    g.areaFaceM2 += p.areaFaceLiquidaM2;
    grupos.set(chave, g);
  }
  return [...grupos.values()].sort((a, b) => (a.modelo === null ? 1 : b.modelo === null ? -1 : a.modelo.localeCompare(b.modelo, 'pt-BR', { numeric: true })));
}
