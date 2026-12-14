import { useCallback, useEffect, useMemo, useState } from 'react';
import { andaresNaPlantaService } from '../services/andaresNaPlantaService';
import type { EstruturaDaTorre } from '../utils/blueprintEstruturaDaTorre';
import {
  lerAmbientesNaPlanta,
  lerAndaresNaPlanta,
  montarAndaresNaPlanta,
  situacoesDosPavimentos,
  type SituacaoDoPavimento,
  type TorreDosVinculos,
} from '../utils/blueprintAndaresNaPlanta';

/**
 * Os vínculos pavimento ↔ andar das torres do Empreendimento ligado ao estudo (14/12/2026, F0 do plano
 * docs/planos/2026-12-14-levantamento-da-planta-5-niveis.md). As torres e os andares vêm da `estruturaDaTorre` que o
 * editor já monta (a mesma do "Importar do Empreendimento"); aqui só se lê e grava a coluna dos vínculos.
 *
 * `estruturas` null = Empreendimento ainda não lido (ou estudo sem Empreendimento): `torres` null e nada a gravar.
 */
export interface AndaresNaPlanta {
  torres: TorreDosVinculos[] | null;
  /** uid do pavimento → de qual torre/andar ele é. */
  situacoes: ReadonlyMap<string, SituacaoDoPavimento>;
  erro: string | null;
  /** Grava as torres que mudaram (torreId → andar → uid) e relê. Erro sobe para quem chamou (a tela avisa). */
  gravar: (mudancas: ReadonlyMap<string, ReadonlyMap<number, string>>) => Promise<void>;
  /** F0.4: grava os ambientes escolhidos das torres que mudaram (torreId → etiquetas), mantendo os andares. */
  gravarAmbientes: (mudancas: ReadonlyMap<string, ReadonlySet<string>>) => Promise<void>;
}

export function useAndaresNaPlanta(estudoId: string, estruturas: readonly EstruturaDaTorre[] | null): AndaresNaPlanta {
  const [gravados, setGravados] = useState<{ chave: string; porTorre: Map<string, unknown> } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [recarga, setRecarga] = useState(0);
  const chave = useMemo(() => (estruturas ? estruturas.map((t) => t.torreId).join('|') : null), [estruturas]);

  useEffect(() => {
    if (chave === null) return;
    let vivo = true;
    andaresNaPlantaService
      .listar(chave ? chave.split('|') : [])
      .then((porTorre) => {
        if (!vivo) return;
        setGravados({ chave, porTorre });
        setErro(null);
      })
      .catch((e) => {
        if (!vivo) return;
        console.warn('[planta] vínculos dos andares indisponíveis:', e);
        setErro(e instanceof Error ? e.message : String(e));
      });
    return () => {
      vivo = false;
    };
  }, [chave, recarga]);

  const torres = useMemo((): TorreDosVinculos[] | null => {
    if (!estruturas || !gravados || gravados.chave !== chave) return null;
    return estruturas.map((t) => ({
      torreId: t.torreId,
      nome: t.nome,
      andaresDoCadastro: [...t.garagens, ...t.acima].sort((a, b) => a.numero - b.numero).map((p) => ({ numero: p.numero, nome: p.nome })),
      vinculos: lerAndaresNaPlanta(gravados.porTorre.get(t.torreId), estudoId),
      ambientes: lerAmbientesNaPlanta(gravados.porTorre.get(t.torreId), estudoId),
    }));
  }, [estruturas, gravados, chave, estudoId]);

  const situacoes = useMemo(() => situacoesDosPavimentos(torres ?? []), [torres]);

  /** Grava cada torre citada: o que mudou por cima do que ela tem (os andares e os ambientes andam juntos na coluna). */
  const gravarTorres = useCallback(
    async (torreIds: Iterable<string>, valor: (t: TorreDosVinculos) => { andares: ReadonlyMap<number, string>; ambientes: Iterable<string> }) => {
      if (!torres) throw new Error('As torres do Empreendimento ainda não foram lidas.');
      try {
        for (const torreId of torreIds) {
          const t = torres.find((x) => x.torreId === torreId);
          if (!t) continue;
          const { andares, ambientes } = valor(t);
          await andaresNaPlantaService.gravar(torreId, t.nome, montarAndaresNaPlanta(estudoId, andares, ambientes));
        }
      } finally {
        // Relê mesmo na falha do meio: a primeira torre pode ter gravado.
        setRecarga((n) => n + 1);
      }
    },
    [torres, estudoId],
  );

  const gravar = useCallback(
    (mudancas: ReadonlyMap<string, ReadonlyMap<number, string>>) => gravarTorres(mudancas.keys(), (t) => ({ andares: mudancas.get(t.torreId)!, ambientes: t.ambientes })),
    [gravarTorres],
  );
  const gravarAmbientes = useCallback(
    (mudancas: ReadonlyMap<string, ReadonlySet<string>>) => gravarTorres(mudancas.keys(), (t) => ({ andares: t.vinculos, ambientes: mudancas.get(t.torreId)! })),
    [gravarTorres],
  );

  return { torres, situacoes, erro, gravar, gravarAmbientes };
}
