// utils/clientCategory.ts
// O que a categoria do cliente (`clients.category`) DIZ sobre ele — em um lugar só.
//
// POR QUE ISTO EXISTE: em 01/09/2026 foram criadas duas categorias novas,
// "Locação e Condominio" e "Síndico". O Portal do Cliente decidia tudo por
// comparação literal (`clientCategory === 'Locação'`) em 11 pontos, e uma
// categoria nova falha em TODOS eles de uma vez, calada:
//
//   - cai no dashboard genérico em vez do de Locação;
//   - perde o Financeiro de Locação — a tabela "Cobranças do Imóvel", que é
//     justamente onde a cota condominial aparece;
//   - não carrega os chamados no dashboard;
//   - e, sem preset, herda TODAS as abas: Diário de Obra, Visual e
//     Personalização num portal de locatário.
//
// Nada disso quebra a tela. Ela abre bonita mostrando a coisa errada — o
// defeito mais caro que este repositório coleciona.
//
// ⚠️ COMPARAÇÃO SEM ACENTO E SEM CAIXA, de propósito. A categoria é digitada
// pelo usuário no catálogo (`client_categories`) e a que existe hoje está
// gravada "Locação e Condominio", sem o acento em "Condomínio". Casar por
// string exata quebraria no dia em que alguém corrigir o acento — e quebraria
// em silêncio. O banco já faz assim: `fn_portal_get_contracts` recorta
// locação com `category ILIKE 'loca%'`.

import { CLIENT_PORTAL_TAB_IDS, type ClientPortalTabId } from './clientPortalTabs';

/** Sem acento, sem caixa, sem espaço nas pontas.
 *  `NFD` separa a letra do acento e a classe remove os combining marks
 *  (U+0300–U+036F) — coberto por `__tests__/clientCategory.test.ts`, que casa
 *  "Condominio" com "Condomínio" nos dois sentidos. */
