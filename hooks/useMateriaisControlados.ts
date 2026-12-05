import React from 'react';
import { qualidadeSiacService } from '../services/qualidadeSiacService';
import { errorMessage } from './useOrgContext';
import type { ItemControlado, MarcaAnterior } from '../types/qualidadeSiac';

export interface MateriaisControlados {
    /** Materiais ATIVOS do SGQ da organização do pedido — a lista do campo. */
    materiais: ItemControlado[];
    /** Marcas dos recebimentos anteriores da organização do pedido — base da sugestão. */
    anteriores: MarcaAnterior[];
    carregando: boolean;
    /** Falha ao ler os materiais: o campo aparece desligado com este motivo (nunca some calado). */
    erro: string | null;
}

const VAZIO: MateriaisControlados = { materiais: [], anteriores: [], carregando: false, erro: null };

/**
 * Lista do campo "Material controlado" do item do pedido (Qualidade SiAC fase 3a).
 *
 * `orgDoPedido` é a organização DO REGISTRO (REGRA #5): pedido existente = a dele; pedido novo = a
 * da obra escolhida, ou a do topo (`useOrgContext`) sem obra. O SGQ é por organização, então sem
 * organização nenhuma não há lista a ler — o campo fica ausente (sem obra também não há item).
 *
 * As marcas anteriores só alimentam a sugestão: se a leitura delas falhar, a sugestão pelo código
 * continua e o erro vai para o console — a lista de materiais, não.
 */
export function useMateriaisControlados(orgDoPedido: string | null | undefined): MateriaisControlados {
    const [estado, setEstado] = React.useState<MateriaisControlados>(VAZIO);

    React.useEffect(() => {
        if (!orgDoPedido) { setEstado(VAZIO); return; }
        let vivo = true;
        setEstado(e => ({ ...e, carregando: true, erro: null }));
        Promise.all([
            qualidadeSiacService.materiaisParaPedido(orgDoPedido),
            qualidadeSiacService.sugestoesDeRecebimentos(orgDoPedido).catch((e: unknown) => {
                console.warn('[useMateriaisControlados] marcas anteriores (só a sugestão por recebimentos fica de fora):', e);
                return [] as MarcaAnterior[];
            }),
        ])
            .then(([materiais, anteriores]) => {
                if (vivo) setEstado({ materiais, anteriores, carregando: false, erro: null });
            })
            .catch((e: unknown) => {
                if (vivo) setEstado({ ...VAZIO, erro: errorMessage(e, 'Erro ao carregar os materiais controlados') });
            });
        return () => { vivo = false; };
    }, [orgDoPedido]);

    return estado;
}
