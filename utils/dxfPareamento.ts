// utils/dxfPareamento.ts
//
// O PAREADOR DE CAMADAS E BLOCOS (15/12/2026, docs/planos/2026-12-15-pareador-de-camadas.md).
//
// Na importação do DXF a pessoa diz o que cada CAMADA e cada BLOCO do arquivo vira (papel + modelo). O que ela pareou
// MANDA sobre o palpite pelo nome; o que não pareou segue o reconhecimento de hoje. Os pareamentos ficam lembrados
// por organização (a DONA DO ESTUDO) na tabela `blueprint_pareamentos_dxf`, pelo nome comparável.
//
// Duas chaves, de propósito:
//   - `chaveDaEntrada` (tipo + nome do ARQUIVO): uma linha por camada/bloco na gaveta e no painel.
//   - `chaveDoPareamento` (tipo + nome COMPARÁVEL): casa com o lembrado e é a linha gravada. "PAR 15" e "Par-15" são
//     duas linhas na gaveta e um lembrado só.

import { nomeParaComparar } from './dxfModeloDaCamada';

export type PapelDoPareamento =
  | 'PAREDE'
  | 'ABRIR'
  | 'CORRER'
  | 'JANELA'
  | 'GUARDA_CORPO'
  | 'MURO'
  | 'TERRENO'
  | 'COMPONENTE'
  | 'FUNDO';

export type TipoDoPareamento = 'CAMADA' | 'BLOCO';

/** O destino de uma camada/bloco. `modeloId` nulo = "sem modelo" (qualquer da categoria). */
export interface Destino {
  papel: PapelDoPareamento;
  modeloId: string | null;
}

/** Uma linha lembrada (a da tabela). `nome` é o comparável. */
export interface Lembrado {
  tipo: TipoDoPareamento;
  nome: string;
  nomeOriginal: string;
  destino: Destino;
}

export interface EntradaDoArquivo {
  tipo: TipoDoPareamento;
  /** Como está no arquivo. */
  nome: string;
}

/** Uma linha por camada/bloco do arquivo. */
export function chaveDaEntrada(tipo: TipoDoPareamento, nomeNoArquivo: string): string {
  return `${tipo}:${nomeNoArquivo}`;
}

/** A chave do lembrar: casa nomes que só diferem em caixa, acento e pontuação. */
export function chaveDoPareamento(tipo: TipoDoPareamento, nomeNoArquivo: string): string {
  return `${tipo}:${nomeParaComparar(nomeNoArquivo)}`;
}

/**
 * O que cada entrada do arquivo traz LEMBRADO. Só entra quem tem lembrado — o resto fica para o palpite de hoje.
 * Modelo lembrado fora de `modelosIds` (apagado, desativado, de outra organização) cai para "sem modelo" da mesma
 * categoria e avisa; a queda não é gravada por cima (quem grava é só o mexido).
 */
export function destinosIniciais(
  entradas: readonly EntradaDoArquivo[],
  lembrados: readonly Lembrado[],
  modelosIds: ReadonlySet<string>,
): { destinos: Map<string, Destino>; avisos: string[] } {
  const porChave = new Map(lembrados.map((l) => [`${l.tipo}:${l.nome}`, l]));
  const destinos = new Map<string, Destino>();
  const avisos: string[] = [];
  for (const e of entradas) {
    const l = porChave.get(chaveDoPareamento(e.tipo, e.nome));
    if (!l) continue;
    const temModelo = l.destino.modeloId !== null && modelosIds.has(l.destino.modeloId);
    if (l.destino.modeloId !== null && !temModelo) {
      avisos.push(`o modelo lembrado para "${e.nome}" não está no cadastro`);
    }
    destinos.set(chaveDaEntrada(e.tipo, e.nome), { papel: l.destino.papel, modeloId: temModelo ? l.destino.modeloId : null });
  }
  return { destinos, avisos };
}

/**
 * O que gravar ao aplicar com "Lembrar" ligado: só o que foi mexido nesta abertura da gaveta. Automático apaga a
 * linha lembrada. Entradas cujo nome comparável coincide viram uma linha só (a última vence) — senão o upsert
 * recebe a mesma chave duas vezes. Nome que fica vazio ao comparar não é gravado (o banco recusa).
 */
export function oQueGravar(
  mexidos: ReadonlyMap<string, Destino | 'AUTOMATICO'>,
  entradas: readonly EntradaDoArquivo[],
): { gravar: Lembrado[]; apagar: { tipo: TipoDoPareamento; nome: string }[] } {
  const entradaDaChave = new Map(entradas.map((e) => [chaveDaEntrada(e.tipo, e.nome), e]));
  const ultimo = new Map<string, { tipo: TipoDoPareamento; nome: string; nomeOriginal: string; destino: Destino | 'AUTOMATICO' }>();
  for (const [chave, destino] of mexidos) {
    const e = entradaDaChave.get(chave);
    if (!e) continue;
    const nome = nomeParaComparar(e.nome);
    if (nome === '') continue;
    const k = `${e.tipo}:${nome}`;
    ultimo.delete(k); // reinsere no fim: a ordem do resultado é a do último toque
    ultimo.set(k, { tipo: e.tipo, nome, nomeOriginal: e.nome, destino });
  }
  const gravar: Lembrado[] = [];
  const apagar: { tipo: TipoDoPareamento; nome: string }[] = [];
  for (const u of ultimo.values()) {
    if (u.destino === 'AUTOMATICO') apagar.push({ tipo: u.tipo, nome: u.nome });
    else gravar.push({ tipo: u.tipo, nome: u.nome, nomeOriginal: u.nomeOriginal, destino: u.destino });
  }
  return { gravar, apagar };
}
