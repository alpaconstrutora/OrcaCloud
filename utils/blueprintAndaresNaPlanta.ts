/**
 * QUAL PAVIMENTO DA PLANTA É QUAL ANDAR DE QUAL TORRE (14/12/2026).
 *
 * Plano: docs/planos/2026-12-14-levantamento-da-planta-5-niveis.md (F0). Pedido: levar a Planta ao orçamento por
 * Torre, Pavimento, Unidade e Ambiente — e a Planta não sabia a torre de nada. O "Importar do Empreendimento"
 * escrevia a torre só no NOME do pavimento ("Torre A · Pavimento 1"); renomear desfazia a ligação, e torres coladas
 * desenhadas num pavimento só (caso real Garden, 0 m entre as torres) não tinham como ser separadas.
 *
 * O vínculo mora na TORRE do Empreendimento (`empreendimento_towers.andares_na_planta`), como já moram as outras
 * ligações com a Planta (`blueprint_unidade_chave`, `blueprint_bloco_uid`, `contorno_na_planta`): o kernel não muda.
 * É um mapa andar → uid do pavimento, por torre:
 *
 *   - por ANDAR, não por linha de `empreendimento_floors`: uma linha com "repetir N vezes" vira N andares;
 *   - o uid é a identidade estável do pavimento (sobrevive a renomear e a publicar; vem de `identity.levels`);
 *   - leva o estudo: o empreendimento pode trocar de planta, e o uid de outro estudo não casa com nada.
 *
 * Um pavimento citado por andares de UMA torre é dela. Citado por andares de DUAS ou mais, é COMPARTILHADO —
 * as torres estão desenhadas juntas, e a torre de cada peça sai da unidade ou dos ambientes (F0.4/F0.5).
 *
 * F0.4 (14/12/2026): a mesma coluna guarda `ambientes` — as etiquetas (uid) dos ambientes comuns que o usuário disse
 * serem desta torre, na tela de Ambientes (o corredor que encosta nas duas). Ausente = nenhum.
 *
 * Puro: quem lê e grava é `services/andaresNaPlantaService.ts`.
 */

/** O que fica gravado na coluna. `v` versiona o formato. */
export interface AndaresNaPlantaGravado {
  v: 1;
  estudo_id: string;
  /** andar (como texto: chave de JSON) → uid do pavimento. */
  andares: Record<string, string>;
  /** uids das etiquetas dos ambientes que o usuário pôs nesta torre (F0.4). Ausente = nenhum. */
  ambientes?: string[];
}

/** Andar → uid do pavimento, de uma torre. */
export type AndaresDaTorre = ReadonlyMap<number, string>;

/** Um andar da torre como a tela o mostra: o número e o nome do cadastro ("Pavimento 1", "Térreo"). */
export interface AndarDaTorre {
  numero: number;
  nome: string;
}

export interface TorreDosVinculos {
  torreId: string;
  nome: string;
  /** Os andares da torre, na ordem do cadastro (para os nomes). */
  andaresDoCadastro: readonly AndarDaTorre[];
  /** O que está gravado. */
  vinculos: AndaresDaTorre;
  /** Etiquetas (uid) dos ambientes que o usuário pôs nesta torre. */
  ambientes: ReadonlySet<string>;
}

export interface VinculoDeAndar {
  torreId: string;
  andar: number;
  levelUid: string;
}

/**
 * O que a coluna diz, para ESTE estudo. Formato estranho ou de outro estudo = nada ligado (nunca erro: a tela segue
 * mostrando "Sem torre", e religar grava por cima).
 */
export function lerAndaresNaPlanta(bruto: unknown, estudoId: string): Map<number, string> {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return new Map();
  const g = bruto as Partial<AndaresNaPlantaGravado>;
  if (g.estudo_id !== estudoId || !g.andares || typeof g.andares !== 'object' || Array.isArray(g.andares)) return new Map();
  const pares: [number, string][] = [];
  for (const [k, uid] of Object.entries(g.andares)) {
    const n = Number(k);
    if (k.trim() !== '' && Number.isInteger(n) && typeof uid === 'string' && uid) pares.push([n, uid]);
  }
  return new Map(pares.sort((a, b) => a[0] - b[0]));
}

/** Os ambientes que o usuário pôs na torre, para ESTE estudo (mesma tolerância de `lerAndaresNaPlanta`). */
export function lerAmbientesNaPlanta(bruto: unknown, estudoId: string): Set<string> {
  if (!bruto || typeof bruto !== 'object' || Array.isArray(bruto)) return new Set();
  const g = bruto as Partial<AndaresNaPlantaGravado>;
  if (g.estudo_id !== estudoId || !Array.isArray(g.ambientes)) return new Set();
  return new Set(g.ambientes.filter((x): x is string => typeof x === 'string' && x !== ''));
}

