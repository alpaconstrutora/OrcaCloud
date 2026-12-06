/**
 * TRAZER UNIDADES DO EMPREENDIMENTO (06/12/2026): *"Coluna unidade esta vazia. Ao sincronizar a planta inteligente
 * com empreendimento, trazer as unidades de empreendimento."* Decisão do usuário: escolhendo TORRE e ANDAR — a planta
 * desenhada é de um pavimento, e o Empreendimento tem as unidades do prédio inteiro.
 *
 * Puro: quais andares a torre tem, qual sugerir pelo nome do pavimento ativo, e quais unidades do andar viram
 * `AddUnidade` (as que o estudo já tem — pela chave gravada ou pelo número — ficam). Quem roda o lote e grava a
 * ligação de volta (`empreendimento_units.blueprint_unidade_chave`) é a tela.
 */
import { MAX_NUMERO_DE_UNIDADE, MAX_TIPOLOGIA_DE_UNIDADE, type BlueprintModel, type Command } from './blueprintKernel';
import type { EmpreendimentoFloor, EmpreendimentoTower, EmpreendimentoUnit } from '../types/empreendimento';
import { numeroUnicoDaUnidade, rotuloDoAndar } from './blueprintEstudoDoEmpreendimento';
import { unidadesDoPredio } from './blueprintUnidadesDoPredio';

export { numeroUnicoDaUnidade };

const cortar = (s: string, max: number) => (s.length > max ? s.slice(0, max).trimEnd() : s);

export interface AndarDaTorre {
  /** `null` = unidades sem andar no cadastro. */
  andar: number | null;
  nome: string;
}

/** Os andares que têm unidade, em ordem, com o nome do cadastro de pavimentos (o "Tipo" repetido vira "Tipo 3"). */
export function andaresDaTorre(torre: Pick<EmpreendimentoTower, 'units'>, pavimentos: readonly EmpreendimentoFloor[]): AndarDaTorre[] {
  const numeros = new Set<number>();
  let semAndar = false;
  for (const u of torre.units ?? []) {
    if (u.floor === undefined || u.floor === null) semAndar = true;
    else numeros.add(u.floor);
  }
  const nomeDo = (n: number) => {
    const fl = pavimentos.find((f) => n >= f.floor_number && n < f.floor_number + Math.max(1, f.repeat_count || 1));
    if (!fl) return rotuloDoAndar(n);
    const base = fl.name?.trim() || rotuloDoAndar(n);
    return Math.max(1, fl.repeat_count || 1) > 1 ? `${base} ${n}` : base;
  };
  const andares: AndarDaTorre[] = [...numeros].sort((a, b) => a - b).map((n) => ({ andar: n, nome: nomeDo(n) }));
  if (semAndar) andares.push({ andar: null, nome: 'Sem andar' });
  return andares;
}

const normalizar = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

/**
 * O andar que combina com o pavimento ativo da Planta: o de nome igual; senão o número do nome ("Pavimento 5",
 * "5º pavimento", "Subsolo 1", "1º Subsolo", "SS1", "Térreo"; "Subsolo" sem número é o 1º); senão o primeiro. Só
 * número solto não vale — "Planta 05/12/2026" não é o 5º.
 */
export function andarSugerido(nomeDoPavimento: string | null, andares: readonly AndarDaTorre[]): number | null | undefined {
  if (andares.length === 0) return undefined;
  if (nomeDoPavimento) {
    const alvo = normalizar(nomeDoPavimento);
    const igual = andares.find((a) => normalizar(a.nome) === alvo);
    if (igual) return igual.andar;
    let n: number | null = null;
    if (/\bterreo\b/.test(alvo)) n = 0;
    // Número ANTES de "subsolo" só com ordinal ("1º Subsolo"): em "Torre 3 Subsolo" o 3 é da torre (revisão de 07/12).
    const sub = alvo.match(/\bsubsolo\s*(\d+)/) ?? alvo.match(/\b(\d+)\s*[ºo°]\s*subsolo\b/) ?? alvo.match(/\bss\s*-?\s*(\d+)\b/);
    if (sub) n = -Number(sub[1]);
    else if (n === null && /\bsubsolo\b/.test(alvo)) n = -1;
    const antes = alvo.match(/\b(?:pavimento|andar|piso|tipo)\s*(\d+)/);
    const depois = alvo.match(/\b(\d+)\s*[ºo°]?\s*(?:pavimento|andar|piso)\b/);
    if (n === null && (antes || depois)) n = Number((antes ?? depois)![1]);
    if (n !== null && andares.some((a) => a.andar === n)) return n;
  }
  return andares[0].andar;
}

const palavras = (t: string) => ` ${normalizar(t).replace(/[^a-z0-9]+/g, ' ').trim()} `;

/**
 * A torre que o "Trazer" abre (07/12/2026 — antes, sempre a primeira): a CITADA no nome do pavimento ativo ("Tipo -
 * Torre B"; nome curto como "B" só com "torre"/"bloco" antes, ou no formato do estudo gerado pelo Empreendimento,
 * "B · Pavimento 3" — senão "Planta b" viraria a Torre B); senão a das unidades já ligadas a este estudo (a mais
 * ligada); senão a primeira. O nome vem antes (revisão de 07/12): num estudo de várias torres, as ligadas são de
 * todos os pavimentos e mandariam sempre para a mesma.
 */
