/**
 * PRANCHAS (20/09/2026, roadmap E8.3) — a parte PURA: o TEMPLATE DE PRANCHA da
 * organização (formato, escalas, carimbo com campos), o PLANO DO CONJUNTO
 * (índice + planta por pavimento + cortes + elevações + ampliações + tabelas,
 * numeradas), o recorte do modelo por pavimento e a AMPLIAÇÃO (callout: um
 * retângulo do modelo a escala maior).
 *
 * ─── O QUE É DERIVADO E O QUE É DECLARADO ───────────────────────────────────
 *
 * O conjunto é DERIVADO do modelo publicado + template: um pavimento a mais é
 * uma prancha a mais, um corte novo é uma folha nova, um banheiro nomeado vira
 * ampliação. Nada disto entra no payload — prancha é saída, não desenho. O
 * template é da ORGANIZAÇÃO (JSONB sanitizado em `templateDePranchaDaColuna`),
 * como o template de vista (E8.2) e o tipo de parede.
 */
import { temClimatizacaoNoPavimento } from './blueprintPranchaClimatizacao';
import { temMateriaisDeClimatizacao } from './blueprintMateriaisClimatizacao';
import { temMateriaisDeIncendio } from './blueprintListaDeMateriaisIncendio';
import { temIncendioNoPavimento, type FamiliaDeIncendio } from './blueprintPranchaIncendio';

const ROTULO_CURTO_DA_FAMILIA: Record<FamiliaDeIncendio, string> = { HIDRANTES: 'hidrantes', SPRINKLERS: 'sprinklers', PREVENTIVO: 'preventivo' };
import { DISCIPLINAS_DA_REDE, temRedeNoPavimento, type RedeDaPrancha } from './blueprintPranchaHidro';
import { colunasDoModelo } from './blueprintEsquemaVertical';
import { temEsquemaVerticalEletrico } from './blueprintEsquemaVerticalEletrico';
import { ROTULO_DO_RECORTE, categoriaDoPonto, type RecorteEletrico } from './blueprintRecorteEletrico';
import type { BlueprintModel, ObjectId, Point, TipoDeAmbiente } from './blueprintKernel';
import { enquadrar, ESCALAS, PAPEIS, type Enquadramento, type Papel } from './blueprintExport';

export type PapelId = 'A4' | 'A3' | 'A2' | 'A1' | 'A0';

export interface CampoDoCarimbo {
  rotulo: string;
  valor: string;
}
export interface CarimboDoTemplate {
  empresa: string;
  responsavel: string;
  /** CAU/CREA. */
  registro: string;
  cliente: string;
  endereco: string;
  /** Prefixo da numeração: "A" → A-01, A-02… */
  prefixo: string;
  /** Campos livres, na ordem (ex.: "Fase: Executivo"). Máximo 6. */
  camposExtras: CampoDoCarimbo[];
}
export interface InclusaoNoConjunto {
  indice: boolean;
  plantas: boolean;
  cortes: boolean;
  elevacoes: boolean;
  ampliacoes: boolean;
  tabelas: boolean;
  eletrica: boolean;
  /** E8.4: a planta HUMANIZADA por pavimento (venda). Ausente em templates anteriores → falso. */
  humanizada: boolean;
  /** A1: a planta TOPOGRÁFICA do imóvel (malha de coordenadas, vértices, roteiro). Ausente em templates anteriores → falso. */
  topografica?: boolean;
  /** A4: a planta no PADRÃO INCRA (códigos dos vértices, coordenadas geodésicas, tipos de limite). Ausente → falso. */
  incra?: boolean;
  /** E2.1 (hidrossanitário): a planta de ÁGUA (fria e quente) por pavimento. Ausente → falso. */
  hidraulica?: boolean;
  /** E2.1: a planta de ESGOTO por pavimento. Ausente → falso. */
  sanitaria?: boolean;
  /**
   * E5.1: com `eletrica`, DUAS plantas por pavimento — iluminação e tomadas/força
   * — no lugar da unificada. Ausente → falso (a unificada, como sempre foi).
   */
  eletricaSeparada?: boolean;
  /** E8.1 (incêndio): as plantas de hidrantes, sprinklers e preventivo por pavimento + a folha de legenda e quadro-resumo. Ausente → falso. */
  incendio?: boolean;
  /** E8 (climatização, 07/10/2026): a planta de climatização por pavimento + a legenda/quadro-resumo e a folha de isométrico e detalhes. Ausente → falso. */
  climatizacao?: boolean;
}
export interface TemplateDePrancha {
  papel: PapelId;
  paisagem: boolean;
  denominadorPlanta: number;
  denominadorCortes: number;
  /** A escala da AMPLIAÇÃO (callout) dos ambientes molhados. */
  denominadorAmpliacao: number;
  cotas: boolean;
  carimbo: CarimboDoTemplate;
  incluir: InclusaoNoConjunto;
}

