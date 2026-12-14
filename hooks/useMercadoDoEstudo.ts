import React from 'react';
import type { ImovibStudy, OpuraMarketCity } from '../types';
import { opuraMarketService } from '../services/opuraMarketService';
import { empreendimentoService } from '../services/empreendimentoService';
import { useDadosDoMercado } from './useDadosDoMercado';
import { lugarDoMercado, type EnderecoDoEmpreendimento } from '../utils/imovibLugarDoMercado';

/**
 * A praça, o bairro e os dados do Ópura Market de um estudo de viabilidade
 * (plano docs/planos/2026-12-14-imovib-mercado-do-painel.md). Uma conta só para
 * a "Leitura do bairro" (F1) e para "Importar do Market › Anúncios" (F3).
 *
 * Praça e bairro: do endereço do Empreendimento vinculado; sem vínculo, ou sem
 * casar com o Market, a escolha do estudo (`marketCityId`/`marketNeighborhoodId`,
 * ainda não salva quando vem do formulário de Premissas).
 */
export function useMercadoDoEstudo(study: ImovibStudy, marketCityId: string | null, marketNeighborhoodId: string | null) {
    const [cidades, setCidades] = React.useState<OpuraMarketCity[] | null>(null);
    const empreendimentoId = study.estrutura?.origem === 'empreendimento' ? study.estrutura.empreendimento_id ?? null : null;
    const [empreendimento, setEmpreendimento] = React.useState<EnderecoDoEmpreendimento | null | undefined>(empreendimentoId ? undefined : null);
    const [erroDoLugar, setErroDoLugar] = React.useState<string | null>(null);
    React.useEffect(() => {
        let vivo = true;
        opuraMarketService.listCities()
            .then(cs => { if (vivo) setCidades(cs); })
            .catch(e => { if (vivo) { setCidades([]); setErroDoLugar((e as Error).message); } });
        return () => { vivo = false; };
    }, []);
    React.useEffect(() => {
        if (!empreendimentoId) { setEmpreendimento(null); return; }
        let vivo = true;
        setEmpreendimento(undefined);
        empreendimentoService.getById(empreendimentoId)
            .then(e => { if (vivo) setEmpreendimento(e ? { nome: e.name, ...e } : null); })
            .catch(e => { if (vivo) { setEmpreendimento(null); setErroDoLugar((e as Error).message); } });
        return () => { vivo = false; };
    }, [empreendimentoId]);

    const escolha = { market_city_id: marketCityId, market_neighborhood_id: marketNeighborhoodId };
    const lendoLugar = cidades == null || empreendimento === undefined;
    const lugarDaCidade = lendoLugar ? null : lugarDoMercado(empreendimento ?? null, escolha, cidades!, null);
    const cidade = cidades?.find(c => c.id === lugarDaCidade?.cidadeId) ?? null;
    const { estado, erro, dados, bairros, tentarDeNovo } = useDadosDoMercado(cidade?.id ?? null, cidade?.state ?? null, study.organization_id ?? null);
    const lugar = lendoLugar ? null : lugarDoMercado(empreendimento ?? null, escolha, cidades!, estado === 'pronto' ? bairros : null);
    const bairro = lugar?.bairroId ? bairros.find(b => b.id === lugar.bairroId) ?? null : null;

    return { cidades, empreendimento, erroDoLugar, lendoLugar, lugar, cidade, bairro, bairros, estado, erro, dados, tentarDeNovo };
}
