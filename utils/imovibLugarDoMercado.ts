import type { OpuraMarketCity, OpuraMarketNeighborhood } from '../types';

/**
 * Praça e bairro do Ópura Market de um estudo de viabilidade (plano
 * docs/planos/2026-12-14-imovib-mercado-do-painel.md).
 *
 * Com Empreendimento vinculado, o lugar é o endereço DELE (terreno; sem terreno,
 * o endereço da obra) e só se edita lá. O nome é comparado com as praças e os
 * bairros do Market sem acento e sem caixa. Sem vínculo, ou se o nome não bater,
 * valem a praça e o bairro escolhidos no próprio estudo
 * (`imovib_studies.market_city_id` / `market_neighborhood_id`).
 */

export interface EnderecoDoEmpreendimento {
    nome: string;
    terreno_city?: string | null;
    terreno_neighborhood?: string | null;
    terreno_state?: string | null;
    endereco_city?: string | null;
    endereco_neighborhood?: string | null;
    endereco_state?: string | null;
}

export interface EscolhaDoEstudo {
    market_city_id?: string | null;
    market_neighborhood_id?: string | null;
}

export interface LugarDoMercado {
    cidadeId: string | null;
    /** null = a cidade toda (sem bairro). */
    bairroId: string | null;
    /** Cidade e bairro vieram do Empreendimento (não se editam aqui). */
    cidadeDoEmpreendimento: boolean;
    bairroDoEmpreendimento: boolean;
    /** Por que o seletor aparece; null quando o Empreendimento resolveu tudo. */
    aviso: string | null;
}

/** "São Benedito" e "sao benedito " são o mesmo nome. */
export const normalizarNome = (s: string | null | undefined) =>
    String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

const doTerrenoOuDaObra = (e: EnderecoDoEmpreendimento) => {
    const terreno = (e.terreno_city ?? '').trim();
    return terreno
        ? { cidade: terreno, bairro: e.terreno_neighborhood ?? null, uf: e.terreno_state ?? null }
        : { cidade: e.endereco_city ?? null, bairro: e.endereco_neighborhood ?? null, uf: e.endereco_state ?? null };
};

/**
 * A praça do estudo. `bairros` são os da praça resolvida (null enquanto não
 * lidos); com eles, resolve também o bairro.
 */
export function lugarDoMercado(
    empreendimento: EnderecoDoEmpreendimento | null,
    escolha: EscolhaDoEstudo,
    cidades: readonly Pick<OpuraMarketCity, 'id' | 'name' | 'state'>[],
    bairros: readonly Pick<OpuraMarketNeighborhood, 'id' | 'name'>[] | null,
): LugarDoMercado {
    const escolhida = cidades.find(c => c.id === escolha.market_city_id)?.id ?? null;
    const bairroEscolhido = (cidadeId: string | null) =>
        cidadeId && escolha.market_city_id === cidadeId && bairros?.some(b => b.id === escolha.market_neighborhood_id)
            ? escolha.market_neighborhood_id ?? null
            : null;

    if (!empreendimento) {
        return {
            cidadeId: escolhida, bairroId: bairroEscolhido(escolhida),
            cidadeDoEmpreendimento: false, bairroDoEmpreendimento: false,
            aviso: 'Estudo sem Empreendimento vinculado: escolha a praça e o bairro do Market.',
        };
    }

    const end = doTerrenoOuDaObra(empreendimento);
    const nome = normalizarNome(end.cidade);
    const uf = normalizarNome(end.uf);
    const cidade = nome
        ? cidades.find(c => normalizarNome(c.name) === nome && (!uf || !c.state || normalizarNome(c.state) === uf)) ?? null
        : null;
    if (!cidade) {
        return {
            cidadeId: escolhida, bairroId: bairroEscolhido(escolhida),
            cidadeDoEmpreendimento: false, bairroDoEmpreendimento: false,
            aviso: end.cidade
                ? `A cidade do Empreendimento "${empreendimento.nome}" (${end.cidade}) não é uma praça do Market: escolha a praça e o bairro.`
                : `O Empreendimento "${empreendimento.nome}" não tem cidade no endereço: preencha lá, ou escolha a praça e o bairro aqui.`,
        };
    }

    const nomeDoBairro = normalizarNome(end.bairro);
    const bairro = nomeDoBairro && bairros ? bairros.find(b => normalizarNome(b.name) === nomeDoBairro) ?? null : null;
    if (bairro) {
        return { cidadeId: cidade.id, bairroId: bairro.id, cidadeDoEmpreendimento: true, bairroDoEmpreendimento: true, aviso: null };
    }
    return {
        cidadeId: cidade.id, bairroId: bairroEscolhido(cidade.id),
        cidadeDoEmpreendimento: true, bairroDoEmpreendimento: false,
        aviso: bairros == null
            ? null
            : end.bairro
                ? `O bairro do Empreendimento (${end.bairro}) não está entre os bairros do Market em ${cidade.name}: escolha o bairro.`
                : `O Empreendimento "${empreendimento.nome}" não tem bairro no endereço: preencha lá, ou escolha o bairro aqui.`,
    };
}
