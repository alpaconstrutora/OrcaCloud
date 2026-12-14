/**
 * O LAÇO DE SELEÇÃO e o Ctrl+A da Planta — o que cada um pega.
 *
 * Regra pura, fora do canvas, para ser testada com geometria de verdade (o canvas precisa de contexto 2D, que o jsdom
 * não tem). A direção decide o modo, como em todo CAD: da esquerda para a direita pega só o que está INTEIRO dentro
 * ("janela"); da direita para a esquerda, tudo que o retângulo TOCA ("interseção").
 *
 * ⚠️ Cada família entra pela MESMA figura que o desenho e o clique usam (`cantosDaParede`, `contornoEmPlanta`,
 * `contornoDoComponente`…): o que se vê e o que o laço pega são a mesma coisa. Família selecionável por clique que não
 * está aqui é um defeito — foi o caso do guarda-corpo e do móvel até 14/12/2026 (*"tem que selecionar 1 a 1 para
 * excluir"*).
 *
 * Não entram: a ABERTURA (vai com a parede que a hospeda), o EIXO e o CORTE (atravessam a planta inteira — laçar a
 * cozinha pegaria os dois) e a ANOTAÇÃO (cada tipo tem uma figura; fica para quando alguém pedir).
 */
import {
  cantosDaParede,
  contornoDaEscada,
  contornoDaVaga,
  contornoDoComponente,
  contornoEmPlanta,
  intersectSegments,
  pointInPolygon,
  retanguloPorCantos,
  type Agua,
  type Bloco,
  type Boundary,
  type Camera,
  type Componente,
  type Escada,
  type GuardaCorpo,
  type Muro,
  type Nucleo,
  type Point,
  type Quadro,
  type Structural,
  type SubRegiao,
  type Terminal,
  type Trecho,
  type TrechoDeRevestimento,
  type TrechoDeRodape,
  type Vaga,
  type Wall,
} from './blueprintKernel';

/** As peças do pavimento visíveis, por família. Família ausente = nenhuma peça dela. */
export interface PecasDoLaco {
  paredes?: readonly Pick<Wall, 'id' | 'a' | 'b' | 'thicknessMm'>[];
  limites?: readonly Pick<Boundary, 'id' | 'a' | 'b'>[];
  estruturas?: readonly Structural[];
  /** Medições: polígono, linha ou pontos. */
  medicoes?: readonly { id: string; tipo: string; pontos: Point[] }[];
  trechos?: readonly Pick<Trecho, 'id' | 'a' | 'b'>[];
  terminais?: readonly Pick<Terminal, 'id' | 'at'>[];
  quadros?: readonly Pick<Quadro, 'id' | 'at'>[];
  guardaCorpos?: readonly Pick<GuardaCorpo, 'id' | 'pontos'>[];
  muros?: readonly Pick<Muro, 'id' | 'pontos'>[];
  rodapes?: readonly Pick<TrechoDeRodape, 'id' | 'pontos'>[];
  revestimentos?: readonly Pick<TrechoDeRevestimento, 'id' | 'pontos'>[];
  componentes?: readonly Componente[];
  vagas?: readonly Vaga[];
  nucleos?: readonly Pick<Nucleo, 'id' | 'ring'>[];
  escadas?: readonly Escada[];
  blocos?: readonly Pick<Bloco, 'id' | 'pontos'>[];
  subRegioes?: readonly Pick<SubRegiao, 'id' | 'pontos'>[];
  aguas?: readonly Pick<Agua, 'id' | 'pontos'>[];
  cameras?: readonly Pick<Camera, 'id' | 'posicao'>[];
}

/** As arestas de uma sequência de pontos. `fechado` acrescenta a de volta. */
function arestas(pontos: readonly Point[], fechado: boolean) {
  const saida: { a: Point; b: Point }[] = [];
  for (let i = 0; i + 1 < pontos.length; i++) saida.push({ a: pontos[i], b: pontos[i + 1] });
  if (fechado && pontos.length > 2) saida.push({ a: pontos[pontos.length - 1], b: pontos[0] });
  return saida;
}

/** Todos os vértices caem dentro do retângulo? — o laço "janela". */
function anelDentroDe(pontos: readonly Point[], ret: Point[]): boolean {
  return pontos.length > 0 && pontos.every((p) => pointInPolygon(ret, p));
}

/**
 * A figura encosta no retângulo? — o laço "interseção".
 *
 * Três testes, e os três são necessários: vértice dentro do retângulo (figura parcialmente dentro), canto do retângulo
 * dentro da figura (retângulo pequeno inteiramente dentro de uma parede grossa) e cruzamento de arestas (a figura
 * atravessa o retângulo de lado a lado, sem nenhum vértice dentro).
 */
