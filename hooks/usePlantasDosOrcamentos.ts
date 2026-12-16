// A planta de cada linha da lista de Orçamentos (coluna "Planta", 16/12/2026).
//
// A mesma regra do botão do orçamento aberto (`carregarPlantasDosOrcamentos`), numa busca só para a lista inteira.
// Os itens de cada orçamento vêm de `useOrcamentosDaLista` (o mesmo carregamento do Valor total): sem eles o caminho
// "pelas linhas" não seria tentado e a coluna diria uma coisa e o botão outra — por isso a busca espera os itens. Se
// os itens falham, procura sem eles (os caminhos 1 e 3 continuam valendo). Não decide organização nenhuma: recebe os
// ids que a lista já recortou (REGRA #5).
import React from 'react';
import type { BudgetEntry } from '../types';
import { carregarPlantasDosOrcamentos, type PlantaDoOrcamento } from '../services/plantaDoOrcamento';
import type { EstadoDosOrcamentos } from './useOrcamentosDaLista';

export function usePlantasDosOrcamentos(
    orcamentos: readonly { id: string; linkedProjectId?: string | null }[],
    itens: { orcamentos: Record<string, unknown[]>; estado: EstadoDosOrcamentos },
    ativo: boolean,
) {
    const [plantas, setPlantas] = React.useState<Map<string, PlantaDoOrcamento>>(() => new Map());
    const [estado, setEstado] = React.useState<EstadoDosOrcamentos>('carregando');
    const chave = ativo ? orcamentos.map((o) => `${o.id}>${o.linkedProjectId ?? ''}`).sort().join(',') : '';
    const itensProntos = itens.estado !== 'carregando';
    const atual = React.useRef({ orcamentos, itens });
    atual.current = { orcamentos, itens };

    React.useEffect(() => {
        if (!ativo || !itensProntos) return;
        let cancelado = false;
        setEstado('carregando');
        const { orcamentos: lista, itens: i } = atual.current;
        carregarPlantasDosOrcamentos(
            lista.map((o) => ({
                id: o.id,
                linkedProjectId: o.linkedProjectId,
                budget: i.estado === 'pronto' ? ((i.orcamentos[o.id] ?? []) as BudgetEntry[]) : null,
            })),
        ).then(
            (mapa) => {
                if (cancelado) return;
                setPlantas(mapa);
                setEstado('pronto');
            },
            () => {
                if (!cancelado) setEstado('erro');
            },
        );
        return () => {
            cancelado = true;
        };
    }, [ativo, chave, itensProntos, itens.orcamentos]);

    return { plantas, estado };
}
