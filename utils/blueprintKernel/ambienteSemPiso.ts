/**
 * AMBIENTE VAZIO — SEM PISO (0.132.0, 17/12/2026): onde o ambiente é buraco (shaft, poço, pé-direito duplo), não há a
 * laje do piso dele. Irmão de `furosDaEscada` e `furosDoNucleo`: derivado a cada leitura, nunca gravado.
 *
 * ─── QUAL LAJE ──────────────────────────────────────────────────────────────
 *
 * A do PISO do pavimento do ambiente, pela cota ABSOLUTA (a mesma razão da escada: a laje de piso tanto é desenhada no
 * pavimento de baixo com base no teto quanto no próprio pavimento com base negativa): acima do pavimento de baixo e até
 * a cota do pavimento do ambiente. No pavimento mais baixo, até 1 m abaixo da cota dele. A laje de TETO do buraco fica
 * inteira — é o piso do pavimento de cima, e lá o ambiente de cima diz se é buraco também.
 */
import { polygonArea, type Point } from './geom';
import { contornoEmPlanta, type BlueprintModel, type ObjectId } from './model';
import { recorteComum } from './sobreposicao';

export interface FuroDoAmbienteSemPiso {
  spaceId: ObjectId;
  structuralId: ObjectId;
  areaMm2: number;
  contorno: Point[];
}

/** Sem pavimento abaixo, quanto abaixo da cota ainda é a laje do piso. */
const FAIXA_DO_PISO_SEM_PAVIMENTO_ABAIXO_MM = 1000;

export function furosDosAmbientesSemPiso(model: BlueprintModel): FuroDoAmbienteSemPiso[] {
  const lajes = (model.structures ?? []).filter((s) => s.kind === 'LAJE');
  if (lajes.length === 0) return [];
  const vazias = new Set((model.labels ?? []).filter((l) => l.semPiso).map((l) => l.uid));
  if (vazias.size === 0) return [];
  const cotaDoNivel = new Map(model.levels.map((l) => [l.id, l.elevationMm]));
  const cotas = [...new Set(model.levels.map((l) => l.elevationMm))].sort((a, b) => a - b);
  const saida: FuroDoAmbienteSemPiso[] = [];
  for (const s of model.spaces) {
    if (!s.labelUid || !vazias.has(s.labelUid) || s.ring.length < 3) continue;
    const cota = cotaDoNivel.get(s.levelId);
    if (cota === undefined) continue;
    const abaixo = cotas.filter((c) => c < cota).pop();
    const desde = abaixo ?? cota - FAIXA_DO_PISO_SEM_PAVIMENTO_ABAIXO_MM;
    for (const laje of lajes) {
      const base = cotaDoNivel.get(laje.levelId);
      if (base === undefined) continue;
      const cotaDaLaje = base + laje.baseMm;
      if (cotaDaLaje <= desde || cotaDaLaje > cota) continue;
      const contorno = recorteComum(s.ring, contornoEmPlanta(laje));
      if (contorno.length < 3) continue;
      const areaMm2 = Math.round(Math.abs(polygonArea(contorno)));
      if (areaMm2 <= 0) continue;
      saida.push({ spaceId: s.id, structuralId: laje.id, areaMm2, contorno });
    }
  }
  return saida;
}

/**
 * Os vãos que os ambientes vazios abrem no piso de UM pavimento (a "laje fina" que o 3D desenha no contorno dele),
 * recortados pelo anel — o irmão de `vaosDaEscadaNoPiso`.
 */
export function vaosDosAmbientesSemPisoNoPiso(model: BlueprintModel, levelId: ObjectId, anel: readonly Point[]): Point[][] {
  if (anel.length < 3) return [];
  const vazias = new Set((model.labels ?? []).filter((l) => l.semPiso && l.levelId === levelId).map((l) => l.uid));
  if (vazias.size === 0) return [];
  const saida: Point[][] = [];
  for (const s of model.spaces) {
    if (s.levelId !== levelId || !s.labelUid || !vazias.has(s.labelUid) || s.ring.length < 3) continue;
    const vao = recorteComum(s.ring, [...anel]);
    if (vao.length >= 3 && Math.abs(polygonArea(vao)) > 0) saida.push(vao);
  }
  return saida;
}
