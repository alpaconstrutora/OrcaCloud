/**
 * DIVISÃO DAS UNIDADES PELAS PORTAS (07/12/2026): *"Divisão automática das unidades pelas portas"*.
 *
 * Decisões do usuário:
 * - a ÁREA COMUM (corredor, escada, elevador) ele marca na planta, com o app sugerindo — sem ela, as portas de entrada
 *   ligam todos os apartamentos ao corredor e o pavimento inteiro vira um grupo só;
 * - o resto se agrupa pelas PORTAS e PASSAGENS (as arestas do grafo espacial, `blueprintGrafoEspacial`), e ele escolhe
 *   a unidade de cada grupo num resumo antes de aplicar.
 *
 * Puro: quem cria as unidades novas (`AddUnidade`) e roda o lote é a tela.
 */
import type { BlueprintModel, Command, ObjectId } from './blueprintKernel';
import { construirGrafoEspacial } from './blueprintGrafoEspacial';
import { etiquetaDoAmbiente } from './blueprintDistribuicao';
import { unidadePorEtiqueta } from './blueprintUnidades';
import { opcaoDoUsoDoAmbiente, type CatalogoDeUsos } from './blueprintUsosDaOrganizacao';

const normalizar = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();

/** Nome ou rótulo do uso que é área comum sempre (o da organização incluído — "Elevador" criado sobre a base Outro). */
const AREA_COMUM_FORTE = /\b(escadas?|elevador(es)?|lobby|antecamara|area comum)\b/;
/** Nome que PODE ser área comum — ou circulação de dentro do apartamento. Decide a ligação (ver abaixo). */
const AREA_COMUM_FRACA = /\b(corredor|circulacao|hall|patamar)\b/;
/** Halls do apartamento: nunca sugeridos. */
const HALL_DO_APARTAMENTO = /\bhall (de entrada|intimo)\b/;

/**
 * O que o app marca como área comum ao abrir a divisão — o usuário confere e corrige na planta. Do pavimento `levelId`:
 * - escada, elevador, lobby, antecâmara, "área comum" (nome ou rótulo do uso): sempre;
 * - corredor, circulação, hall, patamar (nome, rótulo ou uso Circulação) e o que tem FORMA de corredor (só sem uso —
 *   uma área de serviço comprida não é corredor): só quando ligado por porta ou passagem à rua ou a uma área comum
 *   forte, direto ou por outros desses. A circulação de dentro do apartamento só dá para cômodos dele, e fica de fora;
 * - cômodo que já é de uma unidade não entra: Aplicar tiraria a unidade dele.
 */
export function sugestaoDeAreaComum(model: BlueprintModel, levelId: ObjectId, catalogo: CatalogoDeUsos): Set<ObjectId> {
  const grafo = construirGrafoEspacial(model, levelId);
  const unidadeDe = unidadePorEtiqueta(model);
  const fortes = new Set<ObjectId>();
  const fracos = new Set<ObjectId>();
  for (const n of grafo.nos) {
    const s = model.spaces.find((x) => x.id === n.spaceId);
    const etiqueta = s ? etiquetaDoAmbiente(s, model.labels ?? []) : null;
    if (etiqueta && unidadeDe.get(etiqueta.uid)) continue;
    const rotuloDoUso = etiqueta?.uso ? (opcaoDoUsoDoAmbiente(catalogo, etiqueta.uso, etiqueta)?.rotulo ?? '') : '';
    const texto = normalizar(`${n.nome} ${rotuloDoUso}`);
    if (HALL_DO_APARTAMENTO.test(texto)) continue;
    const pelaForma = n.circulacao && n.uso === null && !etiqueta?.uso;
    if (AREA_COMUM_FORTE.test(texto)) fortes.add(n.spaceId);
    else if (pelaForma || n.uso === 'CIRCULACAO' || etiqueta?.uso === 'CIRCULACAO' || AREA_COMUM_FRACA.test(texto)) fracos.add(n.spaceId);
  }
  // A partir da rua e das fortes, pelas portas e passagens, atravessando só os fracos.
  const comuns = new Set(fortes);
  const fila: (ObjectId | null)[] = [null, ...fortes];
  const vizinhos = (de: ObjectId | null) =>
    grafo.arestas.flatMap((a) => (a.tipo === 'PAREDE' ? [] : a.de === de ? [a.para] : a.para === de ? [a.de] : []));
  while (fila.length) {
    for (const v of vizinhos(fila.shift()!)) {
      if (v === null || comuns.has(v) || !fracos.has(v)) continue;
      comuns.add(v);
      fila.push(v);
    }
  }
  return comuns;
}

export interface GrupoPelasPortas {
  /** Na ordem do desenho. */
  spaceIds: ObjectId[];
  rotulos: string[];
  areaMm2: number;
  /** A unidade que os cômodos do grupo já têm, quando todos os que têm unidade concordam; `null` = nenhuma ou mistura. */
  unidadeSugerida: ObjectId | null;
}

