import React from 'react';
import type { OpuraMarketNeighborhood } from '../types';
import { opuraMarketService } from '../services/opuraMarketService';
import { cubDoPadrao } from '../services/cubService';
import { MESES_DE_SAIDAS, type DadosDoPainel, type CubsDoPainel } from '../utils/opuraMarketPainel';

/**
 * Os dados de uma praça do Ópura Market fora do Market (estudo de viabilidade,
 * plano docs/planos/2026-12-14-imovib-mercado-do-painel.md): anúncios ativos,
 * bairros, Regras da Praça da organização, saídas do ar, histórico de preço e
 * CUB. Os mesmos métodos que o Market usa, para as contas baterem.
 *
 * `organizationId` é a dona das Regras da Praça (a do estudo). Sem praça, nada é lido.
 * O RLS dos anúncios é por membro da organização que os coletou: quem não é
 * membro dela lê a praça vazia.
 */
/**
 * A leitura em si, sem estado de tela: o hook abaixo e o "Atualizar leituras" do
 * estudo (F4, que pode precisar de mais de uma praça) leem por aqui.
 */
export async function lerDadosDoMercado(cityId: string, uf: string | null, organizationId: string | null): Promise<{ dados: DadosDoPainel; bairros: OpuraMarketNeighborhood[] }> {
    const agora = new Date();
    const desde = new Date(agora.getFullYear(), agora.getMonth() - (MESES_DE_SAIDAS - 1), 1);
    const codigos = ['R8-B', 'R8-N', 'R8-A'] as const;
    const [listings, nbs, cityConfig, saidas, fotos, cubsLidos] = await Promise.all([
        opuraMarketService.listListings(cityId),
        opuraMarketService.listNeighborhoods(cityId),
        organizationId ? opuraMarketService.getCityConfig(organizationId, cityId) : Promise.resolve(null),
        opuraMarketService.listarSaidasDoAr(cityId, desde),
        opuraMarketService.listarHistoricoDePreco(cityId),
        uf ? Promise.all(codigos.map(c => cubDoPadrao(uf, c).catch(() => null))) : Promise.resolve([]),
    ]);
    const cubs: CubsDoPainel = Object.fromEntries(codigos.flatMap((c, i) => (cubsLidos[i] ? [[c, cubsLidos[i]]] : [])));
    return { dados: { listings, nomes: new Map(nbs.map(n => [n.id, n.name])), cityConfig, saidas, fotos, cubs, agora }, bairros: nbs };
}

export type EstadoDosDados = 'sem_praca' | 'carregando' | 'pronto' | 'erro';

export function useDadosDoMercado(cityId: string | null, uf: string | null, organizationId: string | null) {
    const [estado, setEstado] = React.useState<EstadoDosDados>(cityId ? 'carregando' : 'sem_praca');
    const [erro, setErro] = React.useState<string | null>(null);
    const [dados, setDados] = React.useState<DadosDoPainel | null>(null);
    const [bairros, setBairros] = React.useState<OpuraMarketNeighborhood[]>([]);
    const [tentativa, setTentativa] = React.useState(0);

    React.useEffect(() => {
        if (!cityId) { setEstado('sem_praca'); setDados(null); setBairros([]); return; }
        let vivo = true;
        setEstado('carregando');
        setErro(null);
        lerDadosDoMercado(cityId, uf, organizationId)
            .then(({ dados: lidos, bairros: nbs }) => {
                if (!vivo) return;
                setBairros(nbs);
                setDados(lidos);
                setEstado('pronto');
            })
            .catch(e => {
                if (!vivo) return;
                console.error(e);
                setErro((e as Error).message);
                setEstado('erro');
            });
        return () => { vivo = false; };
    }, [cityId, uf, organizationId, tentativa]);

    const tentarDeNovo = React.useCallback(() => setTentativa(t => t + 1), []);
    return { estado, erro, dados, bairros, tentarDeNovo };
}
