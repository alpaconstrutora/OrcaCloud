// services/condominioAssembleiaService.ts
// Assembleias do condomínio — o lado do GESTOR (app).
// Plano: docs/planos/2026-11-25-condominio-assembleias-votacoes.md (R1–R10, Task A4).
//
// Onde mora cada coisa:
//   • Rascunho e pauta se editam pela TABELA (RLS do conjunto de orgs). O app só
//     tem privilégio de gravar 7 colunas de condominio_assembleias (A2, decisão 1);
//     status, retrato, quórum, ata, org e autoria são do banco.
//   • Toda transição (convocar, cancelar, presença, instalar, voto presencial,
//     encerrar, ata, marcar impedida — A10) é RPC SECURITY DEFINER: a regra (estado, R3, R6–R9) está no
//     banco, não aqui. Este arquivo só chama e traduz o erro.
//   • `OperacoesAssembleia` é a porta da tela (lista, gaveta de rascunho e condução).
//     A fase B (síndico pelo Portal do Síndico, `operacoesDoSindico` em
//     sindicoPortalService) implementa a MESMA interface com as RPCs dele — a tela
//     não sabe quem conduz. Por isso o que a tela lia/subia por fora (unidades sem
//     fração, leituras do aviso, upload e abertura de documento — B2) também é `ops`.
//
// Organização: não se grava organization_id — o gatilho do banco põe
// fn_org_do_condominio(empreendimento) (REGRA #5 no banco). O upload de documento do
// gestor usa orgDoCondominio(empreendimento), o espelho no TS.

import { supabase } from '../lib/supabase';
import { condominioComunicacaoService } from './condominioComunicacaoService';
import { orgDoCondominio } from '../utils/orgDoCondominio';
import type { EditalDaAssembleia, ValorDoCampo } from './docGen/editalDaAssembleia';

// ─── tipos (colunas/JSON das A1–A3 em camelCase) ─────────────────────────────

export type StatusAssembleia = 'RASCUNHO' | 'CONVOCADA' | 'INSTALADA' | 'ENCERRADA' | 'CANCELADA';
export type TipoAssembleia = 'AGO' | 'AGE';
export type TipoItem = 'APROVACAO' | 'ESCOLHA';
export type Quorum = 'MAIORIA_PRESENTES' | 'MAIORIA_ABSOLUTA' | 'DOIS_TERCOS' | 'UNANIMIDADE';
export type ResultadoItem = 'APROVADO' | 'REJEITADO' | 'QUORUM_NAO_ATINGIDO' | 'SEM_DECISAO';
export type PresencaAssembleia = 'PRESENCIAL' | 'PROCURADOR';
export type OrigemVoto = 'PORTAL' | 'PRESENCIAL';
export type PapelCondutor = 'GESTOR' | 'SINDICO';
/** APROVACAO: SIM | NAO | ABSTENCAO. ESCOLHA: uma das `opcoes` do item ou ABSTENCAO. */
export type OpcaoVoto = string;

/**
 * De onde vem o impedimento (A10): MANUAL = o gestor marcou à mão, com motivo livre (vale
 * sobre a regra); AUTOMATICA = cota vencida e não paga (R3).
 */
export type OrigemImpedimento = 'MANUAL' | 'AUTOMATICA';

/** Unidade impedida AGORA. AUTOMATICA: motivo = 'Cota de MM/AAAA vencida em DD/MM/AAAA'. */
export interface ImpedimentoUnidade {
    unitId: string;
    motivo: string;
    origem: OrigemImpedimento;
}

/** Impedida gravada no instante de Instalar (quorum_instalacao.impedidas). */
export interface ImpedidaNaInstalacao {
    unitId: string;
    rotulo: string | null;
    motivo: string;
    origem: OrigemImpedimento;
}

/** condominio_assembleias.quorum_instalacao — gravado em Instalar e nunca refeito (R6). */
export interface QuorumInstalacao {
    convocacao: 1 | 2;
    total: number;
    presentesFracao: number;
    presentesUnidades: number;
    impedidas: ImpedidaNaInstalacao[];
    em: string;
    /**
     * A10: o condomínio tinha cota cobrada pelo app na instalação? false = a regra automática
     * não tinha o que conferir e as impedidas foram indicadas pelo gestor (a ata diz isso).
     * null = não gravado.
     */
    cotasConferidas: boolean | null;
}

