/**
 * MODELO DO MÓVEL NA IMPORTAÇÃO DXF/DWG (12/12/2026).
 *
 * Pedido: "Escolher o modelo do móvel ao importar DWG/DXF. Na importação, o móvel vem como bloco, e o bloco não recebe
 * modelo do cadastro." Plano: `docs/planos/2026-12-12-modelo-do-movel-na-importacao-dxf.md`.
 *
 * O pareamento de esquadria é por CAMADA (`dxfModeloDaCamada`); o de móvel é por BLOCO: cada nome de bloco do desenho
 * ganha um seletor "Modelo" (os modelos de COMPONENTE do cadastro), com palpite pelo nome. Cada `INSERT` de um bloco
 * pareado vira uma peça com o modelo, e os traços daquele bloco saem do reconhecimento — a peça SUBSTITUI o desenho.
 *
 * As decisões (todas no plano):
 *  - MEDIDA é a do modelo; o bloco dá só o LUGAR e o GIRO. A caixa do bloco serve para apontar medida diferente.
 *  - LUGAR é o centro da caixa do bloco, no referencial da própria instância — o ponto-base do bloco costuma ser um
 *    canto, e o componente do kernel é centrado.
 *  - GIRO é o do eixo Y do bloco depois da transformação do INSERT: espelho em X não muda nada, espelho em Y vira
 *    +180°. Proporção trocada (bloco mais largo que fundo, modelo mais fundo que largo) soma 90°.
 */
import type { Command, Point, TipoDeComponente, BlueprintModel } from './blueprintKernel';
import { ehConjunto, TIPOS_DE_COMPONENTE } from './blueprintKernel';
import { camposDoComponente } from './blueprintTipos';
import type { ArcoDxf, InsercaoDxf, SegmentoDxf } from './dxfLeitor';
import { nomeParaComparar, palpiteDeModelo, type ModeloDaImportacao } from './dxfModeloDaCamada';

export type ModeloDeMovelDaImportacao = Extract<ModeloDaImportacao, { categoria: 'COMPONENTE' }>;

interface Leitura {
  insercoes: readonly InsercaoDxf[];
  segmentos: readonly SegmentoDxf[];
  arcos: readonly ArcoDxf[];
}

/** Bloco que não é móvel por natureza: anônimo (`*D…` cota, `*U…`) ou do Padrão ÒPURA (lido por `dxfPadraoOpura`). */
export function blocoForaDaLista(nome: string): boolean {
  return nome.startsWith('*') || /^opura-/i.test(nome);
}

export interface BlocoDoDesenho {
  nome: string;
  /** Quantos `INSERT` (de cima) com desenho. */
  quantas: number;
  /** As camadas dos INSERT, na ordem em que aparecem. */
  camadas: string[];
}

/** Os blocos inseridos no desenho que TÊM desenho (traço ou arco), por quantidade e depois pela ordem do arquivo. */
export function blocosDoDesenho(l: Leitura): BlocoDoDesenho[] {
  const comDesenho = new Set<number>();
  for (const s of l.segmentos) if (s.insercao !== undefined) comDesenho.add(s.insercao);
  for (const a of l.arcos) if (a.insercao !== undefined) comDesenho.add(a.insercao);
  const porNome = new Map<string, BlocoDoDesenho>();
  for (const ins of l.insercoes) {
    if (ins.indice === undefined || !comDesenho.has(ins.indice) || blocoForaDaLista(ins.nome)) continue;
    const b = porNome.get(ins.nome) ?? { nome: ins.nome, quantas: 0, camadas: [] };
    b.quantas++;
    if (!b.camadas.includes(ins.camada)) b.camadas.push(ins.camada);
    porNome.set(ins.nome, b);
  }
  return [...porNome.values()].sort((a, b) => b.quantas - a.quantas);
}

// ─── O palpite pelo nome ─────────────────────────────────────────────────────

/**
 * As palavras de cada tipo, sobre o nome SEM acento e SEM caixa (`nomeParaComparar`: "Bacia_Sanitária" → "bacia
 * sanitaria"). A ORDEM importa: o mais específico antes ("cuba de apoio" antes de "cuba"; "cama solteiro" antes de
 * "cama"; "mesa de escritório" antes de "mesa"). Palavra inteira: "camarim" não é cama.
 *
 * Tipo novo no kernel = uma linha aqui. As linhas de tipo que o kernel ainda não tem (BANHEIRA, BIDE, CUBA_APOIO e
 * CHURRASQUEIRA, do PR #1045) ficam escritas e só valem quando o tipo existir.
 */