export function torreSugerida(torres: readonly EmpreendimentoTower[], nomeDoPavimento: string | null, model: BlueprintModel): string | undefined {
  if (torres.length === 0) return undefined;
  if (nomeDoPavimento) {
    const alvo = palavras(nomeDoPavimento);
    const cru = normalizar(nomeDoPavimento);
    const citada = torres.find((t) => {
      const nome = palavras(t.name ?? '').trim();
      if (!nome) return false;
      if (cru.startsWith(`${normalizar((t.name ?? '').trim())} ·`)) return true;
      const curto = !nome.includes(' ') && nome.length <= 2;
      return curto ? alvo.includes(` torre ${nome} `) || alvo.includes(` bloco ${nome} `) : alvo.includes(` ${nome} `);
    });
    if (citada) return citada.id;
  }
  const chaves = new Set(unidadesDoPredio(model).unidades.map((u) => u.chave));
  let ligada: { id: string; n: number } | null = null;
  for (const t of torres) {
    const n = (t.units ?? []).filter((u) => !!u.blueprint_unidade_chave && chaves.has(u.blueprint_unidade_chave)).length;
    if (n > 0 && (!ligada || n > ligada.n)) ligada = { id: t.id, n };
  }
  return ligada?.id ?? torres[0].id;
}

export interface LinhaParaTrazer {
  unitId: string;
  /** Nome no Empreendimento. */
  nome: string;
  /** O número que a unidade terá no estudo (ou tem, se já existe). */
  numero: string;
  tipologia: string | null;
  /**
   * A unidade DO PRÉDIO que já é esta (`unidadesDoPredio`: as do kernel e as DERIVADAS dos andares copiados do tipo,
   * chave `uid:levelUid`) — pela chave gravada ou pelo mesmo número; `null` = nova. `chave` é o que se grava de volta.
   */
  existente: { chave: string; numero: string; derivada: boolean } | null;
  /** A chave gravada hoje no Empreendimento (para não regravar a mesma). */
  chaveGravada: string | null;
}

/**
 * `todasDoEmpreendimento`: as unidades de TODAS as torres (revisão de 06/12/2026). Casar pelo número só quando o nome é
 * único no Empreendimento e a unidade da Planta não é de outra unidade dele — a 101 da Torre B não pode herdar a chave
 * da 101 da Torre A (a regra da devolução, `utils/nbr12721/vinculos.ts`: nada de palpite entre "101" e "101").
 */
export function linhasParaTrazer(
  unidades: readonly EmpreendimentoUnit[],
  model: BlueprintModel,
  todasDoEmpreendimento: readonly EmpreendimentoUnit[] = unidades,
): LinhaParaTrazer[] {
  const doPredio = unidadesDoPredio(model).unidades;
  const porChave = new Map(doPredio.map((u) => [u.chave, u]));
  const porNumero = new Map<string, (typeof doPredio)[number] | null>();
  for (const u of doPredio) porNumero.set(u.numero, porNumero.has(u.numero) ? null : u); // número repetido na Planta: sem palpite
  const usados = new Set(doPredio.map((u) => u.numero));
  const chaveDe = new Map<string, string>(); // chave da Planta → unidade do Empreendimento que já a tem
  for (const u of todasDoEmpreendimento) if (u.blueprint_unidade_chave) chaveDe.set(u.blueprint_unidade_chave, u.id);
  const vezesDoNome = new Map<string, number>();
  for (const u of todasDoEmpreendimento) {
    const k = normalizar((u.name ?? '').replace(/\s+/g, ''));
    if (k) vezesDoNome.set(k, (vezesDoNome.get(k) ?? 0) + 1);
  }
  let semNome = 0;
  return unidades.map((u) => {
    const original = (u.name ?? '').trim() || `Unidade ${++semNome}`;
    const chaveGravada = u.blueprint_unidade_chave ?? null;
    const tipologia = u.typology?.trim() ? cortar(u.typology.trim(), MAX_TIPOLOGIA_DE_UNIDADE) : null;
    let ja = chaveGravada ? porChave.get(chaveGravada) : undefined;
    if (!ja) {
      const candidata = porNumero.get(cortar(original, MAX_NUMERO_DE_UNIDADE)) ?? undefined;
      const nomeUnico = (vezesDoNome.get(normalizar(original.replace(/\s+/g, ''))) ?? 1) <= 1;
      const livre = candidata && (chaveDe.get(candidata.chave) ?? u.id) === u.id;
      if (candidata && nomeUnico && livre) ja = candidata;
    }
    if (ja) return { unitId: u.id, nome: original, numero: ja.numero, tipologia, existente: { chave: ja.chave, numero: ja.numero, derivada: ja.derivada }, chaveGravada };
    const numero = numeroUnicoDaUnidade(original, usados);
    usados.add(numero);
    return { unitId: u.id, nome: original, numero, tipologia, existente: null, chaveGravada };
  });
}

/** Um `AddUnidade` por unidade nova — num lote só (o kernel roda a cauda por comando). */
export function comandosDasUnidades(linhas: readonly LinhaParaTrazer[]): Command[] {
  return linhas.filter((l) => !l.existente).map((l): Command => ({ type: 'AddUnidade', numero: l.numero, tipologia: l.tipologia }));
}