export interface Assembleia {
    id: string;
    organizationId: string;
    empreendimentoId: string;
    tipo: TipoAssembleia;
    titulo: string;
    local: string | null;
    linkTransmissao: string | null;
    /** timestamptz (ISO). Nulas no rascunho; Convocar exige as duas. */
    primeiraConvocacaoEm: string | null;
    segundaConvocacaoEm: string | null;
    status: StatusAssembleia;
    convocadaEm: string | null;
    avisoId: string | null;
    editalEntregueEm: string | null;
    instaladaEm: string | null;
    instaladaConvocacao: 1 | 2 | null;
    quorumInstalacao: QuorumInstalacao | null;
    presidenteNome: string | null;
    secretarioNome: string | null;
    observacaoGeral: string | null;
    encerradaEm: string | null;
    /** Gravado ao encerrar; a ata sai daqui. */
    retrato: Retrato | null;
    ataDocumentoId: string | null;
    /**
     * E4: o PDF do edital emitido publicado nos documentos do condomínio (categoria EDITAL)
     * — "Baixar edital" abre este. Só as RPCs de vincular gravam. Opcional: linha lida de
     * antes da migration do edital.
     */
    editalDocumentoId?: string | null;
    canceladaEm: string | null;
    motivoCancelamento: string | null;
    createdBy: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface ItemAssembleia {
    id: string;
    assembleiaId: string;
    ordem: number;
    titulo: string;
    descricao: string | null;
    tipo: TipoItem;
    /** Só ESCOLHA (≥ 2, sem repetição, sem Abstenção). APROVACAO: null. */
    opcoes: string[] | null;
    quorum: Quorum;
    /** Assunto comum escolhido ao criar (sugere o quórum — A5). */
    assunto: string | null;
    deliberacao: string | null;
}

export interface UnidadeNaAssembleia {
    id: string;
    assembleiaId: string;
    unitId: string;
    /** Fração ideal CONGELADA na convocação (R1). */
    fracao: number;
    unidadeRotulo: string | null;
    proprietarioNome: string | null;
    presenca: PresencaAssembleia | null;
    procuradorNome: string | null;
    procuracaoDocumentoId: string | null;
    presencaEm: string | null;
    /** null até Instalar. */
    impedidaNaInstalacao: boolean | null;
    /** A10: motivo do impedimento marcado à mão (null = sem marca). */
    impedimentoManual: string | null;
    impedimentoManualEm: string | null;
}

export interface VotoAssembleia {
    id: string;
    assembleiaId: string;
    itemId: string;
    unitId: string;
    opcao: OpcaoVoto;
    origem: OrigemVoto;
    /** Quem votou pelo portal. */
    clientId: string | null;
    /** Quem lançou o voto presencial. */
    lancadoPor: string | null;
    votadoEm: string;
}

/** Soma de uma opção: fração (numeric exato no banco) e nº de unidades. */
export interface SomaOpcao {
    fracao: number;
    unidades: number;
}

export interface ApuracaoItem {
    itemId: string;
    ordem: number;
    titulo: string;
    tipo: TipoItem;
    quorum: Quorum;
    porOpcao: Record<OpcaoVoto, SomaOpcao>;
    resultado: ResultadoItem;
    /** Só ESCOLHA com vencedora única; senão null. */
    vencedora: string | null;
}

/** fn_assembleia_apurar. total = soma das frações de TODAS as unidades (R8). */
export interface Apuracao {
    total: number;
    presentesFracao: number;
    presentesUnidades: number;
    itens: ApuracaoItem[];
}

/** Quem agiu (evento INSTALADA): nome de profiles (gestor) ou clients (síndico). */
export interface AutorAssembleia {
    id: string | null;
    papel: PapelCondutor;
    em: string;
    nome: string | null;
}

export interface RetratoCabecalho {
    assembleiaId: string;
    empreendimentoId: string;
    condominio: string | null;
    condominioCnpj: string | null;
    tipo: TipoAssembleia;
    titulo: string;
    local: string | null;
    linkTransmissao: string | null;
    primeiraConvocacaoEm: string | null;
    segundaConvocacaoEm: string | null;
    convocadaEm: string | null;
    editalEntregueEm: string | null;
    instaladaEm: string | null;
    convocacao: 1 | 2 | null;
    presidente: string | null;
    secretario: string | null;
    instaladaPor: AutorAssembleia | null;
    /** Mesmo autor de instaladaPor, com `em` = edital_entregue_em. */
    editalConfirmadoPor: AutorAssembleia | null;
    quorumInstalacao: QuorumInstalacao | null;
    observacaoGeral: string | null;
    encerradaEm: string;
    encerradaPor: string | null;
    encerradaPorPapel: PapelCondutor;
}

export interface RetratoUnidade {
    unitId: string;
    rotulo: string | null;
    proprietario: string | null;
    fracao: number;
    presenca: PresencaAssembleia | null;
    procurador: string | null;
    procuracaoDocumentoId: string | null;
    presencaEm: string | null;
    votouPeloPortal: boolean;
    impedidaNaInstalacao: boolean | null;
}

export interface RetratoVoto {
    itemId: string;
    unitId: string;
    opcao: OpcaoVoto;
    origem: OrigemVoto;
    votadoEm: string;
    clientId: string | null;
    lancadoPor: string | null;
}

/** condominio_assembleias.retrato = apuração + cabeçalho + presença + votos (A2, _assembleia_encerrar). */
export interface Retrato extends Apuracao {
    cabecalho: RetratoCabecalho;
    /** { id do item: deliberação } — só os itens que têm texto. */
    deliberacoes: Record<string, string>;
    unidades: RetratoUnidade[];
    votos: RetratoVoto[];
    impedidasNaInstalacao: ImpedidaNaInstalacao[];
}

/** Voto que existia antes do lançado (para o histórico e a confirmação R7). */
export interface VotoAnterior {
    opcao: OpcaoVoto;
    origem: OrigemVoto;
    votadoEm: string;
    clientId: string | null;
    lancadoPor: string | null;
}

export interface ResultadoConvocar {
    /** Unidades que entraram (com fração ideal). */
    unidades: number;
    /** Rótulos das que ficaram fora por falta de fração (R1). */
    fora: string[];
    avisoId: string;
}

export interface ResultadoCancelar {
    status: 'CANCELADA';
    avisoId: string;
}

export interface ResultadoPresenca {
    unitId: string;
    presenca: PresencaAssembleia | null;
    procurador: string | null;
    procuracaoDocumentoId: string | null;
}

export interface ResultadoVotoLancado {
    votoId: string;
    itemId: string;
    unitId: string;
    opcao: OpcaoVoto;
    origem: 'PRESENCIAL';
    anterior: VotoAnterior | null;
}

/** A10: resultado de marcar (motivo) / desmarcar (null) a unidade impedida. */
export interface ResultadoMarcarImpedida {
    unitId: string;
    motivo: string | null;
    em: string | null;
}

export interface DadosInstalacao {
    convocacao: 1 | 2;
    presidente: string;
    secretario: string;
    /** "Confirmo que o edital foi entregue a todas as unidades" (R4). */
    editalEntregue: boolean;
}

export interface AssembleiaCarregada {
    assembleia: Assembleia;
    itens: ItemAssembleia[];
    unidades: UnidadeNaAssembleia[];
    votos: VotoAssembleia[];
}

/**
 * Documento que a tela da assembleia sobe (B2): a ata (ATA, visível no portal) e a
 * procuração (OUTRO, NUNCA visível no portal — a tela fixa isso). O gestor grava em
 * condominio_documentos pela RLS; o síndico, pela Edge Function sindico-portal-documentos.
 */
export interface DocumentoDaAssembleia {
    categoria: 'ATA' | 'OUTRO';
    titulo: string;
    visivelPortal: boolean;
}

/**
 * A porta da tela da assembleia: lista, gaveta de rascunho e condução. O gestor
 * implementa com a tabela (RLS) e as RPCs condominio_assembleia_*; a fase B (síndico)
 * implementa a mesma interface com as RPCs da porta dele (sindico_portal_assembleia_*).
 */
export interface OperacoesAssembleia {
    // ── lista e rascunho (AssembleiasTab, AssembleiaSheet, PainelAssembleiasDoSindico) ──
    listar(empreendimentoId: string): Promise<Assembleia[]>;
    /** Cria (sem id) ou atualiza o RASCUNHO. */
    salvarRascunho(dados: DadosRascunho): Promise<Assembleia>;
    /** Reescreve a pauta na ordem da lista. Só em RASCUNHO. */
    salvarItens(id: string, itens: ItemRascunho[]): Promise<ItemAssembleia[]>;
    excluirRascunho(id: string): Promise<void>;

    // ── o que a tela da assembleia lia ou subia por fora (B2) ──
    /** Rótulos ("Torre — Unidade") das unidades do condomínio SEM fração ideal (R1): ficam fora ao convocar. */
    unidadesFora(id: string): Promise<string[]>;
    /** Quantas pessoas leram o aviso da convocação (0 sem aviso). Só informação (R4). */
    leiturasDoAviso(id: string): Promise<number>;
    /** Sobe o arquivo aos documentos do condomínio da assembleia. */
    enviarDocumento(id: string, arquivo: File, documento: DocumentoDaAssembleia): Promise<{ documentoId: string }>;
    /** Endereço (assinado) para abrir AGORA um documento do condomínio da assembleia. */
    abrirDocumento(id: string, documentoId: string): Promise<string>;