export const TEMPLATE_DE_PRANCHA_PADRAO: TemplateDePrancha = {
  papel: 'A1',
  paisagem: true,
  denominadorPlanta: 50,
  denominadorCortes: 50,
  denominadorAmpliacao: 25,
  cotas: true,
  carimbo: { empresa: '', responsavel: '', registro: '', cliente: '', endereco: '', prefixo: 'A', camposExtras: [] },
  incluir: { indice: true, plantas: true, cortes: true, elevacoes: true, ampliacoes: true, tabelas: true, eletrica: false, humanizada: false, topografica: false, hidraulica: false, sanitaria: false, eletricaSeparada: false },
};

export interface TemplateDePranchaSalvo {
  id: string;
  organizationId: string;
  nome: string;
  template: TemplateDePrancha;
  active: boolean;
  deFabrica?: boolean;
}

export const TEMPLATES_DE_PRANCHA_DE_FABRICA: readonly TemplateDePranchaSalvo[] = [
  { id: 'fab:a1-50', organizationId: '', nome: 'A1 · 1:50 (padrão)', template: TEMPLATE_DE_PRANCHA_PADRAO, active: true, deFabrica: true },
  { id: 'fab:a3-100', organizationId: '', nome: 'A3 · 1:100 (estudo)', template: { ...TEMPLATE_DE_PRANCHA_PADRAO, papel: 'A3', denominadorPlanta: 100, denominadorCortes: 100, denominadorAmpliacao: 50, cotas: false, incluir: { ...TEMPLATE_DE_PRANCHA_PADRAO.incluir, ampliacoes: false, tabelas: false } }, active: true, deFabrica: true },
  { id: 'fab:a0-50-exec', organizationId: '', nome: 'A0 · 1:50 (executivo + instalações)', template: { ...TEMPLATE_DE_PRANCHA_PADRAO, papel: 'A0', incluir: { ...TEMPLATE_DE_PRANCHA_PADRAO.incluir, eletrica: true, hidraulica: true, sanitaria: true } }, active: true, deFabrica: true },
];

const bool = (v: unknown, p: boolean) => (typeof v === 'boolean' ? v : p);
const texto = (v: unknown, p: string, max = 120) => (typeof v === 'string' ? v.slice(0, max) : p);
const escala = (v: unknown, p: number) => (typeof v === 'number' && ESCALAS.includes(v) ? v : p);

/** Sanitiza o JSONB: chave estranha cai, ausente ganha o padrão, escala fora da lista volta ao padrão. */
export function templateDePranchaDaColuna(raw: unknown): TemplateDePrancha {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const c = (o.carimbo && typeof o.carimbo === 'object' ? o.carimbo : {}) as Record<string, unknown>;
  const i = (o.incluir && typeof o.incluir === 'object' ? o.incluir : {}) as Record<string, unknown>;
  const P = TEMPLATE_DE_PRANCHA_PADRAO;
  const extras = Array.isArray(c.camposExtras)
    ? c.camposExtras
        .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object')
        .map((x) => ({ rotulo: texto(x.rotulo, '', 40), valor: texto(x.valor, '', 80) }))
        .filter((x) => x.rotulo)
        .slice(0, 6)
    : [];
  return {
    papel: (['A4', 'A3', 'A2', 'A1', 'A0'] as PapelId[]).includes(o.papel as PapelId) ? (o.papel as PapelId) : P.papel,
    paisagem: bool(o.paisagem, P.paisagem),
    denominadorPlanta: escala(o.denominadorPlanta, P.denominadorPlanta),
    denominadorCortes: escala(o.denominadorCortes, P.denominadorCortes),
    denominadorAmpliacao: escala(o.denominadorAmpliacao, P.denominadorAmpliacao),
    cotas: bool(o.cotas, P.cotas),
    carimbo: {
      empresa: texto(c.empresa, ''),
      responsavel: texto(c.responsavel, ''),
      registro: texto(c.registro, '', 40),
      cliente: texto(c.cliente, ''),
      endereco: texto(c.endereco, '', 160),
      prefixo: texto(c.prefixo, 'A', 4).trim() || 'A',
      camposExtras: extras,
    },
    incluir: Object.fromEntries((Object.keys(P.incluir) as (keyof InclusaoNoConjunto)[]).map((k) => [k, bool(i[k], P.incluir[k] ?? false)])) as unknown as InclusaoNoConjunto,
  };
}

