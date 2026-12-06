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
 * "5º pavimento", "Subsolo 1", "Térreo"); senão o primeiro. Só número solto não vale — "Planta 05/12/2026" não é o 5º.
 */
export function andarSugerido(nomeDoPavimento: string | null, andares: readonly AndarDaTorre[]): number | null | undefined {
  if (andares.length === 0) return undefined;
  if (nomeDoPavimento) {
    const alvo = normalizar(nomeDoPavimento);
    const igual = andares.find((a) => normalizar(a.nome) === alvo);
    if (igual) return igual.andar;
    let n: number | null = null;
    if (/\bterreo\b/.test(alvo)) n = 0;
    const sub = alvo.match(/\bsubsolo\s*(\d+)/);
    if (sub) n = -Number(sub[1]);
    const antes = alvo.match(/\b(?:pavimento|andar|piso|tipo)\s*(\d+)/);
    const depois = alvo.match(/\b(\d+)\s*[ºo°]?\s*(?:pavimento|andar|piso)\b/);
    if (n === null && (antes || depois)) n = Number((antes ?? depois)![1]);
    if (n !== null && andares.some((a) => a.andar === n)) return n;
  }
  return andares[0].andar;
}

export interface LinhaParaTrazer {
  unitId: string;
  /** Nome no Empreendimento. */
  nome: string;
  /** O número que a unidade terá no estudo (ou tem, se já existe). */
  numero: string;
  tipologia: string | null;
  /** A unidade do estudo que já é esta — pela chave gravada ou pelo mesmo número; `null` = nova. */
  existente: { id: string; uid: string; numero: string } | null;
  /** A chave gravada hoje no Empreendimento (para não regravar a mesma). */
  chaveGravada: string | null;
}

export function linhasParaTrazer(unidades: readonly EmpreendimentoUnit[], model: BlueprintModel): LinhaParaTrazer[] {
  const doEstudo = model.unidades ?? [];
  const porUid = new Map(doEstudo.map((u) => [u.uid, u]));
  const porNumero = new Map(doEstudo.map((u) => [u.numero, u]));
  const usados = new Set(doEstudo.map((u) => u.numero));
  let semNome = 0;
  return unidades.map((u) => {
    const original = (u.name ?? '').trim() || `Unidade ${++semNome}`;
    const chaveGravada = u.blueprint_unidade_chave ?? null;
    const ja = (chaveGravada ? porUid.get(chaveGravada) : undefined) ?? porNumero.get(cortar(original, MAX_NUMERO_DE_UNIDADE));
    const tipologia = u.typology?.trim() ? cortar(u.typology.trim(), MAX_TIPOLOGIA_DE_UNIDADE) : null;
    if (ja) return { unitId: u.id, nome: original, numero: ja.numero, tipologia, existente: { id: ja.id, uid: ja.uid, numero: ja.numero }, chaveGravada };
    const numero = numeroUnicoDaUnidade(original, usados);
    usados.add(numero);
    return { unitId: u.id, nome: original, numero, tipologia, existente: null, chaveGravada };
  });
}

/** Um `AddUnidade` por unidade nova — num lote só (o kernel roda a cauda por comando). */
export function comandosDasUnidades(linhas: readonly LinhaParaTrazer[]): Command[] {
  return linhas.filter((l) => !l.existente).map((l): Command => ({ type: 'AddUnidade', numero: l.numero, tipologia: l.tipologia }));
}
