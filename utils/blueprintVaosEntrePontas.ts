/**
 * VÃOS ENTRE PONTAS SOLTAS — a SUGESTÃO do editor (tirada de `BlueprintEditor` em 04/12/2026, para a régua de
 * não atravessar parede ter teste). O sistema NÃO decide qual fechar: só acha os pares e mede; quem conhece o
 * projeto escolhe na lista (ver o comentário de `vaosCandidatos` no editor).
 */
import type { Point, Wall } from './blueprintKernel';

/**
 * Um vão candidato: o par de pontas soltas e as paredes donas delas.
 *
 * `wallIds` existe para o vão da LISTA saber apontar o que lhe corresponde no
 * DESENHO. Sem ele a linha "Vão 3" era um texto solto — media, oferecia fechar,
 * e não dizia onde fica.
 */
export type Vao = { a: Point; b: Point; mm: number; wallIds: string[] };

/**
 * Ponta solta: onde ela está, de quem é, QUAL extremo é e onde fica o outro.
 *
 * `end` existe para `MoveVertex`, que move um extremo nomeado — sem ele a junção
 * de canto teria de redescobrir por comparação de coordenada qual das duas pontas
 * da parede é esta. `oposta` dá a direção do eixo, que é o que a junção segue e o
 * que o detector de vãos usa para exigir que as duas pontas estejam na mesma
 * linha.
 */
export type PontaSolta = { p: Point; wallId: string; end: 'a' | 'b'; oposta: Point };


/**
 * Quanto a ponta parceira pode sair da linha da parede e ainda contar como
 * continuação dela, em milímetro.
 *
 * Uma espessura de parede. Dois trechos da mesma parede saem do vetorizador
 * deslocados alguns centímetros um do outro (as faces do PDF não são exatas), e
 * recusar isso mataria vãos legítimos.
 */
const DESALINHO_MAX_MM = 150;

/**
 * A ponta `outra` está na LINHA da parede de `de`, adiante dela?
 *
 * ─── POR QUE ISTO EXISTE ────────────────────────────────────────────────────
 *
 * O detector emparelhava pontas soltas só por DISTÂNCIA. Numa planta real
 * (23/08/2026) o resultado foi um leque de diagonais: a ombreira de cima de uma
 * porta oferecida como "vão" contra o canto de uma parede a 1,86 m dali, do
 * outro lado do arco de abertura. Duas das três ofertas eram geometricamente
 * impossíveis, e aceitar qualquer uma criava uma PAREDE DIAGONAL atravessando o
 * cômodo — foi assim que o usuário topou com isto, lendo o desenho como bug da
 * geração de paredes.
 *
 * Abertura é interrupção de uma LINHA de parede: as duas pontas são as duas
 * ombreiras, e o vão entre elas continua o eixo das duas. O que não continua
 * eixo nenhum é canto aberto — e canto se resolve movendo a ponta, não fechando
 * com um trecho enviesado.
 *
 * ⚠️ Isto NÃO é o "fechar por colinearidade" que o Spike C reprovou. Lá a
 * máquina DECIDIA fechar sozinha, e fechava a borda de terraço que devia ficar
 * aberta. Aqui ela só deixa de OFERECER o que não pode ser abertura; a borda do
 * terraço continua na lista, e quem decide continua sendo quem conhece o
 * projeto.
 */
export function naMesmaLinha(de: PontaSolta, outra: PontaSolta): boolean {
  const ux = de.p.x - de.oposta.x;
  const uy = de.p.y - de.oposta.y;
  const comp = Math.hypot(ux, uy) || 1;
  const vx = outra.p.x - de.p.x;
  const vy = outra.p.y - de.p.y;

  // Para FRENTE: o vão continua a parede ALÉM da ponta. Sem este teste, uma
  // parede que corre rente a outra e termina antes dela emparelharia para trás,
  // por cima de si mesma.
  if ((vx * ux + vy * uy) / comp <= 0) return false;

  // Desvio LATERAL, não angular. Dois trechos deslocados 5 cm um do outro são a
  // mesma linha em qualquer tamanho de vão; em ângulo, esses mesmos 5 cm são 7°
  // num vão de 40 cm e 1° num de 3 m — o mesmo desenho seria aceito ou recusado
  // conforme o tamanho do vão, que é justamente o que não pode variar.
  return Math.abs((vx * uy - vy * ux) / comp) <= DESALINHO_MAX_MM;
}

/**
 * JUNTAR duas paredes na MESMA LINHA (08/12/2026, Banheiro Un. 103): onde a ponta `primeira` para.
 *
 * O Juntar leva as pontas ao cruzamento dos eixos — e paredes em linha não têm cruzamento: alinhadas pela face, com
 * espessuras diferentes, os eixos são paralelos e deslocados. A régua é a mesma do canto, "nenhuma parede gira":
 * a PRIMEIRA ponta clicada anda no próprio eixo até a altura da segunda, e a segunda fica onde está — a união cai
 * exatamente na ponta da outra, sem passar dela. `null` = não é continuação (de lado, para trás, fora da linha).
 */
