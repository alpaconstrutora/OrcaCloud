/**
 * DE QUAL TORRE É ESTA PEÇA (14/12/2026).
 *
 * Plano: docs/planos/2026-12-14-levantamento-da-planta-5-niveis.md (F0.4/F0.5). Decisão do usuário ("os dois"): no
 * pavimento de UMA torre, a peça é dela; no pavimento COMPARTILHADO — torres coladas desenhadas juntas, caso real
 * Garden com 0 m entre as torres — a torre sai da unidade e, para área comum e parede, dos ambientes
 * (`utils/blueprintTorresDosAmbientes.ts`: a escolha do usuário na tela de Ambientes; sem ela, sem torre).
 *
 * Revisão de 14/12 (pedido do usuário: *"Outra maneira de também criar as torres é na tela de ambientes"*): saiu o
 * CONTORNO da torre (`contorno_na_planta`). No Garden ele veio de uma massa antiga e não bate com o desenho — jogaria
 * peças na torre errada; segue servindo só ao Espelho 3D.
 *
 * Ordem — a primeira que responde vale:
 *   1. UNIDADE    a peça está numa unidade ligada ao Empreendimento (`blueprint_unidade_chave` → torre) — antes do
 *                 pavimento desde 16/12/2026 (Garden: pavimento ligado só à Torre B com a 101–104 da Torre A;
 *                 pedido: "A fonte deve ser empreendimento");
 *   2. AMBIENTE   a peça está num ambiente: a torre dele (da unidade, escolhida ou — no pavimento de UMA torre — a do
 *                 pavimento; nada de palpite, 17/12/2026);
 *   3. ABERTURA   a porta/janela: a torre dos ambientes dos LADOS dela (17/12/2026), e não a da parede inteira;
 *   3. PAREDE     a peça é (ou está numa) parede: a torre dos ambientes dos dois lados — entre torres, a DIVISA;
 *   4. PAVIMENTO  o pavimento é de uma torre só (`andares_na_planta`) e a peça não está em ambiente nem em parede;
 *   5. SEM_TORRE  nada disso: o levantamento a mostra como "Sem torre".
 *
 * 17/12/2026: no pavimento de UMA torre, a peça de OUTRA torre (desenhada junto — torres coladas) é dela, não do
 * pavimento: `fracaoDoPavimento` diz quanto fica nele (o levantamento deixa de fora o resto).
 *
 * Puro. O contexto sai de `contextoDasTorres` — o mesmo para o levantamento e para Vista › Colorir ambientes por › Torre
 * (`torreDeCadaAmbiente`, 17/12/2026).
 */
import type { BlueprintModel, ObjectId } from './blueprintKernel';
import { ambienteDoPontoNoPavimento, indiceDasPecas } from './blueprintOndeEstaAPeca';
import { situacaoDoPavimento, situacoesDosPavimentos, type SituacaoDoPavimento, type TorreDosVinculos } from './blueprintAndaresNaPlanta';
import {
  torresDoPavimentoDoModelo,
  unidadesDasEtiquetas,
  type MotivoDaParede,
  type MotivoDoAmbiente,
  type ParteDaTorre,
  type TorresDoPavimento,
} from './blueprintTorresDosAmbientes';

export interface ContextoDasTorres {
  /** De qual torre é o pavimento (uid). */
  situacaoDoPavimento: (levelUid: string) => SituacaoDoPavimento;
  /** A torre da unidade do prédio (chave de `unidadesDoPredio`), pela ligação com o Empreendimento; null = não ligada. */
  torreDaUnidade: (chaveDaUnidade: string) => string | null;
  /** As torres dos ambientes e paredes do pavimento (uid); null = pavimento sem ambientes. */
  torresDoPavimento: (levelUid: string) => TorresDoPavimento | null;
}

export interface PecaParaTorre {
  levelUid: string;
  /** A unidade do prédio em que a peça está; null/ausente = nenhuma. */
  unidade?: string | null;
  /** O ambiente em que a peça está (o próprio, o do ponto, o do piso). */
  spaceId?: string | null;
  /** A parede da peça (a própria, ou a da abertura). Vale quando não há ambiente. */
  wallId?: string | null;
  /** A abertura (porta/janela): a torre sai dos ambientes dos lados dela, antes da parede. */
  openingId?: string | null;
}

export type MotivoDaTorre = 'PAVIMENTO' | 'UNIDADE' | Exclude<MotivoDoAmbiente, 'UNIDADE' | 'SEM_TORRE'> | Exclude<MotivoDaParede, 'SEM_TORRE'> | 'SEM_TORRE';

export interface TorreDaPeca {
  /** As torres e a fração de cada uma (soma 1). Vazio = sem torre. */
  partes: ParteDaTorre[];
  motivo: MotivoDaTorre;
}

const SEM: TorreDaPeca = { partes: [], motivo: 'SEM_TORRE' };

export function torreDaPeca(peca: PecaParaTorre, ctx: ContextoDasTorres): TorreDaPeca {
  // 1. A unidade ligada ao Empreendimento.
  const daUnidade = peca.unidade ? ctx.torreDaUnidade(peca.unidade) : null;
  if (daUnidade) return { partes: [{ torreId: daUnidade, fracao: 1 }], motivo: 'UNIDADE' };

  const sit = ctx.situacaoDoPavimento(peca.levelUid);
  const doPavimento = ctx.torresDoPavimento(peca.levelUid);
  // 2. O ambiente (no pavimento de uma torre só, o sem unidade nem escolha já vem com a torre dele).
  const amb = peca.spaceId ? doPavimento?.ambientes.get(peca.spaceId) : undefined;
  if (amb && amb.motivo !== 'SEM_TORRE') return { partes: amb.partes, motivo: amb.motivo };

  // 3. A abertura, pelos ambientes dos lados dela.
  const ab = peca.openingId ? doPavimento?.aberturas?.get(peca.openingId) : undefined;
  if (ab && ab.motivo !== 'SEM_TORRE') return { partes: ab.partes, motivo: ab.motivo };

  // 3. A parede.
  const par = peca.wallId ? doPavimento?.paredes.get(peca.wallId) : undefined;
  if (par && par.motivo !== 'SEM_TORRE') return { partes: par.partes, motivo: par.motivo };

  // 4. Pavimento de uma torre só (a peça fora de ambiente e de parede).
  if (sit.tipo === 'TORRE') return { partes: [{ torreId: sit.torreId, fracao: 1 }], motivo: 'PAVIMENTO' };

  // 5.
  return SEM;
}

