import React from 'react';
import FachadaQueAcende from './FachadaQueAcende';
import PredioQueGira from './PredioQueGira';
import PalcoDasVistas from './PalcoDasVistas';
import type { PlantaDaPagina, UnidadeDaPagina } from '../../utils/paginaDeVenda/fachadaQueAcende';
import type { PaginaDeVenda } from '../../utils/paginaDeVenda/pagina';

/**
 * A cena da página de venda no formato que o gestor escolheu (docs/planos/2026-12-15-pagina-de-venda.md e
 * 2026-12-17-predio-que-gira.md). Usada pelos dois links públicos e pela prévia da aba. Não lê banco.
 */
export const CenaDaPaginaDeVenda: React.FC<{
    pagina: PaginaDeVenda;
    unidades: UnidadeDaPagina[];
    plantas: PlantaDaPagina[];
    nomeDoEmpreendimento: string;
}> = ({ pagina, unidades, plantas, nomeDoEmpreendimento }) => {
    if (pagina.formato === 'GIRO_VISTAS') {
        return (
            <PredioQueGira nomeDoEmpreendimento={nomeDoEmpreendimento} titulo={pagina.titulo} unidades={unidades} plantas={plantas}
                palco={p => <PalcoDasVistas {...p} vistas={pagina.vistas} />} />
        );
    }
    return <FachadaQueAcende pagina={pagina} unidades={unidades} plantas={plantas} nomeDoEmpreendimento={nomeDoEmpreendimento} />;
};

export default CenaDaPaginaDeVenda;