    // ── condução ──
    convocar(id: string, corpoAviso: string): Promise<ResultadoConvocar>;
    cancelar(id: string, motivo: string, corpoAviso: string): Promise<ResultadoCancelar>;
    /** `presenca` null remove a presença (recusado se a unidade já votou na sala). */
    registrarPresenca(id: string, unitId: string, presenca: PresencaAssembleia | null,
                      procurador?: string | null, procuracaoId?: string | null): Promise<ResultadoPresenca>;
    instalar(id: string, dados: DadosInstalacao): Promise<QuorumInstalacao>;
    lancarVoto(itemId: string, unitId: string, opcao: OpcaoVoto): Promise<ResultadoVotoLancado>;
    /** `deliberacoes` = { id do item: texto }; item fora do objeto fica como está. */
    encerrar(id: string, deliberacoes: Record<string, string | null>, observacao: string | null): Promise<Retrato>;
    vincularAta(id: string, documentoId: string): Promise<{ ataDocumentoId: string }>;
    apuracao(id: string): Promise<Apuracao>;
    /** Unidades impedidas AGORA (R3) — a tela de presença mostra o motivo e a origem. */
    impedimentos(id: string): Promise<ImpedimentoUnidade[]>;
    /**
     * A10: marca a unidade como impedida (motivo obrigatório) ou desmarca (`motivo` null).
     * Só CONVOCADA/INSTALADA; impede presença e voto daqui em diante (voto já dado vale).
     */
    marcarImpedida(id: string, unitId: string, motivo: string | null): Promise<ResultadoMarcarImpedida>;
    /** A10: o condomínio tem cota cobrada pelo app? false = a tela avisa (a inadimplência não é conferida). */
    cotasConferidas(id: string): Promise<boolean>;
    carregar(id: string): Promise<AssembleiaCarregada>;

