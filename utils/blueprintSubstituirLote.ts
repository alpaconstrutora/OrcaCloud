/**
 * UM LOTE POR ESTUDO — a pergunta "Substituir o lote atual?" de TODO caminho que cria lote (L1, 14/12/2026).
 *
 * Pedido do usuário: *"Quando ja existir um lote criado e o usuário importe ou crie outro de alguma [maneira] o app deve
 * perguntar se ele quer substituir o lote existente."* E, na resposta à pergunta do plano, os muros do lote antigo saem
 * só se ele marcar ("Pergunta junto").
 *
 * Antes daqui havia três critérios para "já existe lote" (o estudo inteiro, só o pavimento ativo, nenhum) e três textos
 * de pergunta. Agora: o lote é do ESTUDO (`loteDoEstudo`), apagar é um bloco só (`comandosParaApagarLote`) e a pergunta
 * é uma só (`perguntaDeSubstituirLote`). Os construtores de cada caminho (`comandosDoLote`, `comandosDoTerreno`,
 * `comandosDaLinhaParaTerreno`) usam o bloco daqui quando recebem `substituir`.
 *
 * Puro: devolve comandos e o texto da pergunta; quem chama pergunta (`useEscolha`) e aplica num lote só (um Ctrl+Z).
 * Plano: `docs/planos/2026-12-14-lote-topografia-e-origem.md`.
 */
import type { BlueprintModel, Command, ObjectId } from './blueprintKernel';
import type { EscolhaOptions, OpcaoDaEscolha } from '../components/ui/confirm';

export interface LoteDoEstudo {
  /** O pavimento onde está a maior parte das divisas do lote (o lote entra num pavimento só). */
  levelId: ObjectId;
  nomeDoPavimento: string;
  divisas: number;
  /** Os muros do pavimento do lote — os que podem sair junto, se o usuário escolher. */
  muroIds: ObjectId[];
  /** Vértices nomeados (M1, P2…) — saem com o lote. */
  verticesNomeados: number;
}