/**
 * Quanto da peça é do pavimento (17/12/2026): no pavimento ligado a UMA torre, a fração dessa torre — 0 = a peça é da
 * OUTRA torre (desenhada junto, "bloqueada": fora do levantamento dele); ½ = a parede da divisa. Nos outros, 1.
 */
export function fracaoDoPavimento(t: TorreDaPeca, sit: SituacaoDoPavimento): number {
  if (sit.tipo !== 'TORRE') return 1;
  return t.partes.filter((p) => p.torreId === sit.torreId).reduce((s, p) => s + p.fracao, 0);
}

/**
 * O contexto das torres de um modelo: os vínculos de andar (`andares_na_planta`) com a escolha de cada torre e a torre
 * de cada unidade ligada ao Empreendimento (chave → torre). As torres de cada pavimento são lidas uma vez, na 1ª vez.
 */
export function contextoDasTorres(
  model: BlueprintModel,
  torres: readonly TorreDosVinculos[],
  torreDaUnidade: ReadonlyMap<string, string>,
): ContextoDasTorres {
  const situacoes = situacoesDosPavimentos([...torres]);
  const escolhida = new Map<string, string>();
  for (const t of torres) for (const uid of t.ambientes) escolhida.set(uid, t.torreId);
  const nivelPorUid = new Map(model.levels.map((l) => [l.uid, l]));
  const porPavimento = new Map<string, TorresDoPavimento | null>();
  const daUnidade = (chave: string) => torreDaUnidade.get(chave) ?? null;
  return {
    situacaoDoPavimento: (uid) => situacaoDoPavimento(situacoes, uid),
    torreDaUnidade: daUnidade,
    torresDoPavimento: (uid) => {
      if (torres.length === 0) return null;
      if (!porPavimento.has(uid)) {
        const l = nivelPorUid.get(uid);
        const sit = situacaoDoPavimento(situacoes, uid);
        const doPavimento = sit.tipo === 'TORRE' ? sit.torreId : null;
        porPavimento.set(uid, l ? torresDoPavimentoDoModelo(model, l.id, daUnidade, (e) => escolhida.get(e) ?? null, doPavimento) : null);
      }
      return porPavimento.get(uid) ?? null;
    },
  };
}

/** A torre de cada ambiente do modelo, em todos os pavimentos (Vista › Colorir ambientes por › Torre). */
export function torreDeCadaAmbiente(model: BlueprintModel, ctx: ContextoDasTorres): Map<ObjectId, TorreDaPeca> {
  const out = new Map<ObjectId, TorreDaPeca>();
  for (const l of model.levels) {
    const unidades = unidadesDasEtiquetas(model, l.id);
    for (const s of model.spaces) {
      if (s.levelId !== l.id) continue;
      const unidade = s.labelUid ? (unidades.get(s.labelUid) ?? null) : null;
      out.set(s.id, torreDaPeca({ levelUid: l.uid, unidade, spaceId: s.id }, ctx));
    }
  }
  return out;
}

/**
 * As peças da OUTRA torre no pavimento ligado a UMA torre (17/12/2026, pedido: *"ao selecionar Torre A - Pavimento 1
 * … a torre B pavimento 1 ficaria de uma cor diferente … cinza claro … como se fosse bloqueado"*): as que não têm nada
 * deste pavimento (`fracaoDoPavimento` 0). A planta as mostra em meio-tom e não as deixa selecionar — para editar, abre-se
 * o pavimento da torre delas. A parede da divisa (metade de cada) fica normal. Pavimento sem torre ou de duas: nada.
 */
export function idsDaOutraTorre(model: BlueprintModel, levelId: string, ctx: ContextoDasTorres): Set<string> {
  const out = new Set<string>();
  const nivel = model.levels.find((l) => l.id === levelId);
  if (!nivel) return out;
  const sit = ctx.situacaoDoPavimento(nivel.uid);
  if (sit.tipo !== 'TORRE') return out;
  const unidades = unidadesDasEtiquetas(model, levelId);
  const vistas = new Set<string>();
  for (const peca of indiceDasPecas(model).values()) {
    if (peca.levelId !== levelId || vistas.has(peca.id)) continue;
    vistas.add(peca.id);
    const spaceId = peca.spaceId ?? (peca.ponto && !peca.wallId ? ambienteDoPontoNoPavimento(model, levelId, peca.ponto) : undefined);
    const etiqueta = peca.ehAmbiente ? model.spaces.find((s) => s.id === peca.spaceId)?.labelUid : undefined;
    const unidade = etiqueta ? (unidades.get(etiqueta) ?? null) : null;
    const t = torreDaPeca({ levelUid: nivel.uid, unidade, spaceId: spaceId ?? null, wallId: peca.wallId ?? null, openingId: peca.openingId ?? null }, ctx);
    if (fracaoDoPavimento(t, sit) <= 0) out.add(peca.id);
  }
  return out;
}