    // ── edital numerado (E4, docs/planos/2026-11-27-edital-assembleia-modelo.md) ──
    // Opcionais: o gestor implementa todos (operacoesDoGestor); o síndico (E5, operacoesDoSindico)
    // implementa edital, gravarDadosDoEdital e emitirEdital — aprovação, exclusão e cancelamento
    // são da administradora, no app. Sem eles, a
    // tela não mostra a caixa "Dados do edital" nem desliga o Convocar — o banco recusa
    // convocar sem edital emitido e publicado (sem_edital / edital_nao_publicado).
    /** A situação do edital, os campos livres (com as sugestões do app) e as pendências. */
    edital?(id: string): Promise<EditalDaAssembleia>;
    /**
     * Grava os campos livres da caixa no rascunho (cria o rascunho do modelo ativo se faltar).
     * `versaoLida` = a versão que a tela mostrou (null = não havia rascunho): outra gravação no
     * meio → recusa (edital_versao_desatualizada). Valor = texto simples (caixa do gestor) ou o
     * documento do editor limitado (caixa do portal, E5). Só o campo que mudou é gravado.
     */
    gravarDadosDoEdital?(id: string, valores: Record<string, ValorDoCampo>, versaoLida: number | null): Promise<EditalDaAssembleia>;
    /**
     * Emite (número), arquiva no GED, publica nos documentos do condomínio e liga à assembleia.
     * Refaz só o que falta. `versaoLida` = a versão do rascunho que a tela mostrou (ou a devolvida
     * por gravarDadosDoEdital): mudou no meio (síndica, pauta) → recusa (edital_versao_desatualizada).
     */
    emitirEdital?(id: string, versaoLida: number | null): Promise<EditalDaAssembleia>;
    /** Exclui o rascunho do edital (sem número; fora de aprovação). */
    excluirRascunhoDoEdital?(id: string): Promise<EditalDaAssembleia>;
    /** Só o gestor (a alçada é da organização): o modelo exige aprovação. */
    enviarEditalParaAprovacao?(id: string): Promise<EditalDaAssembleia>;
    retirarEditalDaAprovacao?(id: string): Promise<EditalDaAssembleia>;
    /** Cancela o edital emitido (assembleia em rascunho): para mudar, cancela e emite outro. */
    cancelarEdital?(id: string, motivo: string): Promise<EditalDaAssembleia>;
}

// ─── tradução de erro ────────────────────────────────────────────────────────

export interface ErroDoBanco {
    code?: string;
    hint?: string;
    details?: string;
    message: string;
}

/** Erro já traduzido; guarda code/hint/details para a tela decidir (ex.: hint 'estado'). */
export class ErroAssembleia extends Error {
    code?: string;
    hint?: string;
    details?: string;
    constructor(e: ErroDoBanco) {
        super(traduzirErroAssembleia(e));
        this.name = 'ErroAssembleia';
        this.code = e.code;
        this.hint = e.hint;
        this.details = e.details;
    }
}

/** Uma frase por HINT levantado nas migrations A1–A3, B1 e do edital (E1) — conferido por grep no teste. */
const FRASE_DO_HINT: Record<string, string> = {
    antes_do_horario: 'Ainda não chegou o horário desta convocação.',
    assembleia_travada: 'Esta assembleia não aceita mais mudanças neste estado.',
    convocacao_invalida: 'Escolha em qual convocação a assembleia se instala: 1ª ou 2ª.',
    deliberacoes_invalidas: 'As deliberações enviadas não estão no formato esperado.',
    documento_invalido: 'A ata tem de ser um documento da categoria Ata deste condomínio.',
    edital_nao_confirmado: 'Confirme que o edital foi entregue a todas as unidades.',
    estado: 'Esta ação não vale no estado atual da assembleia.',
    item_fora: 'Há deliberação para um item que não é desta assembleia.',
    nao_encontrada: 'Assembleia ou item da pauta não encontrado.',
    opcao_invalida: 'Opção de voto inválida para este item.',
    papel_invalido: 'Papel inválido para conduzir a assembleia.',
    presenca_invalida: 'Presença inválida: escolha na sala ou por procurador.',
    primeira_no_passado: 'A 1ª convocação tem de ser marcada para o futuro.',
    procuracao_invalida: 'Presença por procurador exige o nome do procurador e a procuração anexada aos documentos do condomínio.',
    sem_corpo: 'O texto do aviso de convocação é obrigatório.',
    sem_datas: 'Informe a data e a hora da 1ª e da 2ª convocação antes de convocar.',
    sem_itens: 'A pauta precisa de pelo menos 1 item para convocar.',
    sem_mesa: 'Informe o presidente e o secretário da mesa.',
    sem_motivo: 'Informe o motivo.',
    motivo_longo: 'O motivo do impedimento pode ter até 200 caracteres.',
    sem_presenca: 'Registre a presença da unidade antes de lançar o voto presencial.',
    sem_quorum_primeira: 'Presentes não somam metade das frações: só é possível instalar em 2ª convocação.',
    sem_unidades: 'Nenhuma unidade deste condomínio tem fração ideal: preencha as frações antes de convocar.',
    tem_voto_presencial: 'Esta unidade já tem voto lançado na sala: a presença dela não pode ser removida.',
    unidade_fora: 'Esta unidade não participa da assembleia.',
    unidade_impedida: 'Unidade impedida de votar.',
    sem_direito_de_voto: 'Só o proprietário da unidade, com login próprio, pode votar.',
    // Fase B (B1) — a porta do síndico e a pauta gravada por ela.
    itens_invalidos: 'A pauta não está no formato esperado: envie a lista de itens.',
    sindico_sem_sessao: 'Para conduzir a assembleia, entre no Portal do Síndico com seu e-mail e senha.',
    sindico_sem_acesso: 'Acesso de síndico não reconhecido: o link expirou ou o mandato não está vigente. Fale com a administradora.',
    sindico_fora_do_mandato: 'Este condomínio não está no seu mandato de síndico.',
    // Edital como documento numerado (E1, 27/11/2026 — aplicar_20271127960000_edital_assembleia.sql).
    sem_edital: 'Emita o edital da assembleia antes de convocar.',
    edital_nao_publicado: 'Publique o PDF do edital emitido antes de convocar.',
    sem_modelo: 'A administradora ainda não tem um modelo de edital ativo: crie o modelo do edital antes.',
    edital_exige_aprovacao: 'O modelo de edital exige aprovação da administradora antes da emissão.',
    edital_em_aprovacao: 'O edital está em aprovação na administradora: aguarde a decisão para emitir ou alterar.',
    edital_invalido: 'O edital nasce como rascunho da assembleia, na organização que opera o condomínio.',
    edital_documento_invalido: 'O documento publicado tem de ser o PDF do edital emitido desta assembleia.',
    edital_de_assembleia_convocada: 'Este é o edital de uma assembleia já convocada: ele não se cancela. Para desfazer a convocação, cancele a assembleia.',
    // E1b (28/11) — sindico_portal_edital_salvar (os campos livres do rascunho, caixa "Dados do edital").
    edital_nao_editavel: 'O edital não está mais em rascunho (foi emitido ou cancelado): o texto dele não muda. Recarregue a tela.',
    edital_conteudo_invalido: 'Os dados do edital não vieram no formato esperado: confira os campos e tente de novo.',
    edital_impede_mudar_predio: 'Esta assembleia já tem edital: para mudar o condomínio, cancele o edital antes (se for rascunho, use "Excluir rascunho do edital" na seção Edital e ata da assembleia).',
    edital_versao_desatualizada: 'O edital foi alterado depois que você abriu a tela: recarregue para ver a versão atual antes de gravar.',
    // E5 r1 — gatilho do PDF publicado (cancelar × publicar).
    edital_nao_publicavel: 'O PDF só é publicado de edital emitido (este está em rascunho ou foi cancelado): recarregue a tela.',
};

/** Excluir o aviso da convocação ou a ata (ON DELETE SET NULL) — a frase do banco é a certa. */
const MSG_AVISO_OU_ATA_DA_ASSEMBLEIA =
    'Este aviso ou documento pertence a uma assembleia convocada e não pode ser excluído.';

/** CHECKs sem HINT (23514 cru, em inglês). */
const FRASE_DO_CHECK: Array<[string, string]> = [
    ['condominio_assembleias_segunda_depois_da_primeira', 'A 2ª convocação tem de ser depois da 1ª.'],
    ['condominio_assembleia_itens_tipo_opcoes',
        'Item de escolha precisa de pelo menos 2 opções diferentes (sem "Abstenção", que já vem na cédula) '
        + 'e quórum de maioria dos presentes.'],
    // E1 (rodada 1): o vínculo com o documento numerado é só do PDF de um edital.
    ['condominio_documentos_doc_gen_so_edital',
        'Este é o PDF de um edital numerado: a categoria dele é Edital e não muda. '
        + 'Para outro documento, envie um arquivo novo.'],
];

export function traduzirErroAssembleia(e: ErroDoBanco): string {
    const hint = e.hint ?? '';
    if (hint === 'assembleia_travada' && e.message === MSG_AVISO_OU_ATA_DA_ASSEMBLEIA) return e.message;
    // Trava do edital emitido (E1): a frase do banco diz o número e o caminho (cancelar o edital).
    if (hint === 'assembleia_travada' && /edital/i.test(e.message ?? '')) return e.message;
    if (hint === 'unidade_impedida') {
        return e.details ? `Unidade impedida de votar: ${e.details}` : FRASE_DO_HINT.unidade_impedida;
    }
    // 'estado': o banco já diz em que estado ela está ("já foi encerrada") — é o que
    // o segundo clique em Encerrar precisa ler.
    if (hint === 'estado') return e.message || FRASE_DO_HINT.estado;
    // 'edital_invalido' tem 4 causas no banco (org, rascunho, condomínio, operadora mudou): a frase dele diz qual.
    if (hint === 'edital_invalido') return e.message || FRASE_DO_HINT.edital_invalido;
    // 'sem_motivo' vale para cancelar e para marcar impedida (A10): a frase do banco diz qual.
    if (hint === 'sem_motivo') return e.message?.startsWith('Informe o motivo') ? e.message : FRASE_DO_HINT.sem_motivo;
    if (hint && FRASE_DO_HINT[hint]) return FRASE_DO_HINT[hint];
    if (e.code === '42501') return 'Sem permissão neste condomínio.';
    for (const [restricao, frase] of FRASE_DO_CHECK) {
        if (e.message?.includes(restricao)) return frase;
    }
    return e.message;
}

function falhar(error: ErroDoBanco): never {
    throw new ErroAssembleia(error);
}

// ─── conversão linha → tipo ──────────────────────────────────────────────────

type Linha = Record<string, any>;

/** numeric chega como number ou string, conforme o caminho; jsonb como number. */
const num = (v: unknown): number => (v === null || v === undefined || v === '' ? 0 : Number(v));

function quorumInstalacaoDe(q: Linha | null | undefined): QuorumInstalacao | null {
    if (!q) return null;
    return {
        convocacao: Number(q.convocacao) as 1 | 2,
        total: num(q.total),
        presentesFracao: num(q.presentesFracao),
        presentesUnidades: num(q.presentesUnidades),
        impedidas: impedidasDe(q.impedidas),
        em: q.em,
        cotasConferidas: typeof q.cotasConferidas === 'boolean' ? q.cotasConferidas : null,
    };
}

/** Sem `origem` gravada, a impedida é a da regra automática (a única antes da A10). */
function impedidasDe(lista: unknown): ImpedidaNaInstalacao[] {
    return ((lista ?? []) as Linha[]).map(i => ({
        unitId: i.unitId,
        rotulo: i.rotulo ?? null,
        motivo: i.motivo,
        origem: i.origem === 'MANUAL' ? 'MANUAL' : 'AUTOMATICA',
    }));
}

function apuracaoDe(a: Linha): Apuracao {
    return {
        total: num(a.total),
        presentesFracao: num(a.presentesFracao),
        presentesUnidades: num(a.presentesUnidades),
        itens: ((a.itens ?? []) as Linha[]).map(i => ({
            itemId: i.itemId,
            ordem: Number(i.ordem),
            titulo: i.titulo,
            tipo: i.tipo,
            quorum: i.quorum,
            porOpcao: Object.fromEntries(Object.entries((i.porOpcao ?? {}) as Record<string, Linha>)
                .map(([op, s]) => [op, { fracao: num(s.fracao), unidades: num(s.unidades) }])),
            resultado: i.resultado,
            vencedora: i.vencedora ?? null,
        })),
    };
}

function retratoDe(r: Linha | null | undefined): Retrato | null {
    if (!r) return null;
    const c = (r.cabecalho ?? {}) as Linha;
    return {
        ...apuracaoDe(r),
        cabecalho: { ...(c as RetratoCabecalho), quorumInstalacao: quorumInstalacaoDe(c.quorumInstalacao) },
        deliberacoes: (r.deliberacoes ?? {}) as Record<string, string>,
        unidades: ((r.unidades ?? []) as Linha[]).map(u => ({ ...(u as RetratoUnidade), fracao: num(u.fracao) })),
        votos: (r.votos ?? []) as RetratoVoto[],
        impedidasNaInstalacao: impedidasDe(r.impedidasNaInstalacao),
    };
}

const COLS_ASSEMBLEIA =
    'id, organization_id, empreendimento_id, tipo, titulo, local, link_transmissao, primeira_convocacao_em, '
    + 'segunda_convocacao_em, status, convocada_em, aviso_id, edital_entregue_em, instalada_em, instalada_convocacao, '
    + 'quorum_instalacao, presidente_nome, secretario_nome, observacao_geral, encerrada_em, retrato, ata_documento_id, '
    + 'edital_documento_id, cancelada_em, motivo_cancelamento, created_by, created_at, updated_at';
const COLS_ITEM = 'id, assembleia_id, ordem, titulo, descricao, tipo, opcoes, quorum, assunto, deliberacao';
const COLS_UNIDADE =
    'id, assembleia_id, unit_id, fracao, unidade_rotulo, proprietario_nome, presenca, procurador_nome, '
    + 'procuracao_documento_id, presenca_em, impedida_na_instalacao, impedimento_manual, impedimento_manual_em';
const COLS_VOTO = 'id, assembleia_id, item_id, unit_id, opcao, origem, client_id, lancado_por, votado_em';

function assembleiaDe(l: Linha): Assembleia {
    return {
        id: l.id,
        organizationId: l.organization_id,
        empreendimentoId: l.empreendimento_id,
        tipo: l.tipo,
        titulo: l.titulo,
        local: l.local ?? null,
        linkTransmissao: l.link_transmissao ?? null,
        primeiraConvocacaoEm: l.primeira_convocacao_em ?? null,
        segundaConvocacaoEm: l.segunda_convocacao_em ?? null,
        status: l.status,
        convocadaEm: l.convocada_em ?? null,
        avisoId: l.aviso_id ?? null,
        editalEntregueEm: l.edital_entregue_em ?? null,
        instaladaEm: l.instalada_em ?? null,
        instaladaConvocacao: l.instalada_convocacao ?? null,
        quorumInstalacao: quorumInstalacaoDe(l.quorum_instalacao),
        presidenteNome: l.presidente_nome ?? null,
        secretarioNome: l.secretario_nome ?? null,
        observacaoGeral: l.observacao_geral ?? null,
        encerradaEm: l.encerrada_em ?? null,
        retrato: retratoDe(l.retrato),
        ataDocumentoId: l.ata_documento_id ?? null,
        editalDocumentoId: l.edital_documento_id ?? null,
        canceladaEm: l.cancelada_em ?? null,
        motivoCancelamento: l.motivo_cancelamento ?? null,
        createdBy: l.created_by ?? null,
        createdAt: l.created_at,
        updatedAt: l.updated_at,
    };
}

function itemDe(l: Linha): ItemAssembleia {
    return {
        id: l.id,
        assembleiaId: l.assembleia_id,
        ordem: Number(l.ordem),
        titulo: l.titulo,
        descricao: l.descricao ?? null,
        tipo: l.tipo,
        opcoes: l.opcoes ?? null,
        quorum: l.quorum,
        assunto: l.assunto ?? null,
        deliberacao: l.deliberacao ?? null,
    };
}

function unidadeDe(l: Linha): UnidadeNaAssembleia {
    return {
        id: l.id,
        assembleiaId: l.assembleia_id,
        unitId: l.unit_id,
        fracao: num(l.fracao),
        unidadeRotulo: l.unidade_rotulo ?? null,
        proprietarioNome: l.proprietario_nome ?? null,
        presenca: l.presenca ?? null,
        procuradorNome: l.procurador_nome ?? null,
        procuracaoDocumentoId: l.procuracao_documento_id ?? null,
        presencaEm: l.presenca_em ?? null,
        impedidaNaInstalacao: l.impedida_na_instalacao ?? null,
        impedimentoManual: l.impedimento_manual ?? null,
        impedimentoManualEm: l.impedimento_manual_em ?? null,
    };
}

function votoDe(l: Linha): VotoAssembleia {
    return {
        id: l.id,
        assembleiaId: l.assembleia_id,
        itemId: l.item_id,
        unitId: l.unit_id,
        opcao: l.opcao,
        origem: l.origem,
        clientId: l.client_id ?? null,
        lancadoPor: l.lancado_por ?? null,
        votadoEm: l.votado_em,
    };
}

// ─── condução por RPC (gestor e síndico) ─────────────────────────────────────

/**
 * Chama uma RPC da assembleia e traduz o erro (ErroAssembleia guarda code/hint).
 * Exportada para a porta do síndico (sindicoPortalService), que levanta erro igual.
 */
export async function chamarRpcDaAssembleia<T>(fn: string, args: Record<string, unknown>): Promise<T> {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) falhar(error);
    return data as T;
}

