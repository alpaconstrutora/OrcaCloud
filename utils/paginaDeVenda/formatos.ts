/**
 * PÁGINA DE VENDA — o catálogo de formatos (docs/planos/2026-12-15-pagina-de-venda.md).
 *
 * Cada empreendimento tem no máximo uma página de venda, num destes formatos. Formato novo = uma entrada aqui + o seu
 * editor + a sua cena. O `id` é o que fica gravado em `empreendimentos.pagina_de_venda.formato`.
 */

export type FormatoDaPagina = 'FACHADA_QUE_ACENDE' | 'GIRO_VISTAS';

export interface FormatoDoCatalogo {
    id: FormatoDaPagina;
    nome: string;
    descricao: string;
    /** O que o gestor precisa ter em mãos para configurar. */
    precisa: string[];
}

export const FORMATOS: readonly FormatoDoCatalogo[] = [
    {
        id: 'FACHADA_QUE_ACENDE',
        nome: 'Fachada que acende',
        descricao: 'A fachada abre de dia; ao rolar a página a noite cai e os apartamentos escolhidos acendem um a um, cada um com o seu cartão (situação, área, quartos, vagas, planta e valor).',
        precisa: [
            'Render da fachada à noite com os apartamentos apagados',
            'O mesmo render à noite com os apartamentos acesos',
            'O mesmo render de dia (opcional)',
        ],
    },
    {
        id: 'GIRO_VISTAS',
        nome: 'Prédio que gira — vistas',
        descricao: 'O prédio em tela grande, de vários ângulos, com os apartamentos pintados pela situação; ao lado a lista com filtros (situação, tipologia, quartos) e a ficha de cada unidade (planta, área e valor). Escolher na lista gira até uma vista em que ela aparece.',
        precisa: [
            'De 2 a 8 renders do prédio, de ângulos diferentes',
            'Em cada um, a fachada marcada: torre, andares e apartamentos por andar',
        ],
    },
];

export function formatoDoCatalogo(id: unknown): FormatoDoCatalogo | null {
    return FORMATOS.find(f => f.id === id) ?? null;
}
