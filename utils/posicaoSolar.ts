// utils/posicaoSolar.ts
//
// POSIÇÃO DO SOL por latitude, dia do ano e HORA SOLAR — a conta astronômica que a Insolação da Planta
// (`blueprintInsolacao.ts`, que reexporta tudo daqui) e o Espelho de Vendas 3D (E4, `espelhoEntorno.ts`) usam.
// Separada em 04/12/2026 porque o Espelho entra no pacote dos portais e não pode puxar o grafo espacial da Planta.
// Puro, sem import.

export interface PosicaoSolar {
  /** Altura sobre o horizonte, graus (negativa = noite). */
  alturaGraus: number;
  /** A partir do norte, horário, 0–360. */
  azimuteGraus: number;
  acimaDoHorizonte: boolean;
}

export const DATAS_DE_REFERENCIA = {
  INVERNO: { dia: 172, rotulo: '21/06 · solstício de inverno', data: '2026-06-21' },
  EQUINOCIO: { dia: 80, rotulo: '21/03 · equinócio', data: '2026-03-21' },
  VERAO: { dia: 355, rotulo: '21/12 · solstício de verão', data: '2026-12-21' },
} as const;
export type DataDeReferencia = keyof typeof DATAS_DE_REFERENCIA;

const rad = (g: number) => (g * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

export function diaDoAno(data: string): number {
  const [y, m, d] = data.split('-').map(Number);
  if (!y || !m || !d) return DATAS_DE_REFERENCIA.INVERNO.dia;
  const inicio = Date.UTC(y, 0, 1);
  return Math.floor((Date.UTC(y, m - 1, d) - inicio) / 86_400_000) + 1;
}

/** Declinação solar (Cooper), graus. */
export function declinacaoSolarGraus(dia: number): number {
  return 23.45 * Math.sin(rad((360 / 365) * (284 + dia)));
}

export function posicaoSolar(latitudeGraus: number, dia: number, horaSolar: number): PosicaoSolar {
  const phi = rad(latitudeGraus);
  const delta = rad(declinacaoSolarGraus(dia));
  const H = rad(15 * (horaSolar - 12));
  const sinH = Math.sin(phi) * Math.sin(delta) + Math.cos(phi) * Math.cos(delta) * Math.cos(H);
  const h = Math.asin(Math.max(-1, Math.min(1, sinH)));
  const cosAz = (Math.sin(delta) - Math.sin(h) * Math.sin(phi)) / (Math.cos(h) * Math.cos(phi) || 1e-9);
  let az = deg(Math.acos(Math.max(-1, Math.min(1, cosAz))));
  if (H > 0) az = 360 - az; // tarde: o sol está a oeste
  return { alturaGraus: Math.round(deg(h) * 10) / 10, azimuteGraus: Math.round(az * 10) / 10, acimaDoHorizonte: deg(h) > 0 };
}

/** Direção UNITÁRIA do sol no espaço do desenho (x, y em planta; z para cima), dado o norte do desenho. */
export function direcaoDoSol(pos: PosicaoSolar, rotacaoNorteDeg: number | null | undefined): { x: number; y: number; z: number } {
  const th = rad(rotacaoNorteDeg ?? 0);
  const norte = { x: Math.sin(th), y: Math.cos(th) };
  const leste = { x: Math.cos(th), y: -Math.sin(th) };
  const az = rad(pos.azimuteGraus);
  const h = rad(pos.alturaGraus);
  const hx = norte.x * Math.cos(az) + leste.x * Math.sin(az);
  const hy = norte.y * Math.cos(az) + leste.y * Math.sin(az);
  return { x: hx * Math.cos(h), y: hy * Math.cos(h), z: Math.sin(h) };
}

/** Direção do sol como azimute da normal de uma fachada — para descrever "sol de nordeste". */
export function orientacaoDoSol(pos: PosicaoSolar): string {
  const idx = Math.round(pos.azimuteGraus / 45) % 8;
  return ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'][idx];
}