function anelToca(pontos: readonly Point[], ret: Point[], fechado: boolean): boolean {
  if (pontos.length === 0) return false;
  if (pontos.some((p) => pointInPolygon(ret, p))) return true;
  if (fechado && pontos.length > 2 && ret.some((p) => pointInPolygon(pontos as Point[], p))) return true;
  for (const s of arestas(pontos, fechado)) {
    for (const t of arestas(ret, true)) {
      if (intersectSegments(s, t).kind !== 'none') return true;
    }
  }
  return false;
}

/** Cada peça com a sua figura em planta: anel fechado (corpo), polilinha aberta (linha) ou ponto. */
function figuras(pecas: PecasDoLaco): { id: string; pontos: readonly Point[]; fechado: boolean }[] {
  const f: { id: string; pontos: readonly Point[]; fechado: boolean }[] = [];
  const anel = (id: string, pontos: readonly Point[]) => pontos.length > 0 && f.push({ id, pontos, fechado: true });
  const linha = (id: string, pontos: readonly Point[]) => pontos.length > 0 && f.push({ id, pontos, fechado: false });

  // A parede pelo CORPO, não pelo eixo: parede grossa raspando a borda se comportaria de um jeito que ninguém explica
  // olhando para a tela.
  for (const w of pecas.paredes ?? []) anel(w.id, cantosDaParede(w.a, w.b, w.thicknessMm));
  // Limite e trecho são linhas sem corpo: o "anel" deles são as duas pontas (a PRUMADA, com as duas no mesmo lugar,
  // vira um ponto — que é o que ela é em planta).
  for (const b of pecas.limites ?? []) linha(b.id, [b.a, b.b]);
  // A peça circular entra pelo quadrado envolvente, que é o que o contorno devolve: no laço a folga é a favor do usuário.
  for (const s of pecas.estruturas ?? []) anel(s.id, contornoEmPlanta(s));
  for (const m of pecas.medicoes ?? []) (m.tipo === 'POLIGONO' ? anel : linha)(m.id, m.pontos);
  for (const t of pecas.trechos ?? []) linha(t.id, [t.a, t.b]);
  // Terminal, quadro e câmera são PONTOS: as duas convenções dão a mesma resposta.
  for (const t of pecas.terminais ?? []) linha(t.id, [t.at]);
  for (const q of pecas.quadros ?? []) linha(q.id, [q.at]);
  for (const c of pecas.cameras ?? []) linha(c.id, [c.posicao]);
  // Polilinhas: o guarda-corpo da varanda, o muro, o rodapé e o revestimento.
  for (const g of pecas.guardaCorpos ?? []) linha(g.id, g.pontos);
  for (const m of pecas.muros ?? []) linha(m.id, m.pontos);
  for (const r of pecas.rodapes ?? []) linha(r.id, r.pontos);
  for (const r of pecas.revestimentos ?? []) linha(r.id, r.pontos);
  // Peças de corpo.
  for (const c of pecas.componentes ?? []) anel(c.id, contornoDoComponente(c));
  for (const v of pecas.vagas ?? []) anel(v.id, contornoDaVaga(v));
  for (const n of pecas.nucleos ?? []) anel(n.id, n.ring);
  for (const e of pecas.escadas ?? []) anel(e.id, contornoDaEscada(e));
  for (const b of pecas.blocos ?? []) anel(b.id, b.pontos);
  for (const s of pecas.subRegioes ?? []) anel(s.id, s.pontos);
  for (const a of pecas.aguas ?? []) anel(a.id, a.pontos);
  return f;
}

/**
 * O que o laço de `origem` a `atual` (mm do modelo) pegou. `atenuados`: camada em meio-tom é referência — o laço não
 * a pega.
 */
export function idsNoLaco(origem: Point, atual: Point, pecas: PecasDoLaco, atenuados?: ReadonlySet<string>): string[] {
  const ret = retanguloPorCantos(origem, atual);
  if (ret.length === 0) return [];
  const soDentro = atual.x >= origem.x;
  const pegos: string[] = [];
  for (const { id, pontos, fechado } of figuras(pecas)) {
    if (atenuados?.has(id)) continue;
    if (soDentro ? anelDentroDe(pontos, ret) : anelToca(pontos, ret, fechado)) pegos.push(id);
  }
  return pegos;
}

/** O Ctrl+A: todas as peças das MESMAS famílias do laço — "mover a planta toda" não deixa a varanda para trás. */
export function idsDeTodasAsPecas(pecas: PecasDoLaco): string[] {
  return figuras(pecas).map((f) => f.id);
}