/** Linha crua (snake_case) → tipo. A porta do síndico devolve as linhas por to_jsonb. */
export const linhasDaAssembleia = { assembleiaDe, itemDe, unidadeDe, votoDe };

type Conducao = Pick<OperacoesAssembleia,
    'convocar' | 'cancelar' | 'registrarPresenca' | 'instalar' | 'lancarVoto' | 'encerrar' | 'vincularAta'
    | 'apuracao' | 'impedimentos' | 'marcarImpedida' | 'cotasConferidas'>;

/**
 * As transições e leituras da condução, pelas RPCs `${prefixo}<ação>`. O gestor
 * (`condominio_assembleia_`) e o síndico (`sindico_portal_assembleia_`, com a
 * identidade em `extra`) chamam o MESMO núcleo no banco, com os mesmos parâmetros —
 * a conversão do resultado é uma só.
 */
export function conducaoPorRpc(prefixo: string, extra: Record<string, unknown> = {}): Conducao {
    const chamar = <T,>(acao: string, args: Record<string, unknown>) =>
        chamarRpcDaAssembleia<T>(`${prefixo}${acao}`, { ...extra, ...args });
    return {
        async convocar(id, corpoAviso) {
            const r = await chamar<Linha>('convocar', { p_assembleia: id, p_corpo_aviso: corpoAviso });
            return { unidades: num(r.unidades), fora: (r.fora ?? []) as string[], avisoId: r.avisoId };
        },

        async cancelar(id, motivo, corpoAviso) {
            return chamar<ResultadoCancelar>('cancelar', { p_assembleia: id, p_motivo: motivo, p_corpo_aviso: corpoAviso });
        },

        async registrarPresenca(id, unitId, presenca, procurador, procuracaoId) {
            return chamar<ResultadoPresenca>('registrar_presenca', {
                p_assembleia: id, p_unit: unitId, p_presenca: presenca,
                p_procurador: procurador ?? null, p_procuracao: procuracaoId ?? null,
            });
        },

        async instalar(id, { convocacao, presidente, secretario, editalEntregue }) {
            const q = await chamar<Linha>('instalar', {
                p_assembleia: id, p_convocacao: convocacao, p_presidente: presidente,
                p_secretario: secretario, p_edital_entregue: editalEntregue,
            });
            return quorumInstalacaoDe(q)!;
        },

        async lancarVoto(itemId, unitId, opcao) {
            return chamar<ResultadoVotoLancado>('lancar_voto', { p_item: itemId, p_unit: unitId, p_opcao: opcao });
        },

        async encerrar(id, deliberacoes, observacao) {
            const r = await chamar<Linha>('encerrar', { p_assembleia: id, p_deliberacoes: deliberacoes, p_observacao: observacao });
            return retratoDe(r)!;
        },

        async vincularAta(id, documentoId) {
            return chamar<{ ataDocumentoId: string }>('vincular_ata', { p_assembleia: id, p_documento: documentoId });
        },

        async apuracao(id) {
            return apuracaoDe(await chamar<Linha>('apuracao', { p_assembleia: id }));
        },

        async impedimentos(id) {
            const lista = (await chamar<Linha[] | null>('impedimentos', { p_assembleia: id })) ?? [];
            return lista.map(i => ({
                unitId: i.unitId, motivo: i.motivo, origem: i.origem === 'MANUAL' ? 'MANUAL' as const : 'AUTOMATICA' as const,
            }));
        },

        async marcarImpedida(id, unitId, motivo) {
            const r = await chamar<Linha>('marcar_impedida', { p_assembleia: id, p_unit: unitId, p_motivo: motivo });
            return { unitId: r.unitId, motivo: r.motivo ?? null, em: r.em ?? null };
        },

        async cotasConferidas(id) {
            return (await chamar<boolean | null>('cotas_conferidas', { p_assembleia: id })) === true;
        },
    };
}

