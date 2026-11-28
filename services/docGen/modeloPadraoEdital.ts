import { LAYOUT_PADRAO, type DocGenModelo, type DocGenModeloInsert, type DocTipTap, type LayoutModelo, type NoTipTap } from '../../types/docGen';

/**
 * Modelo PADRÃO do edital de convocação da assembleia (E3 de
 * docs/planos/2026-11-27-edital-assembleia-modelo.md) — o texto aprovado pelo
 * usuário no Claude Docs (27/11), com os campos entre colchetes trocados por:
 *
 *   • variáveis `assembleia.*` / `condominio.*` (E2, `catalogoCampos.ts`);
 *   • as tabelas `assembleia_pauta` e `assembleia_candidaturas` (E2, `tabelasDinamicas.ts`);
 *   • condições para o que pode faltar: CNPJ (condomínio novo, na instalação, costuma
 *     não ter) e o link da transmissão (assembleia só presencial);
 *   • campos livres para o que o sistema não sabe: quem convoca, em que qualidade,
 *     data e forma de entrega às unidades e o contato para dúvidas.
 *
 * ⚠️ Campo livre é BLOCO no motor (`campoLivre` em `components/oficios/editorExtensoes.ts`),
 * não cabe no meio de uma frase. Onde o texto aprovado tinha o colchete no meio
 * ("[convocante], na qualidade de [qualificação], convoca…"), a frase foi reescrita para
 * ficar inteira, com o campo numa linha própria logo acima, sob um rótulo.
 *
 * Sem o bloco `assinaturas`: o rascunho do edital da síndica nasce sem signatários (E1) e
 * o bloco de assinaturas sem signatário impede emitir. O fecho repete os campos livres
 * "convocante" e "qualificacao" (mesmo nome = mesmo texto nos dois lugares). Quem ligar
 * "Exige a assinatura eletrônica" no modelo insere o bloco de assinaturas pelo editor.
 *
 * Puro (sem React, sem Supabase): o teste monta o PDF dele com `contextoDeExemplo`.
 */

const texto = (t: string, negrito = false): NoTipTap => ({ type: 'text', text: t, ...(negrito ? { marks: [{ type: 'bold' }] } : {}) });
const v = (chave: string): NoTipTap => ({ type: 'variavel', attrs: { chave } });
const p = (content: NoTipTap[], textAlign?: 'left' | 'center' | 'right' | 'justify'): NoTipTap =>
    ({ type: 'paragraph', ...(textAlign ? { attrs: { textAlign } } : {}), ...(content.length ? { content } : {}) });
const h = (nivel: 1 | 2, content: NoTipTap[], textAlign?: 'center'): NoTipTap =>
    ({ type: 'heading', attrs: { level: nivel, ...(textAlign ? { textAlign } : {}) }, content });
const lista = (itens: NoTipTap[][]): NoTipTap =>
    ({ type: 'bulletList', content: itens.map(blocos => ({ type: 'listItem', content: blocos })) });
const campo = (nome: string, rotulo: string): NoTipTap => ({ type: 'campoLivre', attrs: { nome, rotulo } });
const se = (expressao: string, content: NoTipTap[]): NoTipTap => ({ type: 'condicional', attrs: { expressao }, content });
const tabela = (fonte: string, rotulo: string): NoTipTap => ({ type: 'tabelaDinamica', attrs: { fonte, rotulo } });
const linha = (rotulo: string, valor: NoTipTap[]): NoTipTap => ({
    type: 'tableRow',
    content: [
        { type: 'tableHeader', content: [p([texto(rotulo)])] },
        { type: 'tableCell', content: [p(valor)] },
    ],
});

/** Campos livres do edital — o que cada documento redige (o fecho repete os dois primeiros). */
export const CAMPOS_LIVRES_EDITAL = {
    convocante: 'Convocante (nome de quem convoca)',
    qualificacao: 'Na qualidade de (incorporadora, síndico(a) ou condôminos com 1/4 das frações ideais)',
    entrega: 'Data e forma de entrega do edital às unidades',
    contato: 'Telefone e e-mail para dúvidas e acesso ao portal',
} as const;

