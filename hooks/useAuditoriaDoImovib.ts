import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ImovibStudy } from '../types';
import { useImovibMath } from './useImovibMath';
import { imovibService } from '../services/imovibService';
import { imovibRealizadoService } from '../services/imovibRealizadoService';
import { investorPortalService } from '../services/investorPortalService';
import { referenciaDeCubDoEstudo } from '../components/ImovibCubReferencia';
import { hojeLocal } from '../utils/baixaRecebivel';
import { resumoDosComparaveis } from '../utils/imovibMercado';
import type { ReferenciasDoAlvo } from '../utils/imovibAlvo';
import { auditarEstudo, type AchadoDaAuditoria, type DadosDaAuditoria, type Leitura, type VersaoPublicadaDoEstudo } from '../utils/imovibAuditoria';

type Listas = Omit<DadosDaAuditoria, 'study' | 'math' | 'hoje'>;

const ler = async <T,>(p: () => Promise<T>): Promise<Leitura<T>> => {
    try {
        return { ok: true, dados: await p() };
    } catch (e) {
        return { ok: false, erro: (e as Error)?.message || 'Erro desconhecido.' };
    }
};

/** Versões do estudo que estão publicadas numa oportunidade, com o título dela. */
async function versoesPublicadas(study: ImovibStudy): Promise<VersaoPublicadaDoEstudo[]> {
    // Cada chamada dentro de async: um erro síncrono de uma não deixa a outra rejeitar sem tratamento.
    const [ops, versoes] = await Promise.all([
        (async () => investorPortalService.oportunidadesComVersaoDoEstudo(study.id))(),
        (async () => imovibService.listarVersoes(study.id))(),
    ]);
    return ops.filter(o => o.is_published && o.imovib_version_id).flatMap(o => {
        const v = versoes.find(x => x.id === o.imovib_version_id);
        return v ? [{ titulo: o.title, label: v.label, results: v.results }] : [];
    });
}

/**
 * Auditoria do estudo (plano docs/planos/2026-12-01-imovib-auditoria-e-alvo.md): lê as listas que as abas
 * já leem (mesmos serviços) e passa tudo às regras de utils/imovibAuditoria.ts. A conta do motor é a do
 * estudo em memória (refaz a cada mudança); as listas, a cada `recarregar()` — o detalhe do estudo chama ao
 * abrir a aba Auditoria e o Resumo, porque riscos, comparáveis e due diligence se editam em outras abas.
 */
export function useAuditoriaDoImovib(study: ImovibStudy | null) {
    const math = useImovibMath(study);
    const [listas, setListas] = useState<Listas | null>(null);
    const [carregando, setCarregando] = useState(false);
    const [n, setN] = useState(0);
    const studyRef = useRef(study);
    studyRef.current = study;
    const comEmpreendimento = study?.estrutura?.origem === 'empreendimento';
    const studyId = study?.id;

    useEffect(() => {
        const s = studyRef.current;
        if (!s) return;
        let vivo = true;
        setCarregando(true);
        void Promise.all([
            ler(() => imovibService.listarComparaveis(s.id)),
            ler(() => imovibService.listarRiscos(s.id)),
            ler(() => imovibService.listarDueDiligence(s.id)),
            ler(() => imovibService.listarSocios(s.id)),
            ler(() => referenciaDeCubDoEstudo(s)),
            comEmpreendimento ? ler(async () => (await imovibRealizadoService.doEstudo(s)).estudoXComercial) : Promise.resolve(undefined),
            ler(() => versoesPublicadas(s)),
        ]).then(([comparaveis, riscos, dueDiligence, socios, cub, estudoXComercial, versoes]) => {
            if (!vivo) return;
            setListas({ comparaveis, riscos, dueDiligence, socios, cub, estudoXComercial, versoesPublicadas: versoes });
            setCarregando(false);
        });
        return () => { vivo = false; };
    }, [studyId, comEmpreendimento, n]);

    const achados = useMemo<AchadoDaAuditoria[] | null>(
        () => (study && listas ? auditarEstudo({ study, math, hoje: hojeLocal(), ...listas }) : null),
        [study, math, listas],
    );
    // Média dos comparáveis e CUB sugerido: os alertas do "Calcular pelo alvo" (as mesmas leituras da auditoria).
    const referencias = useMemo<ReferenciasDoAlvo>(() => ({
        precoM2DoMercado: listas?.comparaveis.ok ? resumoDosComparaveis(listas.comparaveis.dados, hojeLocal()).precoM2Medio : null,
        cubSugerido: listas?.cub.ok ? listas.cub.dados?.sugerido ?? null : null,
    }), [listas]);
    const recarregar = useCallback(() => setN(x => x + 1), []);
    return { achados, carregando, recarregar, math, referencias };
}