// ─── operações do gestor ─────────────────────────────────────────────────────

/** De qual condomínio é a assembleia, e o aviso da convocação (o gestor lê pela RLS). */
async function condominioDaAssembleia(id: string): Promise<{ empreendimentoId: string; avisoId: string | null }> {
    const { data, error } = await supabase.from('condominio_assembleias')
        .select('empreendimento_id, aviso_id').eq('id', id).maybeSingle();
    if (error) falhar(error);
    if (!data) throw new Error('Assembleia não encontrada.');
    const l = data as Linha;
    return { empreendimentoId: l.empreendimento_id, avisoId: l.aviso_id ?? null };
}

export const operacoesDoGestor: OperacoesAssembleia = {
    ...conducaoPorRpc('condominio_assembleia_'),

    listar: empreendimentoId => condominioAssembleiaService.listar(empreendimentoId),
    salvarRascunho: dados => condominioAssembleiaService.salvarRascunho(dados),
    salvarItens: (id, itens) => condominioAssembleiaService.salvarItens(id, itens),
    excluirRascunho: id => condominioAssembleiaService.excluirRascunho(id),

    async unidadesFora(id) {
        const { empreendimentoId } = await condominioDaAssembleia(id);
        // Import tardio: o cadastro de unidades é pesado e só o Convocar do gestor precisa.
        const { empreendimentoService } = await import('./empreendimentoService');
        const todas = await empreendimentoService.listAllUnitsForEmpreendimento(empreendimentoId);
        // Mesmo rótulo do banco: "Torre — Unidade".
        return todas.filter(u => !(Number(u.fracao_ideal_decimal) > 0)).map(u => `${u._tower_name} — ${u.name}`);
    },

    async leiturasDoAviso(id) {
        const { empreendimentoId, avisoId } = await condominioDaAssembleia(id);
        if (!avisoId) return 0;
        const avisos = await condominioComunicacaoService.listAvisos(empreendimentoId);
        return avisos.find(av => av.id === avisoId)?._leituras ?? 0;
    },

    async enviarDocumento(id, arquivo, { categoria, titulo, visivelPortal }) {
        const { empreendimentoId } = await condominioDaAssembleia(id);
        // A org da OPERAÇÃO do condomínio (pode ser própria — 21/10/2026), não a do empreendimento.
        const { data, error } = await supabase.from('empreendimentos')
            .select('id, organization_id, condominio_org_id').eq('id', empreendimentoId).maybeSingle();
        if (error) falhar(error);
        if (!data) throw new Error('Condomínio da assembleia não encontrado.');
        const doc = await condominioComunicacaoService.uploadDocumento(arquivo, {
            empreendimento_id: empreendimentoId,
            organization_id: orgDoCondominio(data as { organization_id: string; condominio_org_id?: string | null }),
            titulo,
            categoria,
            visivel_portal: visivelPortal,
        });
        return { documentoId: doc.id };
    },

    async abrirDocumento(id, documentoId) {
        const { empreendimentoId } = await condominioDaAssembleia(id);
        const docs = await condominioComunicacaoService.listDocumentos(empreendimentoId);
        const doc = docs.find(d => d.id === documentoId);
        if (!doc) throw new Error('O documento não está entre os documentos deste condomínio.');
        return condominioComunicacaoService.abrirDocumento(doc);
    },

    // ── edital (E4): import tardio — o pdfmake e o docGen só carregam quando a tela pede. Todo erro
    // sai como Error legível (o PostgREST devolve objeto simples) — comErroLegivel.
    async edital(id) {
        const m = await import('./docGen/emissaoEdital');
        return m.comErroLegivel(() => m.editalDaAssembleia(id));
    },
    async gravarDadosDoEdital(id, valores, versaoLida) {
        const m = await import('./docGen/emissaoEdital');
        return m.comErroLegivel(() => m.gravarDadosDoEdital(id, valores, versaoLida));
    },
    async emitirEdital(id, versaoLida) {
        const m = await import('./docGen/emissaoEdital');
        return m.comErroLegivel(() => m.emitirEditalDaAssembleia(id, versaoLida));
    },
    async excluirRascunhoDoEdital(id) {
        const m = await import('./docGen/emissaoEdital');
        return m.comErroLegivel(() => m.excluirRascunhoDoEdital(id));
    },
    async enviarEditalParaAprovacao(id) {
        const m = await import('./docGen/emissaoEdital');
        return m.comErroLegivel(() => m.enviarEditalParaAprovacao(id));
    },
    async retirarEditalDaAprovacao(id) {
        const m = await import('./docGen/emissaoEdital');
        return m.comErroLegivel(() => m.retirarEditalDaAprovacao(id));
    },
    async cancelarEdital(id, motivo) {
        const m = await import('./docGen/emissaoEdital');
        return m.comErroLegivel(() => m.cancelarEditalDaAssembleia(id, motivo));
    },

    async carregar(id) {
        // O gestor lê pelas tabelas (RLS do conjunto de orgs). O síndico (fase B) lê por RPC.
        const [a, itens, unidades, votos] = await Promise.all([
            supabase.from('condominio_assembleias').select(COLS_ASSEMBLEIA).eq('id', id).maybeSingle(),
            supabase.from('condominio_assembleia_itens').select(COLS_ITEM).eq('assembleia_id', id)
                .order('ordem', { ascending: true }),
            supabase.from('condominio_assembleia_unidades').select(COLS_UNIDADE).eq('assembleia_id', id)
                .order('unidade_rotulo', { ascending: true }),
            supabase.from('condominio_assembleia_votos').select(COLS_VOTO).eq('assembleia_id', id),
        ]);
        for (const r of [a, itens, unidades, votos]) if (r.error) falhar(r.error);
        if (!a.data) throw new Error('Assembleia não encontrada.');
        return {
            assembleia: assembleiaDe(a.data as Linha),
            itens: ((itens.data ?? []) as Linha[]).map(itemDe),
            unidades: ((unidades.data ?? []) as Linha[]).map(unidadeDe),
            votos: ((votos.data ?? []) as Linha[]).map(votoDe),
        };
    },
};