const PALAVRAS_DO_TIPO: ReadonlyArray<readonly [string, RegExp]> = [
  ['CUBA_APOIO', /\bcuba (de )?apoio\b/],
  ['BANHEIRA', /\b(banheira|hidro|hidromassagem|ofuro|bathtub)\b/],
  ['BIDE', /\bbide\b/],
  ['CHURRASQUEIRA', /\b(churrasqueira|grill|bbq)\b/],
  ['VASO', /\b(vaso|bacia|sanitario|sanitaria|wc|toilet|privada)\b/],
  ['LAVATORIO', /\b(lavatorio|cuba|washbasin)\b|\bpia\b.*\b(banho|banheiro|lavabo)\b/],
  ['TANQUE', /\btanque\b/],
  ['BANCADA', /\b(pia|sink)\b|\bbancada\b.*\b(pia|cuba)\b/],
  ['BANCADA_SECA', /\bbancada\b/],
  ['CASA_DE_MAQUINAS', /\bcasa de maquinas?\b/],
  ['MAQUINA', /\b(maquina|lavadora|mlr|washer)\b|\blava e seca\b/],
  ['GELADEIRA', /\b(geladeira|refrigerador|frigobar|fridge|freezer)\b/],
  ['FOGAO', /\b(fogao|cooktop|stove)\b/],
  ['CAMA_SOLTEIRO', /\b(cama|bed)\b.*\b(solteiro|single|viuvo)\b|\bbicama\b/],
  ['CAMA_CASAL', /\b(cama|bed)\b/],
  ['CRIADO', /\b(criado|cabeceira|nightstand)\b/],
  ['ARMARIO', /\b(armario|roupeiro|closet|wardrobe)\b|\bguarda roupas?\b/],
  ['ESTANTE', /\b(estante|prateleira|bookcase)\b/],
  ['POLTRONA', /\b(poltrona|armchair)\b/],
  ['SOFA', /\b(sofa|couch)\b/],
  ['ESCRIVANINHA', /\b(escrivaninha|desk)\b|\bmesa\b.*\b(escritorio|estudo|trabalho)\b/],
  ['MESA_JANTAR', /\b(mesa|table)\b/],
  ['CADEIRA', /\b(cadeira|cadeiras|chair|banqueta)\b/],
  ['RACK', /\b(rack|tv|televisao)\b/],
  ['BOX', /\b(box|chuveiro|ducha|shower)\b/],
  ['CONDENSADORA', /\bcondensadora\b/],
  ['EVAPORADORA', /\b(evaporadora|split)\b/],
  ['EXAUSTOR', /\b(exaustor|coifa)\b/],
];
const TIPOS_DO_KERNEL = new Set<string>(TIPOS_DE_COMPONENTE);

/** O tipo de componente que o nome do bloco sugere, ou `null`. Só tipos que o kernel tem. */
export function tipoPeloNomeDoBloco(nome: string): TipoDeComponente | null {
  const n = nomeParaComparar(nome);
  if (!n) return null;
  for (const [tipo, re] of PALAVRAS_DO_TIPO) {
    if (TIPOS_DO_KERNEL.has(tipo) && re.test(n)) return tipo as TipoDeComponente;
  }
  return null;
}

/** Os modelos que o seletor do bloco oferece: os de móvel e louça, sem os conjuntos (peça-pai, montada pelo kernel). */
export function modelosDeMovel(modelos: readonly ModeloDaImportacao[]): ModeloDeMovelDaImportacao[] {
  return modelos.filter((m): m is ModeloDeMovelDaImportacao => m.categoria === 'COMPONENTE' && !ehConjunto(m.propriedades.tipoId));
}

/**
 * O `id` do modelo que o nome do bloco sugere, ou `null`: primeiro o NOME do modelo (igual, ou contido palavra a
 * palavra — a regra de `palpiteDeModelo`); senão, o TIPO pelo nome do bloco, e o primeiro modelo desse tipo por nome.
 */