export function continuacaoEmLinha(primeira: PontaSolta, segunda: PontaSolta): Point | null {
  if (!naMesmaLinha(primeira, segunda)) return null;
  const ux = primeira.p.x - primeira.oposta.x;
  const uy = primeira.p.y - primeira.oposta.y;
  const comp = Math.hypot(ux, uy);
  if (comp === 0) return null;
  const k = ((segunda.p.x - primeira.p.x) * ux + (segunda.p.y - primeira.p.y) * uy) / (comp * comp);
  return { x: Math.round(primeira.p.x + ux * k), y: Math.round(primeira.p.y + uy * k) };
}

/** Faixa de abertura de verdade: de 40 cm (passagem estreita) a 3 m (vão de sala). Fora disso é parede faltando. */
const VAO_SUGERIDO_MIN_MM = 400;
const VAO_SUGERIDO_MAX_MM = 3000;

/**
 * Os pares de pontas soltas que podem ser abertura: na mesma linha, de frente uma para a outra, de 40 cm a 3 m,
 * e SEM parede no caminho (04/12/2026, print "Vão 1 · 2,10 m": as duas pontas da parede de 15 cm, uma de cada
 * lado da de 20 cm que passa, eram oferecidas como um vão atravessando-a). Cada ponta entra num par só — o mais
 * curto ganha. `paredes` = as do pavimento; as donas das duas pontas não contam como obstáculo.
 */
export function vaosEntrePontas(soltas: readonly PontaSolta[], paredes: readonly (Pick<Wall, 'a' | 'b' | 'thicknessMm'> & { id?: string })[]): Vao[] {
  const distSeg = (q: Point, w: Pick<Wall, 'a' | 'b'>) => {
    const dx = w.b.x - w.a.x;
    const dy = w.b.y - w.a.y;
    const t = Math.max(0, Math.min(1, ((q.x - w.a.x) * dx + (q.y - w.a.y) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(q.x - (w.a.x + t * dx), q.y - (w.a.y + t * dy));
  };
  /** Algum ponto do miolo do vão (longe das duas pontas) dentro do corpo de uma parede que não é dona delas? */
  const atravessa = (a: PontaSolta, b: PontaSolta, mm: number) => {
    const passos = Math.max(2, Math.ceil(mm / 50));
    for (let k = 1; k < passos; k++) {
      const f = k / passos;
      // Junto das pontas mora o canto de quem as tem (as donas já não contam); o que importa é o miolo.
      if (f * mm < 60 || (1 - f) * mm < 60) continue;
      const q = { x: a.p.x + (b.p.x - a.p.x) * f, y: a.p.y + (b.p.y - a.p.y) * f } as Point;
      if (paredes.some((w) => w.id !== a.wallId && w.id !== b.wallId && distSeg(q, w) < w.thicknessMm / 2)) return true;
    }
    return false;
  };
  const pares: Vao[] = [];
  for (let i = 0; i < soltas.length; i++) {
    for (let j = i + 1; j < soltas.length; j++) {
      const a = soltas[i];
      const b = soltas[j];
      const mm = Math.round(Math.hypot(a.p.x - b.p.x, a.p.y - b.p.y));
      if (mm < VAO_SUGERIDO_MIN_MM || mm > VAO_SUGERIDO_MAX_MM) continue;
      // Perto NÃO basta — as duas pontas têm que estar na mesma linha.
      if (!naMesmaLinha(a, b) || !naMesmaLinha(b, a)) continue;
      if (atravessa(a, b, mm)) continue;
      // `Set` porque as duas pontas podem ser da MESMA parede — um trecho curto e solto, com os dois extremos
      // livres. Selecionar o id repetido faria o painel anunciar "2 paredes" onde há uma.
      pares.push({ a: a.p, b: b.p, mm, wallIds: [...new Set([a.wallId, b.wallId])] });
    }
  }
  // Cada ponta entra num par só: o mais curto ganha.
  pares.sort((p, q) => p.mm - q.mm);
  const usada = new Set<string>();
  const escolhidos: Vao[] = [];
  for (const par of pares) {
    const ka = `${par.a.x},${par.a.y}`;
    const kb = `${par.b.x},${par.b.y}`;
    if (usada.has(ka) || usada.has(kb)) continue;
    usada.add(ka);
    usada.add(kb);
    escolhidos.push(par);
  }
  return escolhidos;
}

/**
 * O rótulo do vão SUGERIDO, no desenho e na lista (04/12/2026, pedido do usuário: separar o que foi importado do
 * que o app sugere). O número é o que liga a linha da lista ao tracejado no desenho.
 */
export function rotuloDaSugestaoDeVao(i: number, mm: number): string {
  return `Sugestão ${i + 1} · ${(mm / 1000).toFixed(2).replace('.', ',')} m`;
}

/** Identidade da sugestão (as duas pontas): a chave da linha na lista e o vão em destaque (05/12/2026). */
export function chaveDoVao(v: Pick<Vao, 'a' | 'b'>): string {
  return `${v.a.x},${v.a.y}-${v.b.x},${v.b.y}`;
}