/** O valor a gravar. (A ordem das chaves no JSON não é garantida — "-1" não é índice; quem lê ordena.) */
export function montarAndaresNaPlanta(estudoId: string, andares: AndaresDaTorre, ambientes: Iterable<string> = []): AndaresNaPlantaGravado {
  const lista = [...new Set(ambientes)].sort();
  return {
    v: 1,
    estudo_id: estudoId,
    andares: Object.fromEntries([...andares].map(([n, uid]) => [String(n), uid])),
    ...(lista.length ? { ambientes: lista } : {}),
  };
}

/**
 * Os ambientes (etiquetas) passam a ser da torre dada — ou de nenhuma (`null` = volta a ser automática, pelas
 * vizinhas). Uma etiqueta é de UMA torre só: pôr na B tira da A. Devolve só as torres que mudaram.
 */
export function escolherTorreDosAmbientes(torres: readonly TorreDosVinculos[], etiquetaUids: readonly string[], torreId: string | null): Map<string, Set<string>> {
  const mudou = new Map<string, Set<string>>();
  for (const t of torres) {
    const novo = new Set(t.ambientes);
    for (const uid of etiquetaUids) {
      if (t.torreId === torreId) novo.add(uid);
      else novo.delete(uid);
    }
    const igual = novo.size === t.ambientes.size && [...novo].every((uid) => t.ambientes.has(uid));
    if (!igual) mudou.set(t.torreId, novo);
  }
  return mudou;
}

/**
 * As torres com os vínculos gravados, para ESTE estudo: a estrutura de cada torre (os andares do cadastro, com os
 * nomes) mais o que a coluna `andares_na_planta` diz. Um lugar só para o editor (`useAndaresNaPlanta`) e para o
 * levantamento da versão (`blueprintSnapshotLevantamentoService`).
 */
export function torresDosVinculos(
  estruturas: readonly { torreId: string; nome: string; garagens: readonly AndarDaTorre[]; acima: readonly AndarDaTorre[] }[],
  gravadoPorTorre: ReadonlyMap<string, unknown>,
  estudoId: string,
): TorreDosVinculos[] {
  return estruturas.map((t) => ({
    torreId: t.torreId,
    nome: t.nome,
    andaresDoCadastro: [...t.garagens, ...t.acima].sort((a, b) => a.numero - b.numero).map((p) => ({ numero: p.numero, nome: p.nome })),
    vinculos: lerAndaresNaPlanta(gravadoPorTorre.get(t.torreId), estudoId),
    ambientes: lerAmbientesNaPlanta(gravadoPorTorre.get(t.torreId), estudoId),
  }));
}

export type SituacaoDoPavimento =
  | { tipo: 'SEM_TORRE' }
  | { tipo: 'TORRE'; torreId: string; torre: string; andares: AndarDaTorre[] }
  | { tipo: 'COMPARTILHADO'; torres: { torreId: string; torre: string; andares: AndarDaTorre[] }[] };

const SEM_TORRE: SituacaoDoPavimento = { tipo: 'SEM_TORRE' };

function nomeDoAndar(t: TorreDosVinculos, numero: number): AndarDaTorre {
  return t.andaresDoCadastro.find((a) => a.numero === numero) ?? { numero, nome: `Andar ${numero}` };
}

/** Pavimento (uid) → de qual torre e andar ele é. Pavimento fora do mapa = "Sem torre". */
export function situacoesDosPavimentos(torres: readonly TorreDosVinculos[]): Map<string, SituacaoDoPavimento> {
  const porPavimento = new Map<string, { torreId: string; torre: string; andares: AndarDaTorre[] }[]>();
  for (const t of torres) {
    for (const [numero, uid] of [...t.vinculos.entries()].sort((a, b) => a[0] - b[0])) {
      const lista = porPavimento.get(uid) ?? [];
      let daTorre = lista.find((x) => x.torreId === t.torreId);
      if (!daTorre) {
        daTorre = { torreId: t.torreId, torre: t.nome, andares: [] };
        lista.push(daTorre);
      }
      daTorre.andares.push(nomeDoAndar(t, numero));
      porPavimento.set(uid, lista);
    }
  }
  const out = new Map<string, SituacaoDoPavimento>();
  for (const [uid, lista] of porPavimento) {
    out.set(uid, lista.length === 1 ? { tipo: 'TORRE', ...lista[0] } : { tipo: 'COMPARTILHADO', torres: lista });
  }
  return out;
}

export function situacaoDoPavimento(situacoes: ReadonlyMap<string, SituacaoDoPavimento>, levelUid: string): SituacaoDoPavimento {
  return situacoes.get(levelUid) ?? SEM_TORRE;
}

/**
 * "Torre A · Pavimento 1" · "Compartilhado: Torre A e Torre B" · "Não ligado aos andares". (Revisão de 14/12: era "Sem
 * torre" — falso no Térreo do Garden, que tem unidades das duas torres; a torre das peças vem dos ambientes.)
 */