export function palpiteDeModeloDoBloco(nome: string, modelos: readonly ModeloDaImportacao[]): string | null {
  const moveis = modelosDeMovel(modelos);
  if (moveis.length === 0) return null;
  const peloNome = palpiteDeModelo(nome, 'COMPONENTE', moveis);
  if (peloNome) return peloNome;
  const tipo = tipoPeloNomeDoBloco(nome);
  if (!tipo) return null;
  const doTipo = moveis.filter((m) => m.propriedades.tipoId === tipo).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true }));
  return doTipo[0]?.id ?? null;
}

// ─── A peça de cada INSERT ───────────────────────────────────────────────────

export interface PecaDoBloco {
  bloco: string;
  modelo: ModeloDeMovelDaImportacao;
  /** O centro da caixa do bloco, em mm do ARQUIVO aferido (sem o deslocamento da importação). */
  at: Point;
  /** Graus inteiros em [0, 360), na convenção do kernel (anti-horário, como o DXF). */
  rotacaoGraus: number;
  /** A caixa do bloco no sentido da PEÇA (largura × profundidade), mm inteiros — para apontar medida diferente. */
  caixa: { larguraMm: number; profundidadeMm: number };
}

/** Diferença de proporção que conta como "trocada" (10%): abaixo disso, quadrado é quadrado. */
const FOLGA_DA_PROPORCAO = 1.1;

/** Os pontos do arco, a cada 15° (e as pontas), para a caixa. */
function pontosDoArco(a: ArcoDxf): Point[] {
  const fim = a.anguloFinal >= a.anguloInicial ? a.anguloFinal : a.anguloFinal + 360;
  const pontos: Point[] = [];
  for (let g = a.anguloInicial; ; g = Math.min(g + 15, fim)) {
    const r = (g * Math.PI) / 180;
    pontos.push({ x: a.centro.x + a.raio * Math.cos(r), y: a.centro.y + a.raio * Math.sin(r) });
    if (g >= fim) break;
  }
  return pontos;
}

/**
 * As peças dos INSERT cujo bloco tem modelo (`modeloDoBloco` devolve `null` para "—"). Posição em mm do arquivo
 * aferido (× `mmPorUnidade`), sem o deslocamento da importação — quem soma é o comando.
 */
export function pecasDosBlocos(l: Leitura, mmPorUnidade: number, modeloDoBloco: (nome: string) => ModeloDeMovelDaImportacao | null): PecaDoBloco[] {
  const modeloDaInstancia = new Map<number, ModeloDeMovelDaImportacao>();
  for (const ins of l.insercoes) {
    if (ins.indice === undefined || blocoForaDaLista(ins.nome)) continue;
    const m = modeloDoBloco(ins.nome);
    if (m) modeloDaInstancia.set(ins.indice, m);
  }
  if (modeloDaInstancia.size === 0) return [];
  const pontos = new Map<number, Point[]>();
  const juntar = (i: number | undefined, ps: Point[]) => {
    if (i === undefined || !modeloDaInstancia.has(i)) return;
    const lista = pontos.get(i) ?? [];
    lista.push(...ps);
    pontos.set(i, lista);
  };
  for (const s of l.segmentos) juntar(s.insercao, [s.a, s.b]);
  for (const a of l.arcos) if (a.insercao !== undefined && modeloDaInstancia.has(a.insercao)) juntar(a.insercao, pontosDoArco(a));

  const pecas: PecaDoBloco[] = [];
  for (const ins of l.insercoes) {
    const modelo = ins.indice === undefined ? undefined : modeloDaInstancia.get(ins.indice);
    const ps = ins.indice === undefined ? undefined : pontos.get(ins.indice);
    if (!modelo || !ps || ps.length === 0) continue;
    // O referencial da instância: tira-se o ponto de inserção e o giro; sobra a escala (e o espelho), que a caixa mede.
    const rad = (ins.rotacao * Math.PI) / 180;
    const [c, s] = [Math.cos(rad), Math.sin(rad)];
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const p of ps) {
      const dx = p.x - ins.x;
      const dy = p.y - ins.y;
      const qx = c * dx + s * dy;
      const qy = -s * dx + c * dy;
      [x0, y0, x1, y1] = [Math.min(x0, qx), Math.min(y0, qy), Math.max(x1, qx), Math.max(y1, qy)];
    }
    const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2];
    const at = { x: (ins.x + c * cx - s * cy) * mmPorUnidade, y: (ins.y + s * cx + c * cy) * mmPorUnidade };
    const w = (x1 - x0) * mmPorUnidade;
    const h = (y1 - y0) * mmPorUnidade;
    // O eixo Y do bloco depois do INSERT: espelho em Y (sy < 0) aponta a frente para o outro lado.
    const sinalY = ins.sy < 0 ? -1 : 1;
    let graus = (Math.atan2(c * sinalY, -s * sinalY) * 180) / Math.PI - 90;
    const { larguraMm: L, profundidadeMm: P } = modelo.propriedades;
    const trocada = (w > h * FOLGA_DA_PROPORCAO && P > L * FOLGA_DA_PROPORCAO) || (h > w * FOLGA_DA_PROPORCAO && L > P * FOLGA_DA_PROPORCAO);
    if (trocada) graus += 90;
    pecas.push({
      bloco: ins.nome,
      modelo,
      at,
      rotacaoGraus: ((Math.round(graus) % 360) + 360) % 360,
      caixa: trocada ? { larguraMm: Math.round(h), profundidadeMm: Math.round(w) } : { larguraMm: Math.round(w), profundidadeMm: Math.round(h) },
    });
  }
  return pecas;
}

