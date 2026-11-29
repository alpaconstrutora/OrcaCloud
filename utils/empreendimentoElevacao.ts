// utils/empreendimentoElevacao.ts
//
// A elevação da unidade e da área comum (29/11/2026, docs/planos/2026-11-29-unidades-barra-e-elevacao.md):
// "ao selecionar o pavimento de uma unidade ou de uma área comum a elevação já é automaticamente puxada, porém
// permita inserção manual de elevação".
//
// A elevação do PAVIMENTO é uma conta só: `estruturaDaTorre` (a mesma da tabela de Pavimentos e da massa da Planta).
// A unidade/área guarda só o que foi DIGITADO nela (`elevacao_m`); null = segue o pavimento, e muda junto se o
// pavimento mudar. Gravar o mesmo valor do pavimento grava null — o campo vem preenchido com a do pavimento, e
// salvar sem mexer não pode "congelar" a elevação.
import { estruturaDaTorre, type PisoDaTorre, type TorreParaEstrutura } from './blueprintEstruturaDaTorre';
import type { EmpreendimentoFloor } from '../types/empreendimento';

/** "+3,50", "-6" ou "745,30" → metros; vazio → null; fora de -1000 a 10000 m → `false` (a faixa do banco). */
export function lerElevacao(texto: string): number | null | false {
  const t = texto.trim().replace(',', '.').replace(/^\+/, '');
  if (!t) return null;
  const v = Math.round(Number(t) * 100) / 100;
  return Number.isFinite(v) && v >= -1000 && v <= 10000 ? v : false;
}

/** Metros com sinal: +0,00, -6,00. */
export const fmtElevacao = (m: number) => `${m < 0 ? '-' : '+'}${Math.abs(m).toFixed(2).replace('.', ',')}`;

export const MSG_ELEVACAO_DIGITADA = 'Elevação em metros, ex.: +3,00 ou -6,00 (ou vazio, para seguir o pavimento).';

/** Os andares da torre (número → piso), com a elevação de cada um. */
export function pisosDaTorre(torre: TorreParaEstrutura, pavimentos: EmpreendimentoFloor[]): Map<number, PisoDaTorre> {
  const e = estruturaDaTorre(torre, pavimentos);
  return new Map([...e.garagens, ...e.acima].map(p => [p.numero, p] as const));
}

/** Elevação do andar em metros (centímetros redondos), ou undefined sem andar/sem estrutura. */
export function elevacaoDoAndar(pisos: ReadonlyMap<number, PisoDaTorre>, andar: number | null | undefined): number | undefined {
  if (andar == null || !Number.isFinite(andar)) return undefined;
  const p = pisos.get(andar);
  return p ? Math.round(p.elevacaoMm / 10) / 100 : undefined;
}

export type OrigemDaElevacao = 'MANUAL' | 'PAVIMENTO' | 'CALCULADA';
export interface ElevacaoEfetiva {
  /** Metros (o 1º andar, quando o pavimento se repete). */
  m: number;
  /** O último andar do pavimento repetido (só quando segue o pavimento e ele se repete). */
  ateM?: number;
  origem: OrigemDaElevacao;
}

/**
 * A elevação que vale: a digitada; senão a do pavimento — de `andarDe` a `andarAte` quando ele se repete
 * (área comum ligada ao pavimento-modelo). null = nem uma nem outra.
 */
export function elevacaoEfetiva(
  digitada: number | null | undefined,
  pisos: ReadonlyMap<number, PisoDaTorre>,
  andarDe: number | null | undefined,
  andarAte?: number | null,
): ElevacaoEfetiva | null {
  if (digitada != null && Number.isFinite(Number(digitada))) return { m: Number(digitada), origem: 'MANUAL' };
  if (andarDe == null || !Number.isFinite(andarDe)) return null;
  const p = pisos.get(andarDe);
  if (!p) return null;
  const m = Math.round(p.elevacaoMm / 10) / 100;
  const ate = andarAte != null && andarAte !== andarDe ? elevacaoDoAndar(pisos, andarAte) : undefined;
  return { m, ...(ate !== undefined ? { ateM: ate } : {}), origem: p.elevacaoDigitada ? 'PAVIMENTO' : 'CALCULADA' };
}

/** "+2,70 m", "+3,00 → +45,00 m (calc.)", "+3,10 m (manual)" ou "—". */
export function textoDaElevacao(e: ElevacaoEfetiva | null): string {
  if (!e) return '—';
  const faixa = e.ateM !== undefined ? `${fmtElevacao(e.m)} → ${fmtElevacao(e.ateM)}` : fmtElevacao(e.m);
  return `${faixa} m${e.origem === 'CALCULADA' ? ' (calc.)' : e.origem === 'MANUAL' ? ' (manual)' : ''}`;
}

export const TITULO_DA_ORIGEM: Record<OrigemDaElevacao, string> = {
  MANUAL: 'Digitada aqui (não segue o pavimento)',
  PAVIMENTO: 'A do pavimento, digitada no cadastro de pavimentos (aba Torres)',
  CALCULADA: 'A do pavimento, calculada: a elevação do térreo da torre + os pés-direitos de baixo (3,00 m onde não há)',
};

/** O texto que o campo mostra para uma elevação: "+3,00" ou "" (sem valor). */
export const elevacaoDigitavel = (m: number | null | undefined) => (m == null ? '' : fmtElevacao(Number(m)));

/**
 * A coluna "Elevação (m)" das planilhas (29/11/2026): em branco = não mexe (`undefined`, a regra da planilha);
 * igual à do pavimento = segue o pavimento (`null`); outro valor = digitada; inválido = mensagem de erro.
 * A exportação leva a elevação que vale (a digitada ou a do pavimento), então reimportar não muda nada.
 */
export function elevacaoDaPlanilha(texto: string, doPavimento: number | undefined): { valor?: number | null; erro?: string } {
  if (!texto.trim()) return {};
  const v = elevacaoParaGravar(texto, doPavimento);
  return v === false ? { erro: `Elevação: "${texto}" não é elevação em metros (ex.: +3,00 ou -6,00).` } : { valor: v };
}

/** Texto do antes → depois da prévia: null = "do pavimento". */
export const textoDaElevacaoGravada = (m: number | null | undefined) => (m == null ? 'do pavimento' : `${fmtElevacao(Number(m))} m`);

/**
 * O que gravar em `elevacao_m` a partir do campo: vazio ou igual à do pavimento → null (segue o pavimento);
 * outro valor → ele (manual); inválido → `false`.
 */
export function elevacaoParaGravar(texto: string, doPavimento: number | undefined): number | null | false {
  const v = lerElevacao(texto);
  if (v === false || v === null) return v;
  if (doPavimento !== undefined && Math.round(v * 100) === Math.round(doPavimento * 100)) return null;
  return v;
}