// ─── rascunho e pauta (tabela, RLS) ──────────────────────────────────────────

export interface DadosRascunho {
    /** Sem id = nova assembleia. */
    id?: string;
    empreendimentoId: string;
    tipo: TipoAssembleia;
    titulo: string;
    local?: string | null;
    linkTransmissao?: string | null;
    /** ISO com fuso (ex.: '2026-12-10T19:00:00-03:00') — timestamptz no banco. */
    primeiraConvocacaoEm?: string | null;
    segundaConvocacaoEm?: string | null;
}

export interface ItemRascunho {
    /** Item já salvo mantém o id (a pauta é reescrita, mas a chave da tela não muda). */
    id?: string;
    titulo: string;
    descricao?: string | null;
    tipo: TipoItem;
    opcoes?: string[] | null;
    quorum: Quorum;
    assunto?: string | null;
}

const textoOuNulo = (v: string | null | undefined): string | null => {
    const t = (v ?? '').trim();
    return t === '' ? null : t;
};

/** As MESMAS regras de fn_assembleia_opcoes_validas + o CHECK do item, ditas antes de gravar. */
function conferirItem(item: ItemRascunho, posicao: number): void {
    const n = `Item ${posicao}`;
    if (!item.titulo?.trim()) throw new Error(`${n}: informe o título.`);
    if (item.tipo === 'ESCOLHA') {
        const opcoes = item.opcoes ?? [];
        const limpas = opcoes.map(o => (o ?? '').trim());
        if (limpas.length < 2) throw new Error(`${n}: item de escolha precisa de pelo menos 2 opções.`);
        if (limpas.some(o => o === '')) throw new Error(`${n}: há opção em branco.`);
        if (limpas.some(o => ['ABSTENCAO', 'ABSTENÇÃO'].includes(o.toUpperCase()))) {
            throw new Error(`${n}: "Abstenção" já vem na cédula; não a cadastre como opção.`);
        }
        if (new Set(limpas.map(o => o.toLowerCase())).size !== limpas.length) {
            throw new Error(`${n}: há opções repetidas.`);
        }
        if (item.quorum !== 'MAIORIA_PRESENTES') {
            throw new Error(`${n}: item de escolha só se decide por maioria dos presentes.`);
        }
    }
}

/**
 * A pauta como o banco grava (sem assembleia e ordem — a ordem é a da lista), conferida
 * ANTES de gravar: o gestor (tabela) e o síndico (RPC sindico_portal_assembleia_salvar_itens)
 * mandam a mesma coisa e recusam com a mesma frase.
 */
export function pautaParaGravar(itens: ItemRascunho[]) {
    itens.forEach((it, i) => conferirItem(it, i + 1));
    return itens.map(it => ({
        ...(it.id ? { id: it.id } : {}),
        titulo: it.titulo.trim(),
        descricao: textoOuNulo(it.descricao),
        tipo: it.tipo,
        opcoes: it.tipo === 'ESCOLHA' ? (it.opcoes ?? []).map(o => o.trim()) : null,
        quorum: it.quorum,
        assunto: textoOuNulo(it.assunto),
    }));
}

/** A pauta gravada e a nova dizem a mesma coisa (ordem, texto, tipo, opções, quórum, assunto)? */
export function mesmaPauta(gravada: Linha[], nova: Array<Record<string, unknown>>): boolean {
    if (gravada.length !== nova.length) return false;
    const chave = (it: Record<string, unknown>) => JSON.stringify([
        Number(it.ordem), it.titulo ?? '', it.descricao ?? null, it.tipo ?? null,
        Array.isArray(it.opcoes) ? it.opcoes : null, it.quorum ?? null, it.assunto ?? null,
    ]);
    const porOrdem = (l: Array<Record<string, unknown>>) => [...l].sort((a, b) => Number(a.ordem) - Number(b.ordem)).map(chave);
    const a = porOrdem(gravada);
    const b = porOrdem(nova);
    return a.every((k, i) => k === b[i]);
}

/**
 * A pauta ainda pode mudar? null = sim (rascunho e sem edital emitido não cancelado); senão,
 * a frase da trava do banco. Erro de leitura = erro (nunca "salvo" sem ter conferido).
 */