/** Os grupos de cômodos ligados por porta ou passagem, sem passar pela área comum. De baixo para cima, da esquerda à direita. */
export function gruposPelasPortas(model: BlueprintModel, levelId: ObjectId, comuns: ReadonlySet<ObjectId>): GrupoPelasPortas[] {
  const grafo = construirGrafoEspacial(model, levelId);
  const nos = grafo.nos.filter((n) => !comuns.has(n.spaceId));
  const pai = new Map(nos.map((n) => [n.spaceId, n.spaceId]));
  const raiz = (id: ObjectId): ObjectId => {
    let r = id;
    while (pai.get(r) !== r) r = pai.get(r)!;
    pai.set(id, r);
    return r;
  };
  for (const a of grafo.arestas) {
    if (a.tipo === 'PAREDE' || a.para === null || !pai.has(a.de) || !pai.has(a.para)) continue;
    pai.set(raiz(a.de), raiz(a.para));
  }
  const unidadeDe = unidadePorEtiqueta(model);
  const porRaiz = new Map<ObjectId, typeof nos>();
  for (const n of nos) porRaiz.set(raiz(n.spaceId), [...(porRaiz.get(raiz(n.spaceId)) ?? []), n]);
  const grupos = [...porRaiz.values()].map((membros) => {
    const unidades = new Set<ObjectId>();
    for (const n of membros) {
      const s = model.spaces.find((x) => x.id === n.spaceId);
      const etiqueta = s ? etiquetaDoAmbiente(s, model.labels ?? []) : null;
      const u = etiqueta ? unidadeDe.get(etiqueta.uid) : undefined;
      if (u) unidades.add(u.id);
    }
    const cx = membros.reduce((t, n) => t + n.centro.x, 0) / membros.length;
    const cy = membros.reduce((t, n) => t + n.centro.y, 0) / membros.length;
    return {
      grupo: {
        spaceIds: membros.map((n) => n.spaceId),
        rotulos: membros.map((n) => n.rotulo),
        areaMm2: membros.reduce((t, n) => t + n.areaMm2, 0),
        unidadeSugerida: unidades.size === 1 ? [...unidades][0] : null,
      },
      cx,
      cy,
    };
  });
  return grupos.sort((a, b) => a.cy - b.cy || a.cx - b.cx).map((g) => g.grupo);
}

/** O que fazer com um grupo: uma unidade que já existe (ou a recém-criada pela tela) ou a área comum. */
export type DestinoDoGrupo = { tipo: 'UNIDADE' | 'NOVA'; unidadeId: ObjectId } | { tipo: 'COMUM' };

/**
 * Os `SetUnidadeDoAmbiente` da divisão: cada grupo para o seu destino, e os marcados como área comum para fora de
 * unidade. Só o que muda — aplicar de novo não gera nada. Cômodo sem nome ganha a etiqueta com `rotuloDe(spaceId)` —
 * o rótulo que a lista mostra; sem ele, a posição no pavimento.
 */
export function comandosDaDivisao(
  model: BlueprintModel,
  grupos: readonly GrupoPelasPortas[],
  destinos: readonly DestinoDoGrupo[],
  comuns: ReadonlySet<ObjectId>,
  rotuloDe?: (spaceId: ObjectId) => string,
): Command[] {
  const unidadeDe = unidadePorEtiqueta(model);
  const alvo = new Map<ObjectId, ObjectId | null>();
  for (const id of comuns) alvo.set(id, null);
  grupos.forEach((g, i) => {
    const d = destinos[i];
    if (!d) return;
    for (const id of g.spaceIds) alvo.set(id, d.tipo === 'COMUM' ? null : d.unidadeId);
  });
  const cmds: Command[] = [];
  const posicaoNoPavimento = new Map<ObjectId, number>();
  const contados = new Map<ObjectId, number>();
  for (const s of model.spaces) {
    const n = contados.get(s.levelId) ?? 0;
    posicaoNoPavimento.set(s.id, n);
    contados.set(s.levelId, n + 1);
  }
  model.spaces.forEach((s) => {
    if (!alvo.has(s.id)) return;
    const unidadeId = alvo.get(s.id)!;
    const etiqueta = etiquetaDoAmbiente(s, model.labels ?? []);
    const atual = etiqueta ? (unidadeDe.get(etiqueta.uid)?.id ?? null) : null;
    if (atual === unidadeId) return;
    cmds.push({ type: 'SetUnidadeDoAmbiente', spaceId: s.id, unidadeId, nome: s.name || rotuloDe?.(s.id) || `Ambiente ${posicaoNoPavimento.get(s.id)! + 1}` });
  });
  return cmds;
}