/** A caixa do bloco difere do modelo em mais disto (largura ou profundidade): o resumo aponta. */
export const FOLGA_DA_MEDIDA_DO_BLOCO_MM = 100;

export function medidaDivergente(p: PecaDoBloco): boolean {
  const { larguraMm, profundidadeMm } = p.modelo.propriedades;
  return Math.abs(p.caixa.larguraMm - larguraMm) > FOLGA_DA_MEDIDA_DO_BLOCO_MM || Math.abs(p.caixa.profundidadeMm - profundidadeMm) > FOLGA_DA_MEDIDA_DO_BLOCO_MM;
}

/**
 * O `AddComponente` da peça: nome, medidas, item, cota e materiais do modelo (`camposDoComponente`, o mesmo caminho de
 * "aplicar o modelo" no painel da peça), e o ponto que o modelo `OUTRO` pede. `dx/dy` é o deslocamento da importação.
 */
export function comandoDaPeca(levelId: string, p: PecaDoBloco, dx: number, dy: number): Command {
  const props = p.modelo.propriedades;
  return {
    type: 'AddComponente',
    levelId,
    tipoId: props.tipoId,
    at: { x: Math.round(p.at.x + dx), y: Math.round(p.at.y + dy) },
    rotacaoGraus: p.rotacaoGraus,
    ...camposDoComponente(props),
    ...(props.tipoId === 'OUTRO' ? { ligaAoPonto: props.ligaAoPonto ?? null, ligaAoPontoEletrico: props.ligaAoPontoEletrico ?? null } : {}),
    modelo: p.modelo.nome,
  };
}

/** Distância até a qual a mesma peça (mesmo modelo, mesmo pavimento) conta como "já está no desenho". */
export const DISTANCIA_DA_MESMA_PECA_MM = 50;

/**
 * Já há no pavimento um componente com este modelo a até 5 cm deste centro? É o caso de gerar de novo pela prancha
 * guardada (P2.38) depois de uma importação que já trouxe os móveis: a peça não entra outra vez.
 */
export function jaNoLugar(model: BlueprintModel, levelId: string, at: Point, nome: string): boolean {
  return (model.componentes ?? []).some((c) => c.levelId === levelId && c.modelo === nome && Math.hypot(c.at.x - at.x, c.at.y - at.y) <= DISTANCIA_DA_MESMA_PECA_MM);
}

/** "2 peças com a medida do modelo diferente da do bloco (mais de 10 cm) — ficou a do modelo: 'Vaso': bloco de 76 × 120 cm". */
export function textoDaMedidaDivergente(lista: readonly { nome: string; caixa: { larguraMm: number; profundidadeMm: number } }[]): string {
  const cm = (mm: number) => String(Math.round(mm / 5) / 2).replace('.', ',');
  const porNome = new Map<string, string[]>();
  for (const d of lista) {
    const medida = `${cm(d.caixa.larguraMm)} × ${cm(d.caixa.profundidadeMm)}`;
    porNome.set(d.nome, [...new Set([...(porNome.get(d.nome) ?? []), medida])]);
  }
  const grupos = [...porNome].map(([nome, medidas]) => `'${nome}': bloco de ${medidas.join(', ')} cm`);
  return `${lista.length} ${lista.length === 1 ? 'peça' : 'peças'} com a medida do modelo diferente da do bloco (mais de 10 cm) — ficou a do modelo: ${grupos.join('; ')}`;
}
