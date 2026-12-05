// utils/espelhoMapaDoLazer.ts
//
// MAPA DO LAZER NO ESPELHO (E5 de docs/planos/2026-12-02-espelho-publico-do-comprador.md, 05/12/2026).
//
// A implantação do empreendimento com pinos numerados; cada pino é uma área LAZER de Empreendimento › Áreas comuns
// (nome, descrição, área) com a foto do espaço. Os portais recebem o mapa pronto em cada torre (`mapa_do_lazer`, de
// `fn_espelho_mapa_do_lazer`); o 3D aberto dentro do app monta o mesmo formato a partir das tabelas.
//  - `mapaDoLazerDaColuna`: o que chegar fora do formato vira null (ou o pino sai) — o espelho nunca dá erro por isso.
//  - `fracaoNoRetangulo`: o ponto da tela em fração (0–1) da imagem inteira — o que o banco guarda.
// Puro: entra no pacote dos portais.

/** Um pino do mapa, já com o cartão da área. O número mostrado é a posição na lista (1, 2, 3…). */
export interface PinoDoLazer {
  x: number;
  y: number;
  nome: string;
  descricao: string | null;
  /** m² da área comum. */
  area: number | null;
  foto_url: string | null;
}

export interface MapaDoLazer {
  imagem_url: string;
  pinos: PinoDoLazer[];
}

const fracao = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
const texto = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);
const numero = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);

function pinoDaColuna(raw: unknown): PinoDoLazer | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  const nome = texto(p.nome);
  if (!fracao(p.x) || !fracao(p.y) || !nome) return null;
  return { x: p.x, y: p.y, nome, descricao: texto(p.descricao), area: numero(p.area), foto_url: texto(p.foto_url) };
}

/** `mapa_do_lazer` de uma torre, como a RPC devolve. Sem imagem não há mapa; pino fora do formato sai. */
export function mapaDoLazerDaColuna(raw: unknown): MapaDoLazer | null {
  if (!raw || typeof raw !== 'object') return null;
  const m = raw as Record<string, unknown>;
  const imagem_url = texto(m.imagem_url);
  if (!imagem_url) return null;
  const pinos = (Array.isArray(m.pinos) ? m.pinos : []).map(pinoDaColuna).filter((p): p is PinoDoLazer => p !== null);
  return { imagem_url, pinos };
}

/** O primeiro mapa válido das torres (todas as torres de um empreendimento trazem o mesmo). */
export function mapaDoLazerDasTorres(linhas: readonly { mapa_do_lazer?: unknown }[] | null | undefined): MapaDoLazer | null {
  for (const l of linhas ?? []) {
    const m = mapaDoLazerDaColuna(l?.mapa_do_lazer);
    if (m) return m;
  }
  return null;
}

export const MOTIVO_SEM_LAZER = 'O mapa do lazer deste empreendimento ainda não foi cadastrado.';

/** "120 m²" (sem casas quando inteiro; uma casa senão). */
export const textoDaArea = (m2: number | null): string | null =>
  m2 === null ? null : `${m2.toLocaleString('pt-BR', { maximumFractionDigits: Number.isInteger(Math.round(m2 * 10) / 10) ? 0 : 1 })} m²`;

/** O ponto (clientX, clientY) em fração do retângulo da imagem, preso a 0–1 e arredondado a 4 casas. null = sem tamanho. */
export function fracaoNoRetangulo(r: { left: number; top: number; width: number; height: number }, clientX: number, clientY: number): { x: number; y: number } | null {
  if (!(r.width > 0) || !(r.height > 0)) return null;
  const preso = (v: number) => Math.min(1, Math.max(0, Math.round(v * 10000) / 10000));
  return { x: preso((clientX - r.left) / r.width), y: preso((clientY - r.top) / r.height) };
}