async function travaDaPauta(assembleiaId: string): Promise<string | null> {
    const a = await supabase.from('condominio_assembleias').select('status').eq('id', assembleiaId).maybeSingle();
    if (a.error) falhar(a.error);
    if (!a.data) throw new Error('Assembleia não encontrada.');
    const status = (a.data as Linha).status as StatusAssembleia;
    // Mesma frase que a tela leria do banco (traduzirErroAssembleia › assembleia_travada).
    if (status !== 'RASCUNHO') return FRASE_DO_HINT.assembleia_travada;
    const ed = await supabase.from('doc_gen_documentos').select('numero').eq('assembleia_id', assembleiaId)
        .in('status', ['EMITIDO', 'ENVIADO', 'RECEBIDO', 'RESPONDIDO', 'ENCERRADO']);
    if (ed.error) falhar(ed.error);
    const emitidos = (ed.data ?? []) as Linha[];
    if (emitidos.length === 0) return null;
    const numero = (emitidos[0].numero as string | null | undefined) || 'numerado';
    return `O edital desta assembleia já foi emitido (${numero}): para mudar a pauta, cancele o edital e emita outro.`;
}

export const condominioAssembleiaService = {
    async listar(empreendimentoId: string): Promise<Assembleia[]> {
        const { data, error } = await supabase
            .from('condominio_assembleias')
            .select(COLS_ASSEMBLEIA)
            .eq('empreendimento_id', empreendimentoId)
            // Rascunho sem data no topo; depois a mais recente.
            .order('primeira_convocacao_em', { ascending: false, nullsFirst: true })
            .order('created_at', { ascending: false });
        if (error) falhar(error);
        return ((data ?? []) as Linha[]).map(assembleiaDe);
    },

    /** Cria ou atualiza o RASCUNHO. Só as 7 colunas que o app pode gravar (A2). */
    async salvarRascunho(dados: DadosRascunho): Promise<Assembleia> {
        const linha = {
            empreendimento_id: dados.empreendimentoId,
            tipo: dados.tipo,
            titulo: (dados.titulo ?? '').trim(),
            local: textoOuNulo(dados.local),
            link_transmissao: textoOuNulo(dados.linkTransmissao),
            primeira_convocacao_em: dados.primeiraConvocacaoEm ?? null,
            segunda_convocacao_em: dados.segundaConvocacaoEm ?? null,
        };
        const q = dados.id
            ? supabase.from('condominio_assembleias').update(linha).eq('id', dados.id)
            : supabase.from('condominio_assembleias').insert(linha);
        const { data, error } = await q.select(COLS_ASSEMBLEIA).single();
        if (error) falhar(error);
        return assembleiaDe(data as Linha);
    },

    /**
     * Reescreve a pauta do rascunho na ordem da lista (ordem 1..n).
     *
     * Apaga tudo e insere de novo porque UNIQUE(assembleia_id, ordem) não é
     * adiável: trocar `ordem` no lugar colide no meio do caminho. As duas
     * operações não são uma transação — por isso o item é conferido ANTES de
     * apagar, e, se a inserção falhar, a pauta anterior é devolvida.
     * Só vale em RASCUNHO (a trava do banco recusa nos outros estados).
     */
    async salvarItens(assembleiaId: string, itens: ItemRascunho[]): Promise<ItemAssembleia[]> {
        const novas = pautaParaGravar(itens).map((it, i) => ({ ...it, assembleia_id: assembleiaId, ordem: i + 1 }));

        const atual = await supabase.from('condominio_assembleia_itens').select(COLS_ITEM)
            .eq('assembleia_id', assembleiaId).order('ordem', { ascending: true });
        if (atual.error) falhar(atual.error);
        const anteriores = (atual.data ?? []) as Linha[];
        // Pauta igual à gravada: nada a gravar (E1b r3 — reescrever uma pauta igual derrubaria a
        // aprovação do edital e subiria a versão dele; a RPC do síndico faz a mesma conferência).
        // Só dispensa a gravação com a assembleia em rascunho e sem edital emitido (E1b r4). Travada,
        // RECUSA com a frase da trava (E4): com a pauta gravada vazia e a nova também vazia, o
        // DELETE não acha linha, a trava (por linha) não dispara e a tela leria "salvo" sem nada
        // ter sido conferido. A tela nunca lê "salvo" numa assembleia travada.
        if (mesmaPauta(anteriores, novas)) {
            const trava = await travaDaPauta(assembleiaId);
            if (trava) throw new ErroAssembleia({ code: '23514', hint: 'assembleia_travada', message: trava });
            return anteriores.map(itemDe).sort((a, b) => a.ordem - b.ordem);
        }

        const apagou = await supabase.from('condominio_assembleia_itens').delete().eq('assembleia_id', assembleiaId);
        if (apagou.error) falhar(apagou.error);
        if (novas.length === 0) return [];

        const inseriu = await supabase.from('condominio_assembleia_itens').insert(novas).select(COLS_ITEM);
        if (inseriu.error) {
            if (anteriores.length > 0) {
                const devolveu = await supabase.from('condominio_assembleia_itens').insert(anteriores);
                if (devolveu.error) {
                    console.error('[assembleia] pauta anterior não foi devolvida:', devolveu.error.message);
                }
            }
            falhar(inseriu.error);
        }
        return ((inseriu.data ?? []) as Linha[]).map(itemDe).sort((a, b) => a.ordem - b.ordem);
    },

    /**
     * A assembleia e a pauta, na ordem — sem unidades nem votos. É o que o edital
     * (docGen, `resolverContexto.montarContexto`) lê; `operacoesDoGestor.carregar`
     * traz a condução inteira. null = não existe ou a RLS não deixa ver.
     */
    async assembleiaComPauta(id: string): Promise<{ assembleia: Assembleia; itens: ItemAssembleia[] } | null> {
        const [a, itens] = await Promise.all([
            supabase.from('condominio_assembleias').select(COLS_ASSEMBLEIA).eq('id', id).maybeSingle(),
            supabase.from('condominio_assembleia_itens').select(COLS_ITEM).eq('assembleia_id', id)
                .order('ordem', { ascending: true }),
        ]);
        for (const r of [a, itens]) if (r.error) falhar(r.error);
        if (!a.data) return null;
        return {
            assembleia: assembleiaDe(a.data as Linha),
            itens: ((itens.data ?? []) as Linha[]).map(itemDe).sort((x, y) => x.ordem - y.ordem),
        };
    },

    /** Só rascunho se exclui (a trava recusa os outros estados). */
    async excluirRascunho(id: string): Promise<void> {
        const { data, error } = await supabase.from('condominio_assembleias').delete().eq('id', id).select('id');
        if (error) falhar(error);
        if (!data || (data as unknown[]).length === 0) {
            throw new Error('Rascunho não encontrado, ou sem permissão para excluí-lo.');
        }
    },
};
