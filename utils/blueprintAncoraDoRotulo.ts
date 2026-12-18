/**
 * ONDE O NOME DO AMBIENTE APARECE (18/12/2026). Print do Garden: "Corredor" em cima da parede — o rótulo tinha sido
 * gravado a 13 mm do eixo da parede de baixo (o anel do ambiente corre no EIXO, então o ponto estava "dentro" dele, mas
 * dentro da parede). A posição gravada continua como está — é ela que liga a etiqueta ao ambiente (`aplicarEtiquetas`)
 * e pode ser o texto do DXF importado. O nome aparece nela quando ela cai no VÃO do ambiente (face a face, `vazio`);
 * senão, no ponto de maior folga do vão (`interiorPoint` com `porFolga`). Puro.
 */
import { interiorPoint, pointInPolygon, type Point, type Space } from './blueprintKernel';

export function ancoraDoRotulo(s: Space, etiqueta: { at: Point } | undefined): Point {
  const v = s.vazio;
  if (!etiqueta) return interiorPoint(s.ring, s.holes);
  if (!v || v.ring.length < 3) return etiqueta.at;
  const noVao = pointInPolygon(v.ring, etiqueta.at) && !v.holes.some((h) => pointInPolygon(h, etiqueta.at));
  return noVao ? etiqueta.at : interiorPoint(v.ring, v.holes, true);
}
