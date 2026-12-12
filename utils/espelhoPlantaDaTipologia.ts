/**
 * PLANTA BAIXA POR TIPOLOGIA (Espelho de Vendas 3D, F5 — 10/11/2026). Plano:
 * docs/planos/2026-11-09-espelho-de-vendas-3d.md.
 *
 * A planta é cadastrada UMA vez por tipologia do empreendimento ("Tipo 1", "2 quartos") e a ficha de toda unidade
 * daquela tipologia a mostra. A tipologia é texto livre em dois cadastros (unidade do Empreendimento e imóvel do
 * estoque), então o casamento é pela CHAVE: sem acento, caixa nem espaço sobrando. Puro.
 */

/**
 * Os ESTILOS da planta gerada pela Planta Inteligente (P1 de docs/planos/2026-12-11-planta-inteligente-no-espelho.md):
 * a humanizada é a `imagem_url`; a técnica e a "com medidas" vêm junto. A enviada à mão só tem a humanizada.
 */
export type EstiloDaPlanta = 'HUMANIZADA' | 'TECNICA' | 'COM_MEDIDAS';
export const ESTILOS_DA_PLANTA: readonly EstiloDaPlanta[] = ['HUMANIZADA', 'TECNICA', 'COM_MEDIDAS'];
export const ROTULO_DO_ESTILO: Record<EstiloDaPlanta, string> = { HUMANIZADA: 'Humanizada', TECNICA: 'Técnica', COM_MEDIDAS: 'Com medidas' };

/** Um cômodo marcado na planta: posição em fração (0–1) da imagem, o nome de venda e a área útil (m², 2 casas). */
export interface PinoDoComodo {
  x: number;
  y: number;
  nome: string;
  area_m2: number;
}

export type OrigemDaPlanta = 'ENVIADA' | 'PLANTA';

/** A planta gravada (`empreendimento_tipologia_plantas`), como o banco e as RPCs dos portais a devolvem. */
export interface PlantaDaTipologia {
  id?: string;
  empreendimento_id?: string;
  /** Só na RPC do corretor: o prédio do estoque do empreendimento dono da planta. */
  commercial_building_id?: string | null;
  tipologia: string;
  tipologia_chave: string;
  imagem_url: string;
  imagem_path?: string;
  /** P1: ENVIADA (à mão) ou PLANTA (gerada pela Planta Inteligente). Ausente = ENVIADA (banco antes da migration). */
  origem?: OrigemDaPlanta;
  tecnica_url?: string | null;
  com_medidas_url?: string | null;
  /** Só o cadastro lê (os portais não recebem): os arquivos dos estilos, a assinatura do desenho e o estudo. */
  tecnica_path?: string | null;
  com_medidas_path?: string | null;
  planta_assinatura?: string | null;
  planta_estudo_id?: string | null;
  updated_at?: string | null;
  pinos?: unknown;
  /**
   * P1b (12/12/2026): na gerada pela Planta, a humanizada (`imagem_url`) pode ser uma imagem feita FORA (render) — a
   * técnica e a "com medidas" seguem geradas. Os pinos dela são os mesmos cômodos levados para a externa pelo
   * alinhamento de 2 pontos; [] = a externa sem pinos.
   */
  humanizada_externa?: boolean | null;
  pinos_humanizada?: unknown;
  /** Só o cadastro lê: os 2 pontos do alinhamento, para o próximo envio reaproveitar. */
  humanizada_alinhamento?: unknown;
}

/** Um ponto do alinhamento: o mesmo lugar no desenho (mm reais) e na imagem externa (fração 0–1). */
export interface AlinhamentoDaHumanizada {
  desenho: [{ x: number; y: number }, { x: number; y: number }];
  imagem: [{ x: number; y: number }, { x: number; y: number }];
  /** O arquivo da externa em que os pontos foram marcados: outra imagem = marcar de novo. */
  imagem_path: string;
}

const numeroFinito = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const ponto = (v: unknown, fracao: boolean): { x: number; y: number } | null => {
  if (!v || typeof v !== 'object') return null;
  const { x, y } = v as Record<string, unknown>;
  if (!numeroFinito(x) || !numeroFinito(y)) return null;
  if (fracao && !(numeroEntre0e1(x) && numeroEntre0e1(y))) return null;
  return { x, y };
};

