// utils/espelhoEntorno.ts
//
// SOL E VIZINHOS NO ESPELHO DE VENDAS 3D (E4 de docs/planos/2026-12-02-espelho-publico-do-comprador.md, 04/12/2026).
//
// Os portais não abrem o estudo da Planta, então a Planta ENVIA ao Empreendimento o que o sol precisa — como já faz
// com o contorno da torre (F1b): a latitude, o norte do desenho e os vizinhos JÁ RESOLVIDOS em prismas (polígono +
// altura, em mm, no mesmo referencial do desenho em que o contorno das torres foi gravado).
//
//  - `entornoParaGravar` / `entornoDaColuna` / `mesmoEntorno`: da Planta para `empreendimentos.espelho_entorno` e de
//    volta; o que vier fora do formato vira null (o espelho segue sem sol, nunca dá erro no portal).
//  - `solNoEspelho`: a posição do sol num dia de referência e numa hora solar, a direção da luz na cena do three e a
//    frase "bate sol na frente…; fundos… na sombra".
// Puro. Só a conta leve do sol (`./posicaoSolar`): este arquivo entra no pacote dos portais.

import type { Point } from './blueprintKernel';
import { DATAS_DE_REFERENCIA, direcaoDoSol, orientacaoDoSol, posicaoSolar, type DataDeReferencia, type PosicaoSolar } from './posicaoSolar';

/** Um vizinho já resolvido em prisma: o chão dele (mm, no desenho) e a altura. */
export interface VizinhoNoEspelho {
  rotulo: string;
  anel: Point[];
  alturaMm: number;
}

/** O que mora em `empreendimentos.espelho_entorno`. */
export interface EntornoDoEspelho {
  versao: 1;
  latitude: number;
  /** O norte do desenho (graus), o mesmo da georreferência do estudo. */
  norteDeg: number;
  vizinhos: VizinhoNoEspelho[];
  /**
   * Créditos dos vizinhos que vieram de um mapa (Overture/OpenStreetMap, 13/12/2026 — fase 2 de
   * docs/planos/2026-12-13-vizinhos-do-mapa-overture.md): o Espelho mostra enquanto os vizinhos estão à vista (a
   * licença ODbL pede). Ausente = só vizinhos declarados à mão.
   */
  atribuicao?: string;
}

const ehPonto = (p: unknown): p is Point =>
  !!p && typeof p === 'object' && Number.isFinite((p as Point).x) && Number.isFinite((p as Point).y) && typeof (p as Point).x === 'number' && typeof (p as Point).y === 'number';

const latitudeValida = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= -90 && v <= 90;

/** Da Planta para o banco: arredonda ao mm (o banco não precisa de mais, e `mesmoEntorno` compara o que foi gravado). */
export function entornoParaGravar(e: { latitude: number; norteDeg: number; prismas: readonly { rotulo: string; anel: readonly Point[]; alturaMm: number }[]; atribuicao?: string | null }): EntornoDoEspelho {
  return {
    ...(e.atribuicao ? { atribuicao: e.atribuicao } : {}),
    versao: 1,
    latitude: Math.round(e.latitude * 1e6) / 1e6,
    norteDeg: Math.round(e.norteDeg * 100) / 100,
    vizinhos: e.prismas
      .filter((p) => p.anel.length >= 3 && p.alturaMm > 0)
      .map((p) => ({ rotulo: p.rotulo, anel: p.anel.map((q) => ({ x: Math.round(q.x), y: Math.round(q.y) })), alturaMm: Math.round(p.alturaMm) })),
  };
}

/** Do banco (jsonb) para a cena. Sem latitude ou norte válidos = sem entorno; vizinho torto fica de fora sozinho. */
export function entornoDaColuna(raw: unknown): EntornoDoEspelho | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const norte = Number(r.norteDeg);
  if (r.versao !== 1 || !latitudeValida(r.latitude) || r.norteDeg == null || !Number.isFinite(norte)) return null;
  const vizinhos: VizinhoNoEspelho[] = [];
  for (const v of Array.isArray(r.vizinhos) ? r.vizinhos : []) {
    const anel = (v as VizinhoNoEspelho | null)?.anel;
    const altura = Number((v as VizinhoNoEspelho | null)?.alturaMm);
    if (!Array.isArray(anel) || anel.length < 3 || !anel.every(ehPonto) || !(altura > 0)) continue;
    const rotulo = (v as VizinhoNoEspelho).rotulo;
    vizinhos.push({ rotulo: typeof rotulo === 'string' ? rotulo : 'Vizinho', anel: anel.map((p) => ({ x: p.x, y: p.y })), alturaMm: altura });
  }
  return { versao: 1, latitude: r.latitude, norteDeg: norte, vizinhos, ...(typeof r.atribuicao === 'string' && r.atribuicao ? { atribuicao: r.atribuicao } : {}) };
}

/** O desenho mudou desde o último envio? (o botão da Planta só liga quando mudou.) */
export function mesmoEntorno(a: EntornoDoEspelho | null | undefined, b: EntornoDoEspelho | null | undefined): boolean {
  if (!a || !b) return !a && !b;
  return JSON.stringify(entornoDaColuna(a)) === JSON.stringify(entornoDaColuna(b));
}

/** O entorno que as linhas de torre trazem (o do empreendimento, repetido em cada torre): o primeiro válido. */
export function entornoDasTorres(linhas: readonly { espelho_entorno?: unknown }[] | null | undefined): EntornoDoEspelho | null {
  for (const l of linhas ?? []) {
    const e = entornoDaColuna(l?.espelho_entorno);
    if (e) return e;
  }
  return null;
}