export const CONTEUDO_PADRAO_EDITAL: DocTipTap = {
    type: 'doc',
    content: [
        h(1, [texto('Edital de convocação')], 'center'),
        // Documento numerado: o número (ED-nnnn/ano) sai impresso — no rascunho/prévia vem o
        // marcador do rascunho (previa.ts), na emissão o número reservado pelo banco.
        p([texto('Edital nº ', true), v('documento.numero')], 'center'),
        p([v('assembleia.tipo'), texto(' — '), v('assembleia.titulo')], 'center'),

        p([texto('Condomínio: ', true), v('condominio.nome')]),
        se('condominio.cnpj preenchido', [p([texto('CNPJ: ', true), v('condominio.cnpj')])]),
        p([texto('Endereço: ', true), v('condominio.endereco'), texto(' · '), texto('Cidade/UF: ', true), v('condominio.cidade_uf')]),

        p([texto('Convocante:', true)]),
        campo('convocante', CAMPOS_LIVRES_EDITAL.convocante),
        p([texto('Na qualidade de:', true)]),
        campo('qualificacao', CAMPOS_LIVRES_EDITAL.qualificacao),
        p([
            texto('Pelo presente edital, o convocante acima identificado, na qualidade indicada, convoca todos os proprietários das unidades autônomas do '),
            v('condominio.nome'), texto(' para a '), v('assembleia.tipo'), texto(' — '), v('assembleia.titulo'), texto(', nas condições abaixo.'),
        ], 'justify'),

        h(2, [texto('1. Data, horário, local e forma')]),
        p([v('assembleia.forma')], 'justify'),
        {
            type: 'table',
            content: [
                linha('1ª convocação', [v('assembleia.primeira_convocacao'), texto(' (horário de Brasília)')]),
                linha('2ª convocação', [v('assembleia.segunda_convocacao'), texto(' (horário de Brasília)')]),
                linha('Local', [v('assembleia.local')]),
            ],
        },
        se('assembleia.link preenchido', [p([texto('Transmissão: ', true), v('assembleia.link')])]),
        p([v('assembleia.regra_instalacao')], 'justify'),

        h(2, [texto('2. Ordem do dia')]),
        p([texto('Cada decisão é um item votado em separado, com o quórum indicado. A abertura e as apresentações são informativas, sem votação.')], 'justify'),
        p([texto('Informativo (sem votação)', true)]),
        lista([
            [p([texto('Abertura, escolha do presidente e do secretário da mesa.')])],
            [p([texto('Apresentação das informações gerais do empreendimento e da situação jurídica e registral do condomínio.')])],
            [p([texto('Apresentação da minuta de convenção e do regimento interno e início da coleta de assinaturas. A convenção vale quando assinada pelos titulares de, no mínimo, 2/3 das frações ideais (CC art. 1.333).')])],
        ]),
        p([texto('Itens com votação', true)]),
        tabela('assembleia_pauta', 'Pauta da assembleia (ordem do dia)'),

        h(2, [texto('3. Candidaturas')]),
        p([texto('Os candidatos e chapas abaixo são as opções de voto, no portal e na reunião.')]),
        tabela('assembleia_candidaturas', 'Candidaturas da assembleia'),
        p([texto('Cada candidato poderá apresentar suas propostas na reunião, antes da votação presencial.')]),

        h(2, [texto('4. Participação e direito de voto')]),
        p([texto('Vota o proprietário da unidade, pessoalmente ou por procurador. O peso do voto é a fração ideal da unidade (CC art. 1.352, parágrafo único).')], 'justify'),
        lista([
            [p([texto('Na reunião: ', true), texto('documento oficial com foto e, quando o nome não constar do cadastro do condomínio, comprovação da titularidade.')])],
            [p([texto('Por procurador: ', true), texto('procuração assinada pelo proprietário, entregue à mesa no credenciamento.')])],
            [p([texto('Adimplência: ', true), v('assembleia.regra_impedimento')])],
        ]),

        h(2, [texto('5. Voto pelo Portal do Cliente')]),
        p([v('assembleia.instrucoes_voto')], 'justify'),

        h(2, [texto('6. Disposições gerais')]),
        lista([
            [
                p([texto('Este edital foi entregue a todas as unidades na data e pela forma indicadas a seguir, e publicado no mural do Portal do Cliente (CC art. 1.354):')]),
                campo('entrega', CAMPOS_LIVRES_EDITAL.entrega),
            ],
            [p([texto('As deliberações serão registradas em ata, com a presença, o resultado de cada item, os eleitos e os mandatos, assinada pelo presidente e pelo secretário e disponibilizada no Portal do Cliente.')])],
            [p([texto('Assuntos fora da ordem do dia só poderão ser tratados em caráter informativo, sem deliberação.')])],
        ]),

        p([v('condominio.cidade_uf'), texto(', '), v('assembleia.data_emissao'), texto('.')], 'right'),
        campo('convocante', CAMPOS_LIVRES_EDITAL.convocante),
        campo('qualificacao', CAMPOS_LIVRES_EDITAL.qualificacao),

        p([texto('Dúvidas e acesso ao portal:', true)]),
        campo('contato', CAMPOS_LIVRES_EDITAL.contato),
        // Parágrafo vazio no fim: sem ele não há onde digitar depois do último bloco fixo.
        p([]),
    ],
};