/** O alinhamento como veio do banco; torto ou incompleto = null (marca de novo). */
export function alinhamentoDaColuna(v: unknown): AlinhamentoDaHumanizada | null {
  if (!v || typeof v !== 'object') return null;
  const { desenho, imagem, imagem_path } = v as Record<string, unknown>;
  if (!Array.isArray(desenho) || !Array.isArray(imagem) || desenho.length !== 2 || imagem.length !== 2) return null;
  if (typeof imagem_path !== 'string' || !imagem_path) return null;
  const d = desenho.map((p) => ponto(p, false));
  const i = imagem.map((p) => ponto(p, true));
  if (d.some((p) => !p) || i.some((p) => !p)) return null;
  return { desenho: [d[0]!, d[1]!], imagem: [i[0]!, i[1]!], imagem_path };
}

/** O que a ficha precisa da planta: a imagem de cada estilo que existe e os pinos dos cômodos. */
export interface PlantaNaFicha {
  origem: OrigemDaPlanta;
  /** Sempre tem HUMANIZADA (a `imagem_url`); os outros só na gerada pela Planta. */
  estilos: Partial<Record<EstiloDaPlanta, string>> & { HUMANIZADA: string };
  /** Os pinos da técnica e da "com medidas" (e da humanizada, quando ela é a gerada). */
  pinos: PinoDoComodo[];
  /** P1b: a humanizada é uma imagem feita fora (selo "Imagem ilustrativa"), com os pinos próprios dela. */
  humanizadaExterna?: boolean;
  pinosDaHumanizada?: PinoDoComodo[];
}

/** Os pinos de um estilo: na humanizada externa, os dela (podem ser nenhum); no resto, os da planta gerada. */
export function pinosDoEstilo(planta: PlantaNaFicha, estilo: EstiloDaPlanta): PinoDoComodo[] {
  return estilo === 'HUMANIZADA' && planta.humanizadaExterna ? planta.pinosDaHumanizada ?? [] : planta.pinos;
}

/** O selo de um estilo: a humanizada externa é ilustração, mesmo numa planta gerada do projeto. */
export function seloDoEstilo(planta: PlantaNaFicha, estilo: EstiloDaPlanta): string {
  return estilo === 'HUMANIZADA' && planta.humanizadaExterna ? seloDaPlanta('ENVIADA') : seloDaPlanta(planta.origem);
}

const numeroEntre0e1 = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;

/** Os pinos como vieram do banco, sem o que estiver torto (posição fora da imagem, sem nome). Nunca derruba a ficha. */
export function pinosDaColuna(v: unknown): PinoDoComodo[] {
  if (!Array.isArray(v)) return [];
  const out: PinoDoComodo[] = [];
  for (const p of v) {
    if (!p || typeof p !== 'object') continue;
    const { x, y, nome, area_m2 } = p as Record<string, unknown>;
    if (!numeroEntre0e1(x) || !numeroEntre0e1(y) || typeof nome !== 'string' || !nome.trim()) continue;
    out.push({ x, y, nome: nome.trim(), area_m2: typeof area_m2 === 'number' && Number.isFinite(area_m2) && area_m2 > 0 ? area_m2 : 0 });
  }
  return out;
}

/** A humanizada da planta gravada é uma imagem feita fora (enviada à mão, ou externa numa gerada pela Planta). */
export function humanizadaExternaDa(p: PlantaDaTipologia | null | undefined): { url: string; path: string } | null {
  if (!p?.imagem_url || !p.imagem_path) return null;
  const externa = p.origem !== 'PLANTA' || p.humanizada_externa === true;
  return externa ? { url: p.imagem_url, path: p.imagem_path } : null;
}

/** O alinhamento gravado, só se foi marcado NESTA imagem externa. */
export function alinhamentoGravadoDa(p: PlantaDaTipologia | null | undefined): AlinhamentoDaHumanizada | null {
  const a = alinhamentoDaColuna(p?.humanizada_alinhamento);
  return a && a.imagem_path === p?.imagem_path ? a : null;
}

