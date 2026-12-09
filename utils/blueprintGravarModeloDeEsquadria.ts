/**
 * GRAVAR O MODELO DE ESQUADRIA E PERGUNTAR PELAS PEÇAS DO DESENHO — editor de modelos, frente 3b (09/12/2026).
 *
 * O editor (`EditorDeModeloDeEsquadria`) monta a gravação do modelo inteiro (as variações). Aqui, a ordem de gravar e a
 * pergunta da decisão do usuário (caminho A): "N peças deste desenho usam a P1 — atualizar?".
 *   - Grava primeiro as exclusões (libera o nome de uma variação removida), depois as existentes pelo id (renomear
 *     não cria outra), por fim as novas.
 *   - Só depois de gravado pergunta; "Atualizar" aplica num lote (um Ctrl+Z) pela regra do override
 *     (`comandosParaAtualizarPecas`); a peça que ficou com a medida antiga é avisada, nunca calada.
 *   - A variação removida não mexe no desenho: as peças dela ficam como estão.
 * As dependências (serviço, desenho, pergunta) vêm de quem chama — o `BlueprintEditor`.
 */
import type { BlueprintModel, Command } from './blueprintKernel';
import { comandosParaAtualizarPecas, pecasQueUsam, type ModeloParaAtualizar } from './blueprintAtualizarPecasDoModelo';
import type { DadosDoTipoDeEsquadria, TipoDeEsquadria } from '../services/blueprintOpeningTypeService';

/** O que o editor entrega para gravar. */
export interface GravacaoDoGrupo {
  /** A organização do grupo já gravado; null = modelo novo (quem grava resolve onde). */
  organizationId: string | null;
  /** Uma linha por variação; `id` null = variação nova. */
  linhas: { id: string | null; dados: DadosDoTipoDeEsquadria }[];
  /** Variações gravadas que a pessoa removeu. */
  excluidos: string[];
  /** As variações como estavam ao abrir — para atualizar as peças do desenho (antes → depois, pelo id). */
  antes: TipoDeEsquadria[];
}

export interface DepsDaGravacao {
  excluir: (id: string) => Promise<unknown>;
  atualizar: (id: string, dados: DadosDoTipoDeEsquadria) => Promise<unknown>;
  /** Grava as variações novas (quem chama resolve a organização). */
  criar: (lista: DadosDoTipoDeEsquadria[]) => Promise<unknown>;
  /** O desenho aberto, lido depois de gravar; null = nenhum. */
  model: () => BlueprintModel | null;
  /** "N peças deste desenho usam <modelo> — atualizar?" → true = atualizar. */
  perguntar: (pecas: number, modelo: string) => Promise<boolean>;
  /** Roda os comandos num lote só; devolve o motivo quando o desenho recusa, null quando aplicou. */
  aplicar: (comandos: Command[]) => string | null;
  avisar: (texto: string) => void;
}

/** O que a peça recebe — com a mesma regra do serviço ao gravar: porta de correr embutida não tem folhas. */
function modeloGravado(d: DadosDoTipoDeEsquadria): ModeloParaAtualizar {
  const { grupo: _grupo, ...m } = d;
  return m.kind === 'sliding' && m.embutida ? { ...m, configuracao: null } : m;
}

/** Antes → depois de cada variação que já existia (as novas não têm peça; as removidas não mexem no desenho). */
export function paresDaGravacao(g: GravacaoDoGrupo): { antes: ModeloParaAtualizar; depois: ModeloParaAtualizar }[] {
  return g.linhas.flatMap((l) => {
    const antes = l.id ? g.antes.find((t) => t.id === l.id) : undefined;
    return antes ? [{ antes, depois: modeloGravado(l.dados) }] : [];
  });
}

export async function gravarGrupoDeEsquadria(g: GravacaoDoGrupo, deps: DepsDaGravacao): Promise<void> {
  for (const id of g.excluidos) await deps.excluir(id);
  for (const l of g.linhas) if (l.id) await deps.atualizar(l.id, l.dados);
  const novas = g.linhas.filter((l) => !l.id).map((l) => l.dados);
  if (novas.length > 0) await deps.criar(novas);

  const model = deps.model();
  const pares = paresDaGravacao(g);
  if (!model || pares.length === 0) return;
  const pecas = pecasQueUsam(model, pares.map((p) => p.antes));
  if (pecas === 0) return;
  const modelo = g.linhas[0]?.dados.grupo ?? g.linhas[0]?.dados.nome ?? '';
  if (!(await deps.perguntar(pecas, modelo))) return;
  // O desenho pode ter mudado enquanto a pergunta estava aberta: os comandos saem do desenho de agora.
  const agora = deps.model() ?? model;
  const r = comandosParaAtualizarPecas(agora, pares);
  const recusa = r.comandos.length > 0 ? deps.aplicar(r.comandos) : null;
  if (recusa) {
    deps.avisar(`O modelo foi gravado, mas o desenho recusou a atualização das peças (${recusa}) — elas ficaram como estavam.`);
    return;
  }
  const avisos = [
    r.comMedidaAntiga > 0 ? `${r.comMedidaAntiga} peça(s) ficaram com as medidas antigas: as novas não cabem onde elas estão.` : '',
    r.naoAtualizadas > 0 ? `${r.naoAtualizadas} peça(s) ficaram como estavam: o desenho não aceita o modelo novo nelas.` : '',
  ].filter(Boolean);
  if (avisos.length > 0) deps.avisar(avisos.join(' '));
}
