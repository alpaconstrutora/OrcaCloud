import { dividirNaBarra } from './barraDoCelular';

/**
 * Ids das abas do Portal do Cliente — fonte única, fora do componente, para que
 * a ajuda (utils/portalHelpDefaults.ts › PORTAL_SECTIONS.cliente) e o portal
 * (components/ClientArea.tsx › ALL_TABS) falem das mesmas seções (teste:
 * __tests__/portalHelpSections.test.ts). A ordem é a do menu do portal.
 */
export const CLIENT_PORTAL_TAB_IDS = [
  'dashboard', 'jornada', 'unidade', 'obra', 'cronograma-ff', 'visual', 'personalizacao',
  'diario', 'documentos', 'contratos', 'financeiro', 'suporte', 'manutencao', 'condominio',
] as const;
export type ClientPortalTabId = typeof CLIENT_PORTAL_TAB_IDS[number];

/**
 * As subseções da aba Condomínio (`client/CondominioTab.tsx › ABAS_CONDOMINIO`,
 * teste trava a igualdade). Para a AJUDA e o TOUR cada uma é uma seção própria
 * — `condominio.<id>` — com artigos e "como usar esta tela" dela.
 *
 * Por quê (14/10/2026): o mecanismo da ajuda só conhecia o 1º nível (aba), e o
 * Condomínio inteiro virou uma seção só — o usuário apontou, com print do menu,
 * que Dados gerais, Avisos, Documentos, Financeiro, Manutenção e Equipamentos
 * ficaram sem tour e sem ajuda próprios.
 */
// 'assembleias' entrou em 26/11/2026 (Task A8), entre Avisos e Documentos.
export const CONDOMINIO_SECOES = ['dados', 'avisos', 'assembleias', 'documentos', 'financeiro', 'manutencao', 'equipamentos'] as const;
export type CondominioSecao = typeof CONDOMINIO_SECOES[number];

/** Subseção salva que não existe mais cai em 'dados' — o mesmo que
 *  `CondominioTab › resolverAba` faz com a tela, para a ajuda não falar de
 *  uma seção diferente da que está aberta. */
export const secaoDoCondominio = (sub: string) =>
  `condominio.${(CONDOMINIO_SECOES as readonly string[]).includes(sub) ? sub : 'dados'}`;

/** Todas as seções da ajuda: abas + subseções do Condomínio logo depois dele. */
export const CLIENT_PORTAL_SECTION_IDS: string[] = CLIENT_PORTAL_TAB_IDS.flatMap(id =>
  id === 'condominio' ? [id, ...CONDOMINIO_SECOES.map(secaoDoCondominio)] : [id]);

/** Abas liberadas → seções da ajuda liberadas (o Condomínio leva as subseções). */
export function secoesLiberadas(abas: readonly string[]): string[] {
  return abas.includes('condominio') ? [...abas, ...CONDOMINIO_SECOES.map(secaoDoCondominio)] : [...abas];
}

/** Onde a pessoa está, no vocabulário da ajuda. */
export function secaoAtual(aba: string, subCondominio: string): string {
  return aba === 'condominio' ? secaoDoCondominio(subCondominio) : aba;
}

/** Seção da ajuda → aba + subseção, para a navegação do tour e do "Ir". */
export function destinoDaSecao(secao: string): { aba: string; sub: CondominioSecao | null } {
  const [aba, sub] = secao.split('.');
  return { aba, sub: sub && (CONDOMINIO_SECOES as readonly string[]).includes(sub) ? sub as CondominioSecao : null };
}

/**
 * Aba que o portal deve mostrar. A aba inicial era sempre `dashboard`, mesmo para
 * quem não a tem liberada (26/11/2026: o condômino com só `['condominio']` caía no
 * painel genérico "Acompanhamento de Obra"; 3 clientes reais estavam assim). Fora
 * das liberadas, vai para a primeira liberada. O administrador vê todas para
 * configurar, então não troca; sem nenhuma liberada, não inventa outra.
 */
export function abaVisivelDoPortal(atual: string, liberadas: readonly string[], ehAdmin: boolean): string {
  if (ehAdmin || liberadas.length === 0 || liberadas.includes(atual)) return atual;
  return liberadas[0];
}

/**
 * Ordem das abas no CELULAR (plano 2026-11-29-portal-cliente-celular, F1.1): o
 * que o cliente abre no dia a dia primeiro (início, boletos, prédio, obra,
 * documentos); o resto vai para "Mais". A ordem do menu do computador continua
 * a de `CLIENT_PORTAL_TAB_IDS`.
 */
export const ORDEM_DO_CELULAR_CLIENTE: readonly ClientPortalTabId[] = [
  'dashboard', 'financeiro', 'condominio', 'obra', 'documentos', 'contratos', 'manutencao', 'suporte',
  'unidade', 'jornada', 'cronograma-ff', 'diario', 'visual', 'personalizacao',
];

/** O grupo "Minha compra"/"Minha locação" (`grupoDoNegocio`) como UM item do celular. */
export const GRUPO_NEGOCIO = 'grupo-negocio' as const;
export type ItemDoCelularCliente = ClientPortalTabId | typeof GRUPO_NEGOCIO;

/**
 * Barra inferior × "Mais" do Portal do Cliente — a régua comum dos portais.
 *
 * `grupo` = as abas do grupo do negócio (vazio = sem grupo). Elas viram UM item,
 * no lugar do primeiro membro na ordem do celular — como o Condomínio, que é um
 * item só com as seções dentro. Até 02/12/2026 a barra listava as abas do grupo
 * soltas: com 5 abas ou menos não há "Mais", e o grupo sumia no celular
 * (plano 2026-12-02-portal-cliente-minha-compra-celular).
 */
export const abasDoCelularCliente = (habilitadas: readonly string[], grupo: readonly string[] = []) => {
  const doGrupo = (id: string) => grupo.includes(id) && habilitadas.includes(id);
  const primeiro = ORDEM_DO_CELULAR_CLIENTE.find(doGrupo);
  const ordem: ItemDoCelularCliente[] = ORDEM_DO_CELULAR_CLIENTE.flatMap((id): ItemDoCelularCliente[] =>
    id === primeiro ? [GRUPO_NEGOCIO] : doGrupo(id) ? [] : [id]);
  return dividirNaBarra(primeiro ? [...habilitadas, GRUPO_NEGOCIO] : habilitadas, ordem);
};

/** Rótulo da barra inferior — uma palavra que caiba em 1/5 de 390 px. O nome
 *  inteiro da aba segue no cabeçalho e na folha "Mais". Antes era o 1º termo do
 *  nome (`split(' ')[0]`), que dava "Minha" (Minha Jornada) e "Dados" (Dados da
 *  Unidade). */
export const ROTULO_CURTO_CLIENTE: Record<ClientPortalTabId, string> = {
  dashboard: 'Início', jornada: 'Jornada', unidade: 'Unidade', obra: 'Obra', 'cronograma-ff': 'Cronograma',
  visual: 'Visual', personalizacao: 'Personalizar', diario: 'Diário', documentos: 'Documentos', contratos: 'Contratos',
  financeiro: 'Financeiro', suporte: 'Suporte', manutencao: 'Manutenção', condominio: 'Condomínio',
};