export function textoDaSituacao(s: SituacaoDoPavimento): string {
  if (s.tipo === 'SEM_TORRE') return 'Não ligado aos andares';
  if (s.tipo === 'TORRE') return `${s.torre} · ${s.andares.map((a) => a.nome).join(', ')}`;
  const nomes = s.torres.map((t) => t.torre);
  return `Compartilhado: ${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`;
}

/** As torres de um pavimento (vazio = sem torre). Base do aviso "o tipo é de outra torre". */
export function torresDaSituacao(s: SituacaoDoPavimento): string[] {
  if (s.tipo === 'SEM_TORRE') return [];
  if (s.tipo === 'TORRE') return [s.torreId];
  return s.torres.map((t) => t.torreId);
}

/**
 * Os vínculos novos sobre os gravados: cada andar citado passa a apontar para o pavimento dado (o andar é de UM
 * pavimento só; religar troca). Devolve só as torres que mudaram — gravar nada é o caso comum de reimportar.
 */
export function aplicarVinculos(torres: readonly TorreDosVinculos[], vinculos: readonly VinculoDeAndar[]): Map<string, Map<number, string>> {
  const mudou = new Map<string, Map<number, string>>();
  for (const v of vinculos) {
    const t = torres.find((x) => x.torreId === v.torreId);
    if (!t) continue;
    const atual = mudou.get(t.torreId) ?? new Map(t.vinculos);
    if (atual.get(v.andar) === v.levelUid) continue;
    atual.set(v.andar, v.levelUid);
    mudou.set(t.torreId, atual);
  }
  return mudou;
}

/**
 * O pavimento passa a ser exatamente os andares marcados (o "Ligar aos andares" do painel): marcado → aponta para
 * ele; desmarcado e que apontava para ele → solto. Devolve só as torres que mudaram.
 */
export function religarPavimento(torres: readonly TorreDosVinculos[], levelUid: string, marcados: readonly { torreId: string; andar: number }[]): Map<string, Map<number, string>> {
  const mudou = new Map<string, Map<number, string>>();
  for (const t of torres) {
    const novo = new Map(t.vinculos);
    for (const [n, uid] of t.vinculos) if (uid === levelUid) novo.delete(n);
    for (const m of marcados) if (m.torreId === t.torreId) novo.set(m.andar, levelUid);
    const igual = novo.size === t.vinculos.size && [...novo].every(([n, uid]) => t.vinculos.get(n) === uid);
    if (!igual) mudou.set(t.torreId, novo);
  }
  return mudou;
}

/** Um andar que a cópia pode receber, no "Repetir como pavimento tipo" do painel. */
export interface AndarParaCopia {
  torreId: string;
  andar: number;
  /** "Torre B · Pavimento 3". */
  rotulo: string;
  /** O uid do pavimento ligado a ele hoje (ligar a cópia o tira de lá); null = livre. */
  hoje: string | null;
}

/**
 * Repetir o pavimento tipo e já ligar cada cópia a um andar do Empreendimento (16/12/2026). Pedido: "dê ao usuário a
 * opção de ligar a cópia ao pavimento que ele quiser" — no Garden, as cópias de "Torre B · Pavimento 1" nasciam sem
 * andar e caíam em "Não ligados aos andares".
 *
 * `doTipo`: o andar (o mais alto) do tipo, se ele é de UMA torre só. `sugeridos`: um por cópia — os próximos andares
 * livres da torre do tipo, acima dele; faltando andar (ou tipo sem torre/compartilhado), null = a cópia nasce sem
 * andar. `opcoes`: todos os andares de todas as torres, para o usuário escolher outro.
 */
export function andaresParaCopias(
  torres: readonly TorreDosVinculos[],
  tipoUid: string,
  quantas: number,
): { doTipo: { torreId: string; andar: number } | null; sugeridos: ({ torreId: string; andar: number } | null)[]; opcoes: AndarParaCopia[] } {
  const opcoes = torres.flatMap((t) => t.andaresDoCadastro.map((a) => ({ torreId: t.torreId, andar: a.numero, rotulo: `${t.nome} · ${a.nome}`, hoje: t.vinculos.get(a.numero) ?? null })));
  const doTipoPorTorre = torres.flatMap((t) => {
    const andares = [...t.vinculos].filter(([, uid]) => uid === tipoUid).map(([n]) => n);
    return andares.length > 0 ? [{ torre: t, andar: Math.max(...andares) }] : [];
  });
  const vazio = Array.from({ length: Math.max(0, quantas) }, () => null);
  if (doTipoPorTorre.length !== 1) return { doTipo: null, sugeridos: vazio, opcoes };
  const { torre, andar } = doTipoPorTorre[0];
  const livres = torre.andaresDoCadastro
    .map((a) => a.numero)
    .filter((n) => n > andar && !torre.vinculos.has(n))
    .sort((a, b) => a - b);
  return { doTipo: { torreId: torre.torreId, andar }, sugeridos: vazio.map((_, i) => (i < livres.length ? { torreId: torre.torreId, andar: livres[i] } : null)), opcoes };
}
