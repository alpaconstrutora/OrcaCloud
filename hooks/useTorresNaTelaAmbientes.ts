import { useMemo } from 'react';
import type { BlueprintModel } from '../utils/blueprintKernel';
import { situacaoDoPavimento, type SituacaoDoPavimento, type TorreDosVinculos } from '../utils/blueprintAndaresNaPlanta';
import {
  textoDaTorreDoAmbiente,
  torresDasUnidadesDoEmpreendimento,
  torresDoPavimentoDoModelo,
  type TorreDoAmbiente,
} from '../utils/blueprintTorresDosAmbientes';
import { unidadeNoPavimento } from '../utils/blueprintUnidadesDoPredio';

/**
 * A TORRE NA TELA DE AMBIENTES (14/12/2026, F0.4 do plano docs/planos/2026-12-14-levantamento-da-planta-5-niveis.md).
 * Pedido: *"Outra maneira de também criar as torres é na tela de ambientes … Ao importar do empreendimento já vem a
 * informação da torre. E podemos também ao informar a unidade de cada ambiente, também informar a torre"*.
 *
 * A torre da unidade vem do Empreendimento (a ligação do "Trazer unidades") — também no pavimento ligado a uma torre só
 * (16/12/2026: o Garden tem a 101–104 da Torre A no pavimento ligado à Torre B); a do ambiente comum, do pavimento de
 * uma torre só ou da escolha do usuário (Editar em lote › Torre) — sem palpite (17/12/2026); sem nenhum dos dois, sem
 * torre. Só com 2+ torres: com uma, tudo é dela e a tela não muda.
 */

/** O que o editor passa à tela: os vínculos das torres (`useAndaresNaPlanta`) e como gravar a escolha. */
export interface TorresDaTelaAmbientes {
  /** null = ainda lendo (ou erro, ver `erro`). */
  torres: TorreDosVinculos[] | null;
  situacoes: ReadonlyMap<string, SituacaoDoPavimento>;
  erro: string | null;
  /** Por que não pode escolher (leitor). null = pode. */
  bloqueio: string | null;
  onEscolher: (mudancas: ReadonlyMap<string, ReadonlySet<string>>) => Promise<void>;
}

export interface TorresNaTela {
  /** As torres do Empreendimento (id, nome), na ordem do cadastro. */
  lista: { id: string; nome: string }[];
  /** As torres que o usuário pode escolher neste pavimento (as do compartilhado; senão todas). */
  opcoes: { id: string; nome: string }[];
  situacao: SituacaoDoPavimento;
  /** A torre do ambiente (pelo pavimento de uma torre só, pela unidade ou escolhida). */
  torreDe: (spaceId: string) => TorreDoAmbiente;
  textoDe: (spaceId: string) => string;
  /** O nome da torre da unidade (kernel) neste pavimento; null = sem torre. */
  torreDaUnidade: (unidadeId: string) => string | null;
  /** A etiqueta (uid) do ambiente — é nela que a escolha fica. */
  etiquetaDe: (spaceId: string) => string | null;
  /** O que a opção "sem escolha" quer dizer aqui: "Do pavimento (Torre B)" no pavimento de uma torre só; senão "Sem torre". */
  rotuloSemEscolha: string;
  /** Por que não dá para escolher a torre destes ambientes; null = dá. */
  motivoSemEscolher: (ambientes: readonly { id: string; unidadeId: string | null }[]) => string | null;
}

const SEM: TorreDoAmbiente = { partes: [], motivo: 'SEM_TORRE' };
const PAVIMENTO_SEM_TORRE: SituacaoDoPavimento = { tipo: 'SEM_TORRE' };