// ─── O sol na cena ───────────────────────────────────────────────────────────

export const ORDEM_DAS_DATAS: readonly DataDeReferencia[] = ['INVERNO', 'EQUINOCIO', 'VERAO'];
export const ROTULO_CURTO_DA_DATA: Record<DataDeReferencia, string> = { INVERNO: '21/06', EQUINOCIO: '21/03', VERAO: '21/12' };
export const HORA_MINIMA = 6;
export const HORA_MAXIMA = 18;

/** O lado do prédio iluminado só conta com o sol a mais de ~10° da parede (sen 10° ≈ 0,17): rasante não é sol. */
const SOL_RASANTE = 0.17;

const NOME_DO_RUMO: Record<string, string> = { N: 'norte', NE: 'nordeste', L: 'leste', SE: 'sudeste', S: 'sul', SO: 'sudoeste', O: 'oeste', NO: 'noroeste' };

export const textoDaHora = (h: number): string => {
  const horas = Math.floor(h);
  const min = Math.round((h - horas) * 60);
  return min === 0 ? `${horas}h` : `${horas}h${String(min).padStart(2, '0')}`;
};

const lista = (itens: readonly string[]): string => (itens.length <= 1 ? itens.join('') : `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`);

interface Face {
  nome: string;
  /** "na frente", "nos fundos"… */
  com: string;
  normal: Point;
}

/** As quatro faces: pela frente do lote (direita e esquerda de quem olha da rua), ou pelos pontos cardeais. */
function facesDoPredio(norteDeg: number, frenteParaFora: Point | null | undefined): Face[] {
  if (frenteParaFora && Number.isFinite(frenteParaFora.x) && Number.isFinite(frenteParaFora.y) && Math.hypot(frenteParaFora.x, frenteParaFora.y) > 0) {
    const c = Math.hypot(frenteParaFora.x, frenteParaFora.y);
    const f = { x: frenteParaFora.x / c, y: frenteParaFora.y / c };
    // Quem olha da rua para o prédio olha na direção −f; a mão direita dele aponta para (−f.y, f.x).
    return [
      { nome: 'frente', com: 'na frente', normal: f },
      { nome: 'fundos', com: 'nos fundos', normal: { x: -f.x, y: -f.y } },
      { nome: 'lateral direita', com: 'na lateral direita', normal: { x: -f.y, y: f.x } },
      { nome: 'lateral esquerda', com: 'na lateral esquerda', normal: { x: f.y, y: -f.x } },
    ];
  }
  const th = (norteDeg * Math.PI) / 180;
  const n = { x: Math.sin(th), y: Math.cos(th) };
  const l = { x: Math.cos(th), y: -Math.sin(th) };
  return [
    { nome: 'fachada norte', com: 'na fachada norte', normal: n },
    { nome: 'fachada leste', com: 'na fachada leste', normal: l },
    { nome: 'fachada sul', com: 'na fachada sul', normal: { x: -n.x, y: -n.y } },
    { nome: 'fachada oeste', com: 'na fachada oeste', normal: { x: -l.x, y: -l.y } },
  ];
}

export interface SolNoEspelho {
  posicao: PosicaoSolar;
  /** Unitária, de onde a luz vem, nos eixos da cena do three (x = x do desenho, y = para cima, z = −y do desenho). null = noite. */
  direcaoNaCena: [number, number, number] | null;
  frase: string;
}

/**
 * O sol de uma data de referência numa hora solar, para o entorno gravado. `frenteParaFora` (a frente do lote, do
 * contorno da torre) dá a frase em frente/fundos/laterais; sem ela, em fachadas por ponto cardeal.
 */
export function solNoEspelho(entorno: Pick<EntornoDoEspelho, 'latitude' | 'norteDeg'>, data: DataDeReferencia, horaSolar: number, frenteParaFora?: Point | null): SolNoEspelho {
  const posicao = posicaoSolar(entorno.latitude, DATAS_DE_REFERENCIA[data].dia, horaSolar);
  const quando = `${ROTULO_CURTO_DA_DATA[data]} às ${textoDaHora(horaSolar)}`;
  if (!posicao.acimaDoHorizonte) return { posicao, direcaoNaCena: null, frase: `${quando}: o sol está abaixo do horizonte.` };

  const d = direcaoDoSol(posicao, entorno.norteDeg);
  const direcaoNaCena: [number, number, number] = [d.x, d.z, -d.y];
  const altura = `${Math.round(posicao.alturaGraus)}° acima do horizonte`;
  const horizontal = Math.hypot(d.x, d.y);
  const inicio = `${quando}: sol vindo do ${NOME_DO_RUMO[orientacaoDoSol(posicao)]}, ${altura}.`;
  if (horizontal < 0.05) return { posicao, direcaoNaCena, frase: `${quando}: sol quase a pino (${altura}) — as fachadas quase não recebem sol direto.` };

  const s = { x: d.x / horizontal, y: d.y / horizontal };
  const faces = facesDoPredio(entorno.norteDeg, frenteParaFora);
  const comSol = faces.filter((f) => f.normal.x * s.x + f.normal.y * s.y > SOL_RASANTE);
  const naSombra = faces.filter((f) => !comSol.includes(f));
  const frase = comSol.length === 0
    ? `${inicio} O sol chega rasante nas fachadas.`
    : `${inicio} Bate sol ${lista(comSol.map((f) => f.com))}; ${lista(naSombra.map((f) => f.nome))} na sombra.`;
  return { posicao, direcaoNaCena, frase };
}