const normalizar = (s?: string | null): string =>
    (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** 'Locação' e 'Locação e Condominio'. Mesmo recorte que a RPC de contratos. */
export const ehLocacao = (category?: string | null): boolean =>
    normalizar(category).startsWith('loca');

/** 'Condomínio', 'Locação e Condominio' e 'Síndico' — quem tem assunto de prédio. */
export const ehCondominio = (category?: string | null): boolean => {
    const n = normalizar(category);
    return n.includes('condomin') || n.includes('sindico');
};

/** O síndico é condômino com papel a mais; por ora vê o mesmo que o condômino. */
export const ehSindico = (category?: string | null): boolean =>
    normalizar(category).includes('sindico');

export const ehServicos = (category?: string | null): boolean =>
    normalizar(category).startsWith('servico');

export const ehVendas = (category?: string | null): boolean =>
    normalizar(category).startsWith('venda');

// ── Presets de abas do portal ────────────────────────────────────────────────
// Isto é FALLBACK: vale só quando `clients.portal_tabs` está vazio. Quem
// configurou as abas à mão manda, sempre.

// `unidade` (Dados da Unidade) entra nos dois: cliente de venda ou de locação
// TEM, por definição, um imóvel negociado — a aba é a ficha dele. Diferente de
// `condominio`, que fica fora do preset de propósito (nem todo locatário é
// condômino, e a decisão de 01/09 foi habilitar aquela à mão).
const VENDAS = ['dashboard', 'unidade', 'jornada', 'obra', 'visual', 'personalizacao',
                'diario', 'documentos', 'contratos', 'financeiro', 'suporte'];
const LOCACAO = ['dashboard', 'unidade', 'obra', 'financeiro', 'contratos', 'documentos', 'manutencao'];
const SERVICOS = ['dashboard', 'obra', 'cronograma-ff', 'financeiro', 'contratos', 'documentos'];
/** Só de condomínio: nada de obra, jornada ou personalização — o prédio está
 *  entregue. Contratos entra porque a convenção e o contrato de locação da
 *  unidade continuam sendo dele. */
const CONDOMINIO = ['dashboard', 'condominio', 'financeiro', 'documentos', 'manutencao'];

/**
 * Abas que este tipo de cliente vê quando ninguém configurou nada.
 * `undefined` = categoria desconhecida; quem chama decide o que fazer
 * (hoje o portal mostra todas, que é o comportamento antigo).
 *
 * A ORDEM DOS TESTES IMPORTA: "Locação e Condominio" satisfaz `ehLocacao` E
 * `ehCondominio`, e tem de cair no caso combinado, não no primeiro que passar.
 */
export function presetDeAbas(category?: string | null): string[] | undefined {
    if (!normalizar(category)) return undefined;
    // Síndico primeiro: ele é condômino, mas o rótulo é mais específico, e não
    // tem base de venda nem de locação por trás.
    if (ehSindico(category)) return CONDOMINIO;

    // BASE + ACRÉSCIMO, não uma cadeia de `if`s. A base é a natureza do
    // relacionamento (o que a pessoa comprou, alugou ou contratou); `condominio`
    // é acréscimo, porque ser condômino não substitui nada — soma.
    //
    // ⚠️ A cadeia antiga errava em "Venda e Condomínio": `ehCondominio` casava
    // antes de `ehVendas` e a pessoa caía no preset só de prédio, perdendo
    // `unidade`, `jornada`, `obra`, `contratos`, `visual`, `personalizacao`,
    // `diario` e `suporte` — a compra inteira. Eram 8 dos 15 condôminos da base
    // em 23/09/2026, todos com `portal_tabs` nulo (ou seja, no preset). O caso
    // irmão "Locação e Condominio" estava tratado à mão desde 01/09; a lição é
    // que tratar UM par à mão só adia o próximo.
    const base = ehLocacao(category) ? LOCACAO
        : ehServicos(category) ? SERVICOS
        : ehVendas(category) ? VENDAS
        : null;

    if (!base) return ehCondominio(category) ? CONDOMINIO : undefined;
    if (!ehCondominio(category)) return base;
    // `includes` porque uma base pode vir a ter a aba no futuro — acrescentar
    // duas vezes deixaria a aba repetida na barra do portal.
    return base.includes('condominio') ? base : [...base, 'condominio'];
}

/** Rótulo curto para o hero do portal. `null` = usar a saudação genérica. */
export function rotuloDaCategoria(category?: string | null): string | null {
    if (!normalizar(category)) return null;
    if (ehLocacao(category) || ehCondominio(category) || ehServicos(category)) {
        return (category || '').trim();
    }
    return null;
}

// ── Grupo da compra/locação no menu do portal ────────────────────────────────
// Pedido de 29/11/2026 (plano docs/planos/2026-11-29-portal-cliente-grupo-minha-compra.md):
// o cliente "Venda e Condomínio" via Financeiro e Manutenção soltos (os da compra)
// e outro Financeiro e outra Manutenção dentro do grupo Condomínio — mesmo nome,
// assuntos diferentes. As abas do NEGÓCIO (o que a pessoa comprou ou alugou)
// ganham um grupo próprio, como o do prédio. Só quando há condomínio: sem ele
// não há ambiguidade, e a lista simples continua.

/** As abas que são do negócio (compra/locação), não do prédio. */
export const ABAS_DO_NEGOCIO = ['contratos', 'financeiro', 'manutencao'] as const;

export type GrupoDoNegocio = { rotulo: 'Minha compra' | 'Minha locação'; abas: ClientPortalTabId[] };

/** `null` = sem grupo (menu como sempre foi). `abas` na ordem do menu, só as liberadas. */
export function grupoDoNegocio(category: string | null | undefined, liberadas: readonly string[]): GrupoDoNegocio | null {
    if (!liberadas.includes('condominio')) return null;
    const rotulo = ehLocacao(category) ? 'Minha locação' : ehVendas(category) ? 'Minha compra' : null;
    if (!rotulo) return null;
    const abas = CLIENT_PORTAL_TAB_IDS.filter(id =>
        (ABAS_DO_NEGOCIO as readonly string[]).includes(id) && liberadas.includes(id));
    return abas.length > 0 ? { rotulo, abas } : null;
}