/** A planta da ficha a partir da linha gravada; sem imagem = null. */
export function plantaNaFicha(p: PlantaDaTipologia | null | undefined): PlantaNaFicha | null {
  const humanizada = (p?.imagem_url ?? '').trim();
  if (!p || !humanizada) return null;
  const origem: OrigemDaPlanta = p.origem === 'PLANTA' ? 'PLANTA' : 'ENVIADA';
  const estilos: PlantaNaFicha['estilos'] = { HUMANIZADA: humanizada };
  if (origem === 'PLANTA') {
    if (p.tecnica_url?.trim()) estilos.TECNICA = p.tecnica_url.trim();
    if (p.com_medidas_url?.trim()) estilos.COM_MEDIDAS = p.com_medidas_url.trim();
  }
  if (origem !== 'PLANTA') return { origem, estilos, pinos: [] };
  const pinos = pinosDaColuna(p.pinos);
  return p.humanizada_externa ? { origem, estilos, pinos, humanizadaExterna: true, pinosDaHumanizada: pinosDaColuna(p.pinos_humanizada) } : { origem, estilos, pinos };
}

/** Chave → planta da ficha. Com duas plantas para a mesma chave, vale a primeira (dois empreendimentos no mesmo prédio). */
export function plantasNaFichaPorChave(plantas: readonly PlantaDaTipologia[] | null | undefined): Map<string, PlantaNaFicha> {
  const m = new Map<string, PlantaNaFicha>();
  for (const p of plantas ?? []) {
    const chave = p.tipologia_chave || chaveDaTipologia(p.tipologia);
    const f = plantaNaFicha(p);
    if (chave && f && !m.has(chave)) m.set(chave, f);
  }
  return m;
}

/**
 * O trecho da planta nos dados da ficha (como `decoradoParaAFicha`): `plantaUrl` é a humanizada (a miniatura) e
 * `planta` traz os estilos e os pinos. Unidade sem tipologia, ou tipologia sem planta = `plantaUrl: null`, sem `planta`.
 */
export function plantaParaAFicha(
  porChave: ReadonlyMap<string, PlantaNaFicha>,
  tipologia: string | null | undefined,
): { plantaUrl: string | null; planta?: PlantaNaFicha } {
  const chave = chaveDaTipologia(tipologia);
  const planta = chave ? porChave.get(chave) : undefined;
  return planta ? { plantaUrl: planta.estilos.HUMANIZADA, planta } : { plantaUrl: null };
}

/** O selo da planta nos portais — o mesmo do decorado: a gerada pela Planta tem mobiliário sugerido. */
export function seloDaPlanta(origem: OrigemDaPlanta): string {
  return origem === 'PLANTA' ? 'Gerada do projeto · mobiliário ilustrativo' : 'Imagem ilustrativa';
}

