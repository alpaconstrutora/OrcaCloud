import { useCallback, useEffect, useRef, useState } from 'react';
import { blueprintEntornoService } from '../services/blueprintEntornoService';
import { buscarPrediosDoOverture } from '../services/prediosDoMapaService';
import { vizinhosDaColuna, type VizinhoDoEntorno } from '../utils/blueprintInsolacao';
import { corrigirAlturaDoPredio, montarPrediosDoMapa, prediosDoMapaDaColuna, RAIO_DOS_PREDIOS_M, type PrediosDoMapa } from '../utils/blueprintPrediosDoMapa';
import type { LatLon } from '../utils/blueprintTopografia';

/**
 * O ENTORNO do estudo (02/10/2026, M5b): os vizinhos por divisa.
 *
 * Mesmo desenho de `useBlueprintProduto`: estado local que responde na hora,
 * gravação atrás com respiro de 500 ms, degradação sem a migration
 * (`persistenciaIndisponivel` — aí vale só na sessão). Do ESTUDO, e não do
 * navegador: até a M5b os vizinhos viviam numa chave global do navegador, que
 * valia para todos os estudos e não chegava ao colega.
 */
export interface EntornoDoEstudo {
  vizinhos: VizinhoDoEntorno[];
  setVizinhos: (v: VizinhoDoEntorno[]) => void;
  carregando: boolean;
  /** O estudo já tem a linha gravada (mesmo com a lista vazia). */
  gravadoNoEstudo: boolean;
  persistenciaIndisponivel: boolean;
  erroDeGravacao: string | null;
  /** Os prédios do mapa gravados no estudo (fase 1 do plano dos vizinhos do mapa); null = nunca buscados. */
  prediosDoMapa: PrediosDoMapa | null;
  /** Busca no Overture os prédios em volta de `centro`, GRAVA no estudo e devolve o que ficou gravado. */
  buscarPrediosDoMapa: (centro: LatLon) => Promise<PrediosDoMapa>;
  /** Fase 3: a altura de UM prédio do mapa à mão (`null` = volta à do mapa); grava e devolve o que o banco guardou. */
  corrigirAlturaDoPredio: (id: string, alturaM: number | null) => Promise<PrediosDoMapa>;
}

export function useBlueprintEntorno(studyId: string, organizationId: string): EntornoDoEstudo {
  const [vizinhos, setLocal] = useState<VizinhoDoEntorno[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [gravadoNoEstudo, setGravado] = useState(false);
  const [persistenciaIndisponivel, setPersistencia] = useState(false);
  const [erroDeGravacao, setErro] = useState<string | null>(null);
  const [prediosDoMapa, setPrediosDoMapa] = useState<PrediosDoMapa | null>(null);
  /** O gravado mais recente, para o "buscar de novo" manter as alturas corrigidas à mão sem depender do render. */
  const prediosGravados = useRef<PrediosDoMapa | null>(null);
  const gravacao = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const row = await blueprintEntornoService.get(studyId);
        if (!vivo) return;
        setLocal(row ? vizinhosDaColuna(row.vizinhos) : []);
        prediosGravados.current = row ? prediosDoMapaDaColuna(row.predios_do_mapa) : null;
        setPrediosDoMapa(prediosGravados.current);
        setGravado(!!row);
      } catch (e) {
        if (!vivo) return;
        setPersistencia(true);
        console.warn('[entorno] sem persistência (migration ausente?):', e);
      } finally {
        if (vivo) setCarregando(false);
      }
    })();
    return () => {
      vivo = false;
    };
  }, [studyId]);

  useEffect(
    () => () => {
      if (gravacao.current) clearTimeout(gravacao.current);
    },
    [],
  );

  const setVizinhos = useCallback(
    (v: VizinhoDoEntorno[]) => {
      setLocal(v);
      if (persistenciaIndisponivel) return;
      if (gravacao.current) clearTimeout(gravacao.current);
      gravacao.current = setTimeout(() => {
        blueprintEntornoService
          .save(studyId, organizationId, v)
          .then(() => {
            setErro(null);
            setGravado(true);
          })
          .catch((e) => {
            console.warn('[entorno] não gravou:', e);
            setErro(e instanceof Error ? e.message : String(e));
          });
      }, 500);
    },
    [studyId, organizationId, persistenciaIndisponivel],
  );

  const buscarPrediosDoMapa = useCallback(
    async (centro: LatLon) => {
      if (persistenciaIndisponivel) throw new Error('a tabela do entorno não está disponível: os prédios não teriam onde ser gravados');
      const { release, predios } = await buscarPrediosDoOverture(centro, RAIO_DOS_PREDIOS_M);
      const dados = montarPrediosDoMapa({ release, buscadoEm: new Date().toISOString(), centro, raioM: RAIO_DOS_PREDIOS_M, predios, anteriores: prediosGravados.current });
      const row = await blueprintEntornoService.savePrediosDoMapa(studyId, organizationId, dados);
      // "Gravado" é o que o banco devolveu, não o que eu mandei.
      const lido = prediosDoMapaDaColuna(row.predios_do_mapa);
      if (!lido) throw new Error('o banco não devolveu os prédios gravados');
      prediosGravados.current = lido;
      setPrediosDoMapa(lido);
      setGravado(true);
      return lido;
    },
    [studyId, organizationId, persistenciaIndisponivel],
  );

  const corrigirAltura = useCallback(
    async (id: string, alturaM: number | null) => {
      if (persistenciaIndisponivel) throw new Error('a tabela do entorno não está disponível: a altura não teria onde ser gravada');
      const atuais = prediosGravados.current;
      if (!atuais) throw new Error('não há prédios do mapa gravados neste estudo');
      const row = await blueprintEntornoService.savePrediosDoMapa(studyId, organizationId, corrigirAlturaDoPredio(atuais, id, alturaM));
      const lido = prediosDoMapaDaColuna(row.predios_do_mapa);
      if (!lido) throw new Error('o banco não devolveu os prédios gravados');
      prediosGravados.current = lido;
      setPrediosDoMapa(lido);
      setGravado(true);
      return lido;
    },
    [studyId, organizationId, persistenciaIndisponivel],
  );

  return { vizinhos, setVizinhos, carregando, gravadoNoEstudo, persistenciaIndisponivel, erroDeGravacao, prediosDoMapa, buscarPrediosDoMapa, corrigirAlturaDoPredio: corrigirAltura };
}
