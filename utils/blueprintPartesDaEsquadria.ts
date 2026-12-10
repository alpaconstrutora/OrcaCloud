/**
 * MEDIDAS DAS PARTES DA ESQUADRIA — frente 3a "material por parte" (09/12/2026).
 *
 * O orçamento mede marco, folha, vidro e travessa pelos MESMOS retângulos que o 3D desenha
 * (`retangulosDasPartes`), para a medida nunca discordar do que se vê. Por parte:
 *   comprimentoM  soma do lado MAIOR de cada retângulo (perfil: batentes + verga + montantes; travessa: a largura);
 *   areaM2        soma das áreas (folha cega, vidro);
 *   unidades      quantos retângulos — salvo o caixilho, que é 1 por esquadria (o quadro é uma peça só).
 * Sem `configuracao` (folhas não desenhadas), tudo zero: o orçamento avisa, não inventa folha.
 */
import { PARTES_DA_ESQUADRIA, type ParteDaEsquadria } from './blueprintKernel';
import { retangulosDasPartes, type AberturaComFolhas } from './blueprintFolhas';

export interface MedidaDaParte {
  comprimentoM: number;
  areaM2: number;
  unidades: number;
}

export function medidasDasPartes(o: AberturaComFolhas, espessuraDaParedeMm: number): Record<ParteDaEsquadria, MedidaDaParte> {
  const saida = Object.fromEntries(PARTES_DA_ESQUADRIA.map((p) => [p, { comprimentoM: 0, areaM2: 0, unidades: 0 }])) as Record<ParteDaEsquadria, MedidaDaParte>;
  for (const q of retangulosDasPartes(o, espessuraDaParedeMm)) {
    const u = q.u1 - q.u0;
    const v = q.v1 - q.v0;
    const m = saida[q.parte];
    m.comprimentoM += Math.max(u, v) / 1000;
    m.areaM2 += (u * v) / 1e6;
    m.unidades += 1;
  }
  if (saida.CAIXILHO.unidades > 0) saida.CAIXILHO.unidades = 1;
  return saida;
}