/** O lote do estudo — qualquer pavimento. `null` = o estudo não tem lote. */
export function loteDoEstudo(model: BlueprintModel): LoteDoEstudo | null {
  const divisas = (model.boundaries ?? []).filter((b) => b.kind === 'TERRENO');
  if (divisas.length === 0) return null;
  const porPavimento = new Map<ObjectId, number>();
  for (const d of divisas) porPavimento.set(d.levelId, (porPavimento.get(d.levelId) ?? 0) + 1);
  const levelId = [...porPavimento.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const nivel = model.levels.find((l) => l.id === levelId);
  return {
    levelId,
    nomeDoPavimento: nivel?.name ?? 'outro pavimento',
    divisas: divisas.length,
    muroIds: (model.muros ?? []).filter((m) => m.levelId === levelId).map((m) => m.id),
    verticesNomeados: (model.verticesDoTerreno ?? []).length,
  };
}

/**
 * Os comandos que apagam o lote do ESTUDO: todas as divisas TERRENO (de qualquer pavimento), todos os vértices
 * nomeados e — com `muros` — os muros do pavimento do lote. A escritura, o confrontante, o SIGEF e o papel (frente…)
 * moram na própria divisa e saem com ela.
 */
export function comandosParaApagarLote(model: BlueprintModel, opcoes: { muros?: boolean } = {}): Command[] {
  const lote = loteDoEstudo(model);
  const cmds: Command[] = (model.boundaries ?? [])
    .filter((b) => b.kind === 'TERRENO')
    .map((b) => ({ type: 'DeleteBoundary' as const, boundaryId: b.id }));
  for (const v of model.verticesDoTerreno ?? []) cmds.push({ type: 'RemoverVerticeDoTerreno', ponto: v.ponto });
  if (opcoes.muros && lote) for (const muroId of lote.muroIds) cmds.push({ type: 'DeleteMuro', muroId });
  return cmds;
}

/** O que o usuário escolheu na pergunta. `null` (cancelar) = não faz nada. */
export type EscolhaDoLote = 'SUBSTITUIR' | 'SUBSTITUIR_E_MUROS' | 'JUNTAR';

/**
 * A pergunta única (§14 do guia: nunca o `confirm` nativo). `juntar` só na Linha → Terreno, onde somar lados ao lote
 * atual é um gesto legítimo. A opção dos muros só aparece quando o pavimento do lote tem muro.
 */
export function perguntaDeSubstituirLote(
  lote: LoteDoEstudo,
  opcoes: { juntar?: boolean; levelIdNovo?: ObjectId | null; nomeDoPavimentoNovo?: string | null } = {},
): EscolhaOptions<EscolhaDoLote> {
  const vertices = lote.verticesNomeados > 0 ? `, os nomes e as cotas dos ${lote.verticesNomeados} vértices` : '';
  const outroPavimento =
    opcoes.levelIdNovo && opcoes.levelIdNovo !== lote.levelId && opcoes.nomeDoPavimentoNovo
      ? ` O lote novo entra em ${opcoes.nomeDoPavimentoNovo}, na elevação dele.`
      : '';
  const n = lote.muroIds.length;
  const lista: OpcaoDaEscolha<EscolhaDoLote>[] = [
    { valor: 'SUBSTITUIR', rotulo: 'Substituir o lote', descricao: n > 0 ? `Os ${n === 1 ? 'muro fica' : `${n} muros ficam`} onde ${n === 1 ? 'está' : 'estão'}.` : undefined },
  ];
  if (n > 0) {
    lista.push({
      valor: 'SUBSTITUIR_E_MUROS',
      rotulo: `Substituir e apagar também ${n === 1 ? 'o muro' : `os ${n} muros`}`,
      descricao: `Os muros de ${lote.nomeDoPavimento} saem junto com o lote antigo.`,
    });
  }
  if (opcoes.juntar) {
    lista.push({ valor: 'JUNTAR', rotulo: 'Juntar ao lote atual', descricao: 'As divisas que já existem ficam; a linha entra como mais lados do lote.' });
  }
  return {
    title: 'Substituir o lote atual?',
    message: `O estudo já tem um lote, em ${lote.nomeDoPavimento} (${lote.divisas} ${lote.divisas === 1 ? 'divisa' : 'divisas'}). Substituir tira as divisas, as medidas de escritura${vertices}.${outroPavimento} Ctrl+Z desfaz.`,
    opcoes: lista,
  };
}

/** O que o caminho que cria o lote faz com o lote atual: tirá-lo (e os muros, se escolhido) ou juntar-se a ele. */
export interface DecisaoDoLote {
  substituir: boolean;
  apagarMuros: boolean;
}

/**
 * Pergunta (só quando o estudo já tem lote) e traduz a resposta. `null` = cancelou: quem chama não faz nada.
 * `'MANTER'` = há lote e ninguém para perguntar (`escolher` nulo: painel montado sozinho, em teste) — o lote atual fica
 * e o novo não entra; nunca substituir calado (até 14/12/2026 o DXF e o Collada substituíam sem provedor).
 */
export async function decidirSobreOLote(
  model: BlueprintModel,
  escolher: ((o: EscolhaOptions<EscolhaDoLote>) => Promise<EscolhaDoLote | null>) | null,
  opcoes: { juntar?: boolean; levelIdNovo?: ObjectId | null; nomeDoPavimentoNovo?: string | null } = {},
): Promise<DecisaoDoLote | 'MANTER' | null> {
  const lote = loteDoEstudo(model);
  if (!lote) return { substituir: false, apagarMuros: false };
  if (!escolher) return 'MANTER';
  const r = await escolher(perguntaDeSubstituirLote(lote, { ...opcoes, juntar: !!opcoes.juntar && lote.levelId === opcoes.levelIdNovo }));
  if (r == null) return null;
  return { substituir: r !== 'JUNTAR', apagarMuros: r === 'SUBSTITUIR_E_MUROS' };
}