export function papelDoTemplate(t: TemplateDePrancha): Papel {
  const base = PAPEIS.find((p) => p.id === t.papel) ?? PAPEIS[3];
  // Os PAPEIS são retrato; paisagem troca os lados.
  return t.paisagem ? { id: base.id, larguraMm: base.alturaMm, alturaMm: base.larguraMm } : base;
}

export interface Recorte {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export type TipoDePrancha = 'INDICE' | 'PLANTA' | 'HUMANIZADA' | 'ELETRICA' | 'QUADRO_DE_CARGAS' | 'UNIFILAR' | 'ESQUEMA_ELETRICO' | 'MATERIAIS_ELETRICA' | 'CORTE' | 'ELEVACAO' | 'AMPLIACAO' | 'TABELAS' | 'TOPOGRAFICA' | 'INCRA' | 'HIDRAULICA' | 'SANITARIA' | 'DETALHES_HIDRO' | 'ESQUEMA_HIDRO' | 'INCENDIO' | 'LEGENDA_INCENDIO' | 'PRESSOES_INCENDIO' | 'DETALHES_INCENDIO' | 'MATERIAIS_INCENDIO' | 'CLIMATIZACAO' | 'LEGENDA_CLIMATIZACAO' | 'DETALHES_CLIMATIZACAO' | 'MATERIAIS_CLIMATIZACAO';

export interface PranchaPlanejada {
  /** "A-01". */
  numero: string;
  tipo: TipoDePrancha;
  titulo: string;
  denominador: number;
  levelId?: ObjectId;
  corteId?: ObjectId;
  direcao?: 'FRENTE' | 'FUNDOS' | 'LATERAL_DIREITA' | 'LATERAL_ESQUERDA';
  /** Só na AMPLIAÇÃO: o retângulo do modelo, em mm. */
  recorte?: Recorte;
  /** Só na AMPLIAÇÃO: o ambiente ampliado. */
  spaceId?: ObjectId;
  /** E5.1: só na ELÉTRICA separada — qual das duas plantas é esta. */
  recorteEletrico?: RecorteEletrico;
  /** E8.1: só na de INCÊNDIO — qual família. */
  familiaDeIncendio?: FamiliaDeIncendio;
  /** Só na AMPLIAÇÃO nascida de uma VISTA DEPENDENTE (P2.17). */
  vistaDependenteId?: ObjectId;
}

const TIPOS_QUE_AMPLIAM: TipoDeAmbiente[] = ['BANHEIRO', 'COZINHA_SERVICO'];
const FOLGA_DA_AMPLIACAO_MM = 600;

function bboxDoAnel(anel: readonly Point[], folga: number): Recorte {
  const xs = anel.map((p) => p.x);
  const ys = anel.map((p) => p.y);
  return { minX: Math.min(...xs) - folga, minY: Math.min(...ys) - folga, maxX: Math.max(...xs) + folga, maxY: Math.max(...ys) + folga };
}

/**
 * O CONJUNTO derivado do modelo + template: índice, planta por pavimento
 * (numeradas de baixo para cima), planta elétrica por pavimento (opcional),
 * cortes na ordem do modelo, as quatro elevações, ampliações dos ambientes
 * molhados (tipo BANHEIRO / COZINHA_SERVICO, com folga de 60 cm) e as tabelas.
 */
export function planejarConjunto(model: BlueprintModel, t: TemplateDePrancha): PranchaPlanejada[] {
  const out: PranchaPlanejada[] = [];
  const niveis = [...model.levels].sort((a, b) => a.elevationMm - b.elevationMm);
  const numerar = (p: Omit<PranchaPlanejada, 'numero'>) => {
    out.push({ ...p, numero: `${t.carimbo.prefixo}-${String(out.length + 1).padStart(2, '0')}` });
  };
  if (t.incluir.indice) numerar({ tipo: 'INDICE', titulo: 'Índice de pranchas', denominador: 0 });
  // A1: a topográfica vem logo após o índice — é a folha do IMÓVEL, antes das do edifício.
  if (t.incluir.topografica && model.boundaries.some((b) => b.kind === 'TERRENO')) {
    numerar({ tipo: 'TOPOGRAFICA', titulo: 'Planta topográfica do imóvel', denominador: 0 });
  }
  if (t.incluir.incra && model.boundaries.some((b) => b.kind === 'TERRENO')) {
    numerar({ tipo: 'INCRA', titulo: 'Planta do imóvel — padrão INCRA', denominador: 0 });
  }
  if (t.incluir.plantas) {
    for (const n of niveis) {
      if (!model.walls.some((w) => w.levelId === n.id)) continue;
      numerar({ tipo: 'PLANTA', titulo: `Planta — ${n.name}`, denominador: t.denominadorPlanta, levelId: n.id });
    }
  }
  // E8.4: a humanizada vem logo depois das plantas técnicas, pavimento a pavimento.
  if (t.incluir.humanizada) {
    for (const n of niveis) {
      if (!model.walls.some((w) => w.levelId === n.id)) continue;
      numerar({ tipo: 'HUMANIZADA', titulo: `Planta humanizada — ${n.name}`, denominador: t.denominadorPlanta, levelId: n.id });
    }
  }
  if (t.incluir.eletrica) {
    let alguma = false;
    for (const n of niveis) {
      if (!(model.terminais ?? []).some((x) => x.levelId === n.id) && !(model.quadros ?? []).some((q) => q.levelId === n.id)) continue;
      if (t.incluir.eletricaSeparada) {
        // E5.1: duas plantas — luz e tomadas/força —, cada uma só quando o pavimento tem algo dela.
        for (const recorte of ['ILUMINACAO', 'FORCA'] as const) {
          const tem = (model.terminais ?? []).some((x) => x.levelId === n.id && x.disciplina === 'ELETRICA' && categoriaDoPonto(x.tipoEletrico) === recorte);
          if (tem) numerar({ tipo: 'ELETRICA', titulo: `${ROTULO_DO_RECORTE[recorte]} — ${n.name}`, denominador: t.denominadorPlanta, levelId: n.id, recorteEletrico: recorte });
        }
      } else {
        numerar({ tipo: 'ELETRICA', titulo: `Elétrica — ${n.name}`, denominador: t.denominadorPlanta, levelId: n.id });
      }
      alguma = true;
    }
    // O quadro de cargas e o unifilar são do DESENHO inteiro: uma folha cada, depois das plantas elétricas.
    if (alguma && (model.circuitos ?? []).length > 0) {
      numerar({ tipo: 'QUADRO_DE_CARGAS', titulo: 'Quadro de cargas', denominador: 0 });
      numerar({ tipo: 'UNIFILAR', titulo: 'Diagrama unifilar', denominador: 0 });
      // E4.5: o esquema vertical elétrico só quando há o que cortar — hierarquia, quadros em mais de um pavimento ou prumada.
      if (temEsquemaVerticalEletrico(model)) numerar({ tipo: 'ESQUEMA_ELETRICO', titulo: 'Esquema vertical elétrico', denominador: 0 });
      // E5.2: a lista de materiais, fechando o bloco elétrico.
      numerar({ tipo: 'MATERIAIS_ELETRICA', titulo: 'Lista de materiais — elétrica', denominador: 0 });
    }
  }
  // HIDROSSANITÁRIO (E2.1, 28/09/2026): planta de água e de esgoto por pavimento
  // que TEM a rede, e uma folha de legenda e detalhes do desenho inteiro.
  {
    let alguma = false;
    if (t.incluir.hidraulica) {
      for (const n of niveis) {
        if (!temRedeNoPavimento(model, n.id, 'AGUA')) continue;
        numerar({ tipo: 'HIDRAULICA', titulo: `Hidráulica (água fria e quente) — ${n.name}`, denominador: t.denominadorPlanta, levelId: n.id });
        alguma = true;
      }
    }
    if (t.incluir.sanitaria) {
      for (const n of niveis) {
        if (!temRedeNoPavimento(model, n.id, 'ESGOTO')) continue;
        numerar({ tipo: 'SANITARIA', titulo: `Esgoto sanitário — ${n.name}`, denominador: t.denominadorPlanta, levelId: n.id });
        alguma = true;
      }
    }
    if (alguma) numerar({ tipo: 'DETALHES_HIDRO', titulo: 'Legenda e detalhes hidrossanitários', denominador: 0 });
    // E2.3: o esquema vertical, quando há coluna das redes pedidas.
    const redes = redesDoTemplate(t);
    if (alguma && temColunaDasRedes(model, redes)) numerar({ tipo: 'ESQUEMA_HIDRO', titulo: 'Esquema vertical hidrossanitário', denominador: 0 });
  }
  // INCÊNDIO (E8.1, 01/10/2026): por pavimento, as famílias que ele TEM, e a folha de legenda/quadro-resumo.
  if (t.incluir.incendio) {
    let alguma = false;
    for (const familia of ['HIDRANTES', 'SPRINKLERS', 'PREVENTIVO'] as const) {
      for (const n of niveis) {
        if (!temIncendioNoPavimento(model, n.id, familia)) continue;
        numerar({ tipo: 'INCENDIO', titulo: `Incêndio — ${ROTULO_CURTO_DA_FAMILIA[familia]} — ${n.name}`, denominador: t.denominadorPlanta, levelId: n.id, familiaDeIncendio: familia });
        alguma = true;
      }
    }
    if (alguma) numerar({ tipo: 'LEGENDA_INCENDIO', titulo: 'Incêndio — quadro-resumo e legenda', denominador: 0 });
    // E8.2: a planilha de pressões, quando há rede para calcular.
    if ((model.trechos ?? []).some((x) => x.disciplina === 'INCENDIO')) {
      numerar({ tipo: 'PRESSOES_INCENDIO', titulo: 'Incêndio — planilha de pressões e curva da bomba', denominador: 0 });
      // E8.3: isométrico da rede, esquema vertical das colunas e detalhes típicos.
      numerar({ tipo: 'DETALHES_INCENDIO', titulo: 'Incêndio — isométrico, esquema vertical e detalhes', denominador: 0 });
    }
    // E9.1: a lista de materiais de incêndio, quando há tubo ou peça.
    if (temMateriaisDeIncendio(model)) numerar({ tipo: 'MATERIAIS_INCENDIO', titulo: 'Lista de materiais — incêndio', denominador: 0 });
  }
  // CLIMATIZAÇÃO (E8 da climatização, 07/10/2026): uma planta por pavimento que TEM linha, dreno, duto ou peça; a legenda; o isométrico e os detalhes.
  if (t.incluir.climatizacao) {
    let alguma = false;
    for (const n of niveis) {
      if (!temClimatizacaoNoPavimento(model, n.id)) continue;
      numerar({ tipo: 'CLIMATIZACAO', titulo: `Climatização — ${n.name}`, denominador: t.denominadorPlanta, levelId: n.id });
      alguma = true;
    }
    if (alguma) {
      numerar({ tipo: 'LEGENDA_CLIMATIZACAO', titulo: 'Climatização — quadro-resumo e legenda', denominador: 0 });
      numerar({ tipo: 'DETALHES_CLIMATIZACAO', titulo: 'Climatização — isométrico e detalhes típicos', denominador: 0 });
    }
    // E9.3: a lista de materiais da climatização, quando há tubo, duto ou peça.
    if (temMateriaisDeClimatizacao(model)) numerar({ tipo: 'MATERIAIS_CLIMATIZACAO', titulo: 'Lista de materiais — climatização', denominador: 0 });
  }
  if (t.incluir.cortes) {
    for (const c of model.sections ?? []) numerar({ tipo: 'CORTE', titulo: `Corte ${c.rotulo}`, denominador: t.denominadorCortes, corteId: c.id });
  }
  if (t.incluir.elevacoes && model.walls.length > 0) {
    const nomes: Record<NonNullable<PranchaPlanejada['direcao']>, string> = { FRENTE: 'Fachada frontal', FUNDOS: 'Fachada de fundos', LATERAL_ESQUERDA: 'Fachada lateral esquerda', LATERAL_DIREITA: 'Fachada lateral direita' };
    for (const d of ['FRENTE', 'FUNDOS', 'LATERAL_ESQUERDA', 'LATERAL_DIREITA'] as const) numerar({ tipo: 'ELEVACAO', titulo: nomes[d], denominador: t.denominadorCortes, direcao: d });
  }
  if (t.incluir.ampliacoes) {
    const etiquetaDe = (uid?: string) => (uid ? (model.labels ?? []).find((l) => l.uid === uid) : undefined);
    for (const n of niveis) {
      for (const s of model.spaces.filter((x) => x.levelId === n.id)) {
        const tipo = etiquetaDe(s.labelUid)?.tipoDeAmbiente ?? null;
        if (!tipo || !TIPOS_QUE_AMPLIAM.includes(tipo)) continue;
        numerar({ tipo: 'AMPLIACAO', titulo: `Ampliação — ${s.name ?? 'Ambiente'} (${n.name})`, denominador: t.denominadorAmpliacao, levelId: n.id, spaceId: s.id, recorte: bboxDoAnel(s.ring, FOLGA_DA_AMPLIACAO_MM) });
      }
    }
  }
  // VISTAS DEPENDENTES (P2.17): cada recorte nomeado vira uma prancha na escala
  // dele, depois das ampliações automáticas — é o desenhista quem decidiu o
  // recorte e a escala, então entram sempre que as ampliações entram.
  if (t.incluir.ampliacoes) {
    for (const n of niveis) {
      for (const v of (model.vistasDependentes ?? []).filter((x) => x.levelId === n.id)) {
        numerar({ tipo: 'AMPLIACAO', titulo: `${v.nome} (${n.name})`, denominador: v.denominador, levelId: n.id, recorte: { ...v.recorte }, vistaDependenteId: v.id });
      }
    }
  }
  if (t.incluir.tabelas && model.spaces.length > 0) numerar({ tipo: 'TABELAS', titulo: 'Quadro de áreas e de esquadrias', denominador: 0 });
  return out;
}

export function rotuloDaEscala(denominador: number): string {
  return denominador > 0 ? `1:${denominador}` : '—';
}

/**
 * O MODELO SÓ DESTE PAVIMENTO — para a planta por pavimento sair sem as
 * paredes do andar de cima por cima. Cópia rasa com as listas filtradas;
 * `levels` e `sections` ficam inteiros, e dos limites o TERRENO e a faixa restrita (o lote vale para todo pavimento).
 * O SEPARADOR de ambiente (DIVISA) é do pavimento: inteiro, o tracejado de um andar saía nas folhas dos outros
 * (18/12/2026). É desenho, não modelo válido para o kernel.
 */
export function modeloDoPavimento(model: BlueprintModel, levelId: ObjectId): BlueprintModel {
  const paredes = model.walls.filter((w) => w.levelId === levelId);
  const idsDeParede = new Set(paredes.map((w) => w.id));
  const doNivel = <T extends { levelId: ObjectId }>(lista: T[] | undefined): T[] => (lista ?? []).filter((x) => x.levelId === levelId);
  return {
    ...model,
    walls: paredes,
    boundaries: model.boundaries.filter((b) => b.kind !== 'DIVISA' || b.levelId === levelId),
    openings: model.openings.filter((o) => idsDeParede.has(o.wallId)),
    spaces: model.spaces.filter((s) => s.levelId === levelId),
    labels: doNivel(model.labels),
    structures: doNivel(model.structures),
    roofs: doNivel(model.roofs),
    stairs: doNivel(model.stairs),
    nucleos: (model.nucleos ?? []).filter((n) => n.levelId === levelId),
    vagas: doNivel(model.vagas),
    componentes: doNivel(model.componentes),
    guardaCorpos: doNivel(model.guardaCorpos),
    muros: doNivel(model.muros),
    anotacoes: (model.anotacoes ?? []).filter((a) => a.vista.tipo !== 'PLANTA' || a.vista.levelId === levelId),
    trechos: doNivel(model.trechos),
    terminais: doNivel(model.terminais),
    quadros: doNivel(model.quadros),
    eixos: model.eixos ?? [],
  };
}

/** Que pavimentos saem na planta exportada — PDF, PNG, DXF e DWG (18/12/2026): quem exporta escolhe. */
export type PavimentosExportados = { modo: 'UM'; levelId: string } | { modo: 'TODOS' };

/** O pavimento tem algo desenhado em planta? (O terreno conta só no pavimento dele.) */
function temDesenho(model: BlueprintModel, levelId: string): boolean {
  const m = modeloDoPavimento(model, levelId);
  return [m.walls, m.structures, m.stairs, m.roofs, m.muros, m.guardaCorpos, m.componentes, m.vagas, m.trechos, m.terminais, m.quadros, m.nucleos, m.boundaries.filter((b) => b.levelId === levelId)]
    .some((lista) => (lista?.length ?? 0) > 0);
}

/** Os pavimentos com desenho, na ordem da altura (empate, a do modelo) — a mesma lista na tela e nos arquivos. */
export function pavimentosComDesenho(model: BlueprintModel): BlueprintModel['levels'] {
  return model.levels
    .map((l, i) => ({ l, i }))
    .filter(({ l }) => temDesenho(model, l.id))
    .sort((a, b) => a.l.elevationMm - b.l.elevationMm || a.i - b.i)
    .map(({ l }) => l);
}

/** Uma planta por folha: o modelo a desenhar e o nome do pavimento (`null` = o desenho tem um pavimento só). */
export interface PlantaDoPavimento {
  nome: string | null;
  model: BlueprintModel;
}

/**
 * AS PLANTAS QUE SAEM no PDF e no PNG avulsos (18/12/2026): uma por pavimento com desenho, ou só a do escolhido. O
 * modelo inteiro numa folha punha todos os pavimentos um por cima do outro — o mesmo defeito do DXF.
 */
export function plantasDosPavimentos(model: BlueprintModel, p: PavimentosExportados = { modo: 'TODOS' }): PlantaDoPavimento[] {
  const desenhados = pavimentosComDesenho(model);
  const escolhidos = p.modo === 'UM' ? model.levels.filter((l) => l.id === p.levelId) : desenhados;
  if (escolhidos.length === 0 || (desenhados.length <= 1 && p.modo === 'TODOS')) return [{ nome: null, model }];
  return escolhidos.map((l) => ({ nome: l.name, model: modeloDoPavimento(model, l.id) }));
}

/**
 * O enquadramento que MANDA quando as plantas saem na mesma escala: o do pavimento que pede a escala menor (empate, o
 * que mais ocupa a folha). Se ele cabe, todos cabem.
 */
export function enquadrarPlantas(plantas: readonly PlantaDoPavimento[], denominador: number, papel: Papel, cotas?: boolean): Enquadramento {
  const peso = (e: Enquadramento) => e.escalaSugerida ?? Infinity;
  return plantas
    .map((x) => enquadrar(x.model, denominador, papel, cotas))
    .reduce((a, b) => (peso(b) > peso(a) || (peso(b) === peso(a) && b.ocupacao > a.ocupacao) ? b : a));
}

/** As redes hidrossanitárias que o template pede (E2.3). */
export function redesDoTemplate(t: TemplateDePrancha): RedeDaPrancha[] {
  return [...(t.incluir.hidraulica ? (['AGUA'] as const) : []), ...(t.incluir.sanitaria ? (['ESGOTO'] as const) : [])];
}

function temColunaDasRedes(model: BlueprintModel, redes: RedeDaPrancha[]): boolean {
  const ds = redes.flatMap((r) => DISCIPLINAS_DA_REDE[r]);
  return colunasDoModelo(model).some((c) => ds.includes(c.disciplina));
}

/** Quantos pavimentos têm parede — decide se a planta é "por pavimento" ou uma só. */
export function pavimentosComParede(model: BlueprintModel): number {
  return new Set(model.walls.map((w) => w.levelId)).size;
}

/** Validação do nome ao salvar um template na organização. */
export function validarNomeDoTemplateDePrancha(nome: string, existentes: readonly TemplateDePranchaSalvo[], idAtual?: string): string[] {
  const n = nome.trim();
  if (!n) return ['nome é obrigatório'];
  if (n.length > 60) return ['nome maior que 60 caracteres'];
  if (existentes.some((t) => t.id !== idAtual && t.nome.trim().toLowerCase() === n.toLowerCase())) return [`já existe um template chamado "${n}"`];
  return [];
}