/** "Tipo 1", " tipo  1 " e "TIPO 1" são a mesma tipologia. Vazio = sem tipologia (''). */
export function chaveDaTipologia(tipologia: string | null | undefined): string {
  return String(tipologia ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export interface TipologiaDoEmpreendimento {
  chave: string;
  /** Como está escrita no cadastro (a primeira grafia vista; a da planta quando só ela existe). */
  rotulo: string;
  /** Quantas unidades têm esta tipologia — o maior número entre o Empreendimento e o estoque (são as mesmas unidades). */
  unidades: number;
  planta: PlantaDaTipologia | null;
  /** Área privativa das unidades do Empreendimento com esta tipologia (menor e maior; iguais quando todas batem).
   *  `null` sem unidade com área — identifica a tipologia na aba Tipologias (27/11/2026). */
  areaPrivativa: { min: number; max: number } | null;
}

/** "81 m²" quando todas as unidades da tipologia têm a mesma área; "81–127 m²" quando varia. */
export function textoDaAreaPrivativa(a: { min: number; max: number } | null | undefined): string | null {
  if (!a) return null;
  const m2 = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
  return a.min === a.max ? `${m2(a.min)} m²` : `${m2(a.min)}–${m2(a.max)} m²`;
}

/**
 * A lista do cadastro: toda tipologia que aparece nas unidades do Empreendimento ou nos imóveis do prédio, com a
 * planta quando há; e a planta ÓRFÃ (a tipologia saiu do cadastro) no fim, com 0 unidades, para poder ser removida.
 */
export function tipologiasDoEmpreendimento(entrada: {
  unidades: readonly (string | null | undefined)[];
  imoveis: readonly (string | null | undefined)[];
  plantas: readonly PlantaDaTipologia[];
  /** A área privativa de cada unidade, na MESMA posição de `unidades` (opcional: quem não manda fica sem área). */
  areasDasUnidades?: readonly (number | null | undefined)[];
}): TipologiaDoEmpreendimento[] {
  const contar = (lista: readonly (string | null | undefined)[]) => {
    const m = new Map<string, { rotulo: string; n: number }>();
    for (const t of lista) {
      const chave = chaveDaTipologia(t);
      if (!chave) continue;
      const atual = m.get(chave);
      if (atual) atual.n += 1;
      else m.set(chave, { rotulo: String(t).replace(/\s+/g, ' ').trim(), n: 1 });
    }
    return m;
  };
  const dasUnidades = contar(entrada.unidades);
  const dosImoveis = contar(entrada.imoveis);
  const plantaDa = new Map<string, PlantaDaTipologia>();
  for (const p of entrada.plantas) {
    const chave = p.tipologia_chave || chaveDaTipologia(p.tipologia);
    if (chave && !plantaDa.has(chave)) plantaDa.set(chave, p);
  }

  const areas = new Map<string, { min: number; max: number }>();
  entrada.unidades.forEach((t, i) => {
    const chave = chaveDaTipologia(t);
    const a = Number(entrada.areasDasUnidades?.[i]);
    if (!chave || !(a > 0)) return;
    const atual = areas.get(chave);
    areas.set(chave, atual ? { min: Math.min(atual.min, a), max: Math.max(atual.max, a) } : { min: a, max: a });
  });

  const chaves = new Set([...dasUnidades.keys(), ...dosImoveis.keys()]);
  const emUso: TipologiaDoEmpreendimento[] = [...chaves].map((chave) => ({
    chave,
    rotulo: dasUnidades.get(chave)?.rotulo ?? dosImoveis.get(chave)!.rotulo,
    unidades: Math.max(dasUnidades.get(chave)?.n ?? 0, dosImoveis.get(chave)?.n ?? 0),
    planta: plantaDa.get(chave) ?? null,
    areaPrivativa: areas.get(chave) ?? null,
  }));
  const orfas: TipologiaDoEmpreendimento[] = [...plantaDa.entries()]
    .filter(([chave]) => !chaves.has(chave))
    .map(([chave, planta]) => ({ chave, rotulo: planta.tipologia, unidades: 0, planta, areaPrivativa: null }));
  const porRotulo = (a: TipologiaDoEmpreendimento, b: TipologiaDoEmpreendimento) => a.rotulo.localeCompare(b.rotulo, 'pt-BR', { numeric: true });
  return [...emUso.sort(porRotulo), ...orfas.sort(porRotulo)];
}

/**
 * A lista recortada pela TORRE escolhida (29/11/2026, seletor de torre nas sub-abas Tipologias e Decorado): ficam as
 * tipologias das unidades daquela torre, com a contagem e a área privativa DELA; e, para não sumirem da tela, as que
 * nenhuma unidade de torre alguma usa (só no estoque, ou órfãs com imagem gravada). A tipologia de outra torre sai.
 * Sem `torreId` (uma torre só), a lista volta igual. A planta e o decorado seguem sendo da tipologia no empreendimento.
 */
export function recortarPelaTorre<T extends { chave: string; unidades: number; areaPrivativa?: { min: number; max: number } | null }>(
  lista: readonly T[],
  cadastro: {
    unidades: readonly (string | null | undefined)[];
    areasDasUnidades?: readonly (number | null | undefined)[];
    torresDasUnidades?: readonly (string | null | undefined)[];
  },
  torreId: string | null | undefined,
): T[] {
  if (!torreId) return [...lista];
  const daTorre = (i: number) => cadastro.torresDasUnidades?.[i] === torreId;
  const doRecorte = new Map(
    tipologiasDoEmpreendimento({
      unidades: cadastro.unidades.filter((_, i) => daTorre(i)),
      areasDasUnidades: cadastro.areasDasUnidades?.filter((_, i) => daTorre(i)),
      imoveis: [],
      plantas: [],
    }).map((t) => [t.chave, t]),
  );
  const emAlgumaTorre = new Set(cadastro.unidades.map(chaveDaTipologia).filter(Boolean));
  return lista
    .filter((t) => doRecorte.has(t.chave) || !emAlgumaTorre.has(t.chave))
    .map((t) => {
      const d = doRecorte.get(t.chave);
      return d ? { ...t, unidades: d.unidades, areaPrivativa: d.areaPrivativa } : t;
    });
}