/**
 * Variáveis que impedem emitir quando vazias. As datas, o título e o nome são o mínimo de
 * um edital válido (CC 1.354: todos convocados para data e hora certas).
 */
export const CAMPOS_OBRIGATORIOS_EDITAL = [
    'assembleia.titulo', 'assembleia.primeira_convocacao', 'assembleia.segunda_convocacao', 'condominio.nome',
];

export const NOME_MODELO_PADRAO_EDITAL = 'Edital de assembleia';
/** Nome do modelo criado do padrão quando já há um ativo (fica em rascunho, ao lado do que está em uso). */
export const NOME_OUTRO_MODELO_PADRAO_EDITAL = 'Edital de assembleia (padrão)';

/**
 * Layout do edital — decisão do usuário (28/11): "O condomínio". O cabeçalho é do
 * CONDOMÍNIO (nome e endereço completo), sem a logo nem os dados da organização
 * operadora; o rodapé não leva `empresa.*` (organização de condomínio costuma não ter
 * endereço, telefone, e-mail nem CNPJ cadastrados — sairiam como [[…]]), só a
 * numeração de página (e o QR de validação, que o motor põe no fim do corpo).
 */
export const LAYOUT_EDITAL: LayoutModelo = {
    ...LAYOUT_PADRAO,
    margens: { ...LAYOUT_PADRAO.margens },
    cabecalho: { mostrar: true, logo: 'nenhuma', texto: '{{condominio.nome}}\n{{condominio.endereco_completo}}', alinhamento: 'center' },
    rodape: { mostrar: true, texto: '', alinhamento: 'left', paginacao: true },
};

/**
 * O modelo que "Criar a partir do padrão" grava. Categoria do GED: `juridico` (aba
 * "Contratos") — das cinco que um documento gerado aceita (`CATEGORIAS_GED`), é a de
 * documento formal/jurídico; o arquivo do edital vai para a pasta
 * `Condomínios/<condomínio>/Editais/<ano>` (E4). Sem aprovação nem assinatura por padrão.
 * `nome`: o padrão; com um ativo já existente, quem chama passa `NOME_OUTRO_MODELO_PADRAO_EDITAL`.
 */
export function modeloPadraoDoEdital(status: DocGenModelo['status'], nome: string = NOME_MODELO_PADRAO_EDITAL): Omit<DocGenModeloInsert, 'organization_id'> {
    return {
        nome,
        descricao: 'Edital de convocação da assembleia do condomínio, preenchido pela assembleia.',
        tipo_documental: 'EDITAL_ASSEMBLEIA',
        categoria_ged: 'juridico',
        department_id: null,
        status,
        conteudo: CONTEUDO_PADRAO_EDITAL,
        layout: LAYOUT_EDITAL,
        campos_obrigatorios: CAMPOS_OBRIGATORIOS_EDITAL,
        signatario_member_id: null,
        responsavel_email: null,
        exige_aprovacao: false,
        exige_assinatura: false,
    };
}

/**
 * O modelo que o edital usa — o MESMO critério do banco (`sindico_portal_edital_contexto`
 * e o criar da E1): o ativo do tipo edital alterado por último (`updated_at DESC, id`).
 */
export function modeloAtivoDoEdital(modelos: DocGenModelo[]): DocGenModelo | null {
    const ativos = modelos.filter(m => m.tipo_documental === 'EDITAL_ASSEMBLEIA' && m.status === 'ativo');
    ativos.sort((a, b) => (a.updated_at !== b.updated_at ? (a.updated_at < b.updated_at ? 1 : -1) : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    return ativos[0] ?? null;
}
