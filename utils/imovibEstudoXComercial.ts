/**
 * Unidades: espelho do estudo × Comercial (30/11/2026, decisão do usuário: "no estudo de viabilidade existe uma aba
 * chamada Acompanhamento, com vendas previstas e vendas reais. Neste local deve haver a sincronia entre Comercial ×
 * Imovib").
 *
 * O estudo é PLANO (o espelho do Imovib tem status e preço próprios — uma permuta prevista pode não existir ainda no
 * Comercial); o Comercial › Venda de Ativos é o que ACONTECEU. Aqui se compara unidade a unidade e se monta o que
 * "Atualizar o estudo pelo Comercial" grava no espelho — sem gatilho automático: o usuário escolhe o que trazer.
 * O lado do Comercial segue a regra do Espelho de Vendas (`unidadeNoComercial`, D6). Puro.
 */
import { unidadeNoComercial, type SaleDeal, type SaleProperty, type UnidadeDoEspelho } from '../lib/salesAnalysis';

export type StatusDoEspelhoDoEstudo = 'DISPONÍVEL' | 'RESERVADO' | 'PERMUTADO' | 'VENDIDO';

const DO_COMERCIAL: Record<'sold' | 'reserved' | 'available' | 'exchanged', StatusDoEspelhoDoEstudo> = {
    sold: 'VENDIDO', reserved: 'RESERVADO', available: 'DISPONÍVEL', exchanged: 'PERMUTADO',
};

export interface InstanciaDoEstudo {
    id: string;
    name: string;
    block_id: string;
    status: string;
    price: number | null;
    /** 'sem_unidade' = sem unidade ligada no empreendimento; 'nao_vendavel' = não vendável lá. */
    fora_do_vgv?: 'nao_vendavel' | 'sem_unidade';
}

export interface UnidadeDoEmpreendimentoLigada extends UnidadeDoEspelho {
    imovib_instance_id?: string | null;
}

export interface LinhaEstudoXComercial {
    instanciaId: string;
    unidade: string;
    torre: string;
    statusEstudo: string;
    statusComercial: StatusDoEspelhoDoEstudo;
    precoEstudo: number | null;
    /** Vendida com negociação: o valor negociado da unidade; as outras: a tabela do Comercial. */
    precoComercial: number;
    /** O preço do Comercial é o NEGOCIADO (vendida com negociação); senão é a tabela. */
    negociado: boolean;
    statusDifere: boolean;
    precoDifere: boolean;
}

/**
 * Uma linha por unidade do espelho do estudo com unidade vendável ligada no empreendimento. Sem unidade ligada (ou
 * não vendável lá) a unidade já está fora do VGV — não há Comercial para comparar. Preço: diferença abaixo de R$ 1 é
 * arredondamento.
 */
export function compararEstudoComComercial(
    instancias: readonly InstanciaDoEstudo[],
    torres: Readonly<Record<string, string>>,
    unidades: readonly UnidadeDoEmpreendimentoLigada[],
    deals: SaleDeal[],
    imoveis: SaleProperty[],
): LinhaEstudoXComercial[] {
    const daUnidade = unidadeNoComercial(deals, imoveis);
    const porInstancia = new Map<string, UnidadeDoEmpreendimentoLigada>();
    for (const u of unidades) if (u.imovib_instance_id) porInstancia.set(u.imovib_instance_id, u);
    const linhas: LinhaEstudoXComercial[] = [];
    for (const i of instancias) {
        if (i.fora_do_vgv) continue;
        const u = porInstancia.get(i.id);
        if (!u) continue;
        const c = daUnidade(u);
        if (c.status === 'nao_vendavel') continue;
        const statusComercial = DO_COMERCIAL[c.status];
        linhas.push({
            instanciaId: i.id,
            unidade: i.name,
            torre: torres[i.block_id] ?? '',
            statusEstudo: i.status,
            statusComercial,
            precoEstudo: i.price,
            precoComercial: c.valor,
            negociado: c.status === 'sold' && !c.vendidaSemNegociacao,
            statusDifere: i.status !== statusComercial,
            precoDifere: Math.abs((Number(i.price) || 0) - c.valor) >= 1,
        });
    }
    return linhas.sort((a, b) => a.torre.localeCompare(b.torre, 'pt-BR') || a.unidade.localeCompare(b.unidade, 'pt-BR', { numeric: true }));
}

/** O que "Atualizar o estudo pelo Comercial" grava em cada unidade escolhida: o status e, se pedido, o preço. */
export function atualizacoesDoEstudo(linhas: readonly LinhaEstudoXComercial[], escolhidas: ReadonlySet<string>, comPreco: boolean): { id: string; status?: StatusDoEspelhoDoEstudo; price?: number }[] {
    const out: { id: string; status?: StatusDoEspelhoDoEstudo; price?: number }[] = [];
    for (const l of linhas) {
        if (!escolhidas.has(l.instanciaId)) continue;
        const u: { id: string; status?: StatusDoEspelhoDoEstudo; price?: number } = { id: l.instanciaId };
        if (l.statusDifere) u.status = l.statusComercial;
        if (comPreco && l.precoDifere) u.price = Math.round(l.precoComercial * 100) / 100;
        if (u.status || u.price != null) out.push(u);
    }
    return out;
}