export function useTorresNaTelaAmbientes(
  model: BlueprintModel,
  levelId: string | null,
  torresDoEmpreendimento: readonly { id: string; name: string; units?: readonly { blueprint_unidade_chave?: string | null }[] | null }[] | null,
  da: TorresDaTelaAmbientes | null | undefined,
): TorresNaTela | null {
  const lista = useMemo(() => (torresDoEmpreendimento ?? []).map((t) => ({ id: t.id, nome: t.name })), [torresDoEmpreendimento]);
  const porUnidade = useMemo(() => torresDasUnidadesDoEmpreendimento(torresDoEmpreendimento ?? []), [torresDoEmpreendimento]);
  const ativo = !!da && lista.length >= 2 && levelId != null;
  const nivel = levelId ? model.levels.find((l) => l.id === levelId) : undefined;
  const situacao: SituacaoDoPavimento = da?.torres && nivel ? situacaoDoPavimento(da.situacoes, nivel.uid) : PAVIMENTO_SEM_TORRE;
  const escolhida = useMemo(() => {
    const m = new Map<string, string>();
    for (const t of da?.torres ?? []) for (const uid of t.ambientes) m.set(uid, t.torreId);
    return m;
  }, [da?.torres]);
  const torreDoPavimentoId = situacao.tipo === 'TORRE' ? situacao.torreId : null;
  // No pavimento de UMA torre (17/12/2026), o ambiente sem unidade nem escolha é dela; a unidade e a escolha da OUTRA
  // torre valem antes (a parte dela, desenhada junto, é da torre dela — não deste pavimento).
  const doPavimento = useMemo(() => {
    if (!ativo || !levelId) return null;
    return torresDoPavimentoDoModelo(model, levelId, (c) => porUnidade.get(c) ?? null, (e) => escolhida.get(e) ?? null, torreDoPavimentoId);
  }, [ativo, model, levelId, porUnidade, escolhida, torreDoPavimentoId]);

  return useMemo((): TorresNaTela | null => {
    if (!ativo || !da || !levelId) return null;
    const nomeDe = (id: string) => lista.find((t) => t.id === id)?.nome ?? 'Torre';
    const torreDe = (spaceId: string): TorreDoAmbiente =>
      doPavimento?.ambientes.get(spaceId) ?? (situacao.tipo === 'TORRE' ? { partes: [{ torreId: situacao.torreId, fracao: 1 }], motivo: 'PAVIMENTO' } : SEM);
    const opcoes = situacao.tipo === 'COMPARTILHADO' ? situacao.torres.map((t) => ({ id: t.torreId, nome: t.torre })) : lista;
    const etiquetaDe = (spaceId: string) => model.spaces.find((s) => s.id === spaceId)?.labelUid ?? null;
    return {
      lista,
      opcoes,
      situacao,
      torreDe,
      textoDe: (spaceId) => textoDaTorreDoAmbiente(torreDe(spaceId), nomeDe),
      torreDaUnidade: (unidadeId) => {
        // A ligação da unidade no Empreendimento vale antes da torre do pavimento.
        const chave = unidadeNoPavimento(model, unidadeId, levelId)?.chave;
        const t = chave ? porUnidade.get(chave) : undefined;
        if (t) return nomeDe(t);
        return situacao.tipo === 'TORRE' ? situacao.torre : null;
      },
      etiquetaDe,
      // 17/12/2026: no pavimento de uma torre só, a área comum da OUTRA torre (desenhada junto) se escolhe aqui; tirar a
      // escolha devolve o ambiente ao pavimento.
      rotuloSemEscolha: situacao.tipo === 'TORRE' ? `Do pavimento (${situacao.torre})` : 'Sem torre',
      motivoSemEscolher: (ambientes) => {
        if (da.bloqueio) return da.bloqueio;
        if (!da.torres) return da.erro ? `Não deu para ler as torres do Empreendimento: ${da.erro}` : 'Carregando as torres do Empreendimento…';
        if (ambientes.some((a) => a.unidadeId)) return 'A torre de ambiente de unidade vem da unidade (a ligação com o Empreendimento, em "Trazer unidades do Empreendimento") — marque só ambientes sem unidade';
        if (ambientes.some((a) => !etiquetaDe(a.id))) return 'Dê um nome ou uso aos ambientes antes: é pela etiqueta deles que a torre fica guardada';
        return null;
      },
    };
  }, [ativo, da, levelId, lista, situacao, doPavimento, model, porUnidade]);
}
