// Pode disparar dinheiro pela Asaas? — decisão pura (Deno + Vitest, SEM imports).
//
// Plano: docs/planos/2026-10-16-asaas-pendencias-e-pix.md (Fase 4, parte do
// disparo — antecipada para a Fase 3: PIX não pode existir sem ela).
// Decisão do usuário (16/10): alçada aprovada + só owner/admin dispara +
// teto editável por org; piloto só na org dona.
//
// A Edge reúne os FATOS (lendo o banco) e esta função devolve a lista de
// bloqueios — cada um uma frase para o usuário. Lista vazia = pode. A mesma
// lista aparece na tela, no botão desabilitado (regra: botão desligado
// sempre diz o porquê).

export interface FatosDoDisparo {
    temConta: boolean;
    ehGestor: boolean;
    /** internal_transactions.status / business_status / approval_status do título. */
    status: string | null;
    businessStatus: string | null;
    approvalStatus: string | null;
    /**
     * A organização do título é um condomínio de verdade (`fn_org_e_condominio`, lida no
     * servidor)? É a ÚNICA isenção de alçada que libera pagamento de título em RASCUNHO.
     */
    orgDeCondominio: boolean;
    /** Título agrupado num DARF (`darf_id`, que só as RPCs do DARF gravam). */
    agrupadoEmDarf: boolean;
    /**
     * internal_transactions.entry_type / source_system (28/11/2026). Com business_status, são as
     * marcas que tiram o título da fila da alçada — e que qualquer membro edita. Opcionais só para
     * quem monta os fatos à mão (testes); a Edge sempre lê.
     */
    entryType?: string | null;
    sourceSystem?: string | null;
    /**
     * Conferência na hora (28/11/2026, decisão "Sim, conferir na hora"): o que diverge entre o
     * título APROVADO e o que foi aprovado (valor, organização, favorecido) — cada item uma frase,
     * vinda do servidor (fn_alcada_titulo_diverge). Vazio = confere.
     */
    divergenciasDaAprovacao?: string[];
    valor: number;
    tetos: { porPagamento: number; porDia: number; avulso: number } | null;
    /** Soma do que já saiu (ou está saindo) HOJE pela conta, sem este. */
    somaDoDia: number;
    avulso: boolean;
    piloto: boolean;
    orgDoTitulo: string | null;
    orgDaConta: string | null;
    competenciaFechada: string | null;   // 'MM/AAAA' quando fechada
    pagamentoEmCurso: string | null;     // status do supplier_payments que ocupa o título
}

const brl = (v: number) => `R$ ${v.toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;

export function bloqueiosDoDisparo(f: FatosDoDisparo): string[] {
    const b: string[] = [];

    if (!f.temConta) {
        b.push('A organização não tem conta Asaas cadastrada (Minha Organização › Contas). A chave global antiga não paga nada.');
    }
    if (!f.ehGestor) b.push('Só proprietário ou administrador da organização dispara pagamento pela Asaas.');

    // Lista POSITIVA (28/11/2026): só sai título em aberto (status PENDING). Antes só se recusavam
    // CANCELLED e CONCILIATED — e um status fora do vocabulário passava.
    if (f.status === 'CANCELLED' || f.businessStatus === 'CANCELADO') b.push('O título está cancelado.');
    else if (f.status === 'CONCILIATED' || f.businessStatus === 'PAGO') b.push('O título já está pago.');
    else if (f.status !== 'PENDING') b.push(`O título não está em aberto (situação ${f.status ?? 'vazia'}).`);

    if (f.pagamentoEmCurso === 'DONE') b.push('Este título já foi pago pela Asaas.');
    else if (f.pagamentoEmCurso) b.push(`Já existe um pagamento deste título em andamento (${f.pagamentoEmCurso}). Cancele-o antes de tentar de novo.`);

    // Alçada (18/11/2026, F59): só sai título APROVADO — `approval_status` agora só muda pela
    // aprovação (trava no banco). RASCUNHO passa SÓ em condomínio de verdade (lá não há alçada).
    // As outras isenções da fila (RETIDO, ASAAS_FEE, CONTRA, origem DARF) NÃO liberam
    // pagamento: são campos que qualquer membro edita — marcar o título como "retido" era o
    // jeito de tirá-lo da fila e pagá-lo abaixo do piso. Título retido, tarifa e contrapartida
    // não se pagam por aqui. (Antes, RASCUNHO abaixo do piso da alçada passava.)
    // 28/11/2026 (decisão do usuário: "sobre o darf deve ser paga inteiro conforme voce mesmo
    // sugeriu"): NENHUM título agrupado em DARF sai pela Asaas — nem o principal APROVADO, nem a
    // multa e os juros. A guia se paga inteira, pelo código de barras dela.
    // 28/11/2026 (decisão do usuário: "Sim, bloquear"): título APROVADO com marca de isenção da
    // fila também não sai — a marca é o caminho de mexer no título sem a alçada perceber.
    if (f.businessStatus === 'RETIDO') b.push('O título está marcado como retido — título retido não se paga pela Asaas.');
    if ((f.entryType ?? 'PRINCIPAL') === 'CONTRA') b.push('O lançamento é uma contrapartida (CONTRA) — não se paga pela Asaas.');
    if (f.sourceSystem === 'ASAAS_FEE') b.push('O lançamento é uma tarifa da Asaas — não se paga pela Asaas.');
    if (f.agrupadoEmDarf) b.push('O tributo está agrupado num DARF — DARF se paga pelo código de barras da guia.');
    else if (f.sourceSystem === 'DARF') b.push('O lançamento é de origem DARF (multa/juros da guia) — não se paga pela Asaas.');

    for (const d of f.divergenciasDaAprovacao ?? []) b.push(`O título mudou depois de aprovado: ${d}`);

    if (f.approvalStatus === 'PENDENTE') b.push('O título está aguardando a alçada (Financeiro › Aprovações).');
    else if (f.approvalStatus === 'REJEITADO') b.push('O título foi rejeitado na alçada.');
    else if ((f.approvalStatus ?? 'RASCUNHO') === 'RASCUNHO' && !f.orgDeCondominio && !f.agrupadoEmDarf) {
        b.push('O título não passou pela alçada (Financeiro › Aprovações).');
    }

    if (!(f.valor > 0)) b.push('O título não tem valor a pagar.');

    if (f.tetos) {
        if (f.valor > f.tetos.porPagamento) {
            b.push(`Acima do teto por pagamento da conta Asaas (${brl(f.tetos.porPagamento)}).`);
        }
        if (f.avulso && f.valor > f.tetos.avulso) {
            b.push(`PIX para chave digitada acima do teto de PIX avulso (${brl(f.tetos.avulso)}).`);
        }
        if (f.somaDoDia + f.valor > f.tetos.porDia) {
            const resta = Math.max(0, f.tetos.porDia - f.somaDoDia);
            b.push(`Ultrapassa o teto diário da conta Asaas (${brl(f.tetos.porDia)}; resta ${brl(resta)} hoje).`);
        }
    }

    if (f.piloto && f.orgDoTitulo && f.orgDaConta && f.orgDoTitulo !== f.orgDaConta) {
        b.push('A conta Asaas está em modo piloto: só paga títulos da organização dona dela.');
    }

    if (f.competenciaFechada) {
        b.push(`A competência ${f.competenciaFechada} está fechada em Contas a Pagar — reabra antes de pagar, senão o título não poderá ser baixado.`);
    }

    return b;
}

/**
 * Início do "hoje" de Brasília em UTC, para somar o teto diário. A Asaas e o
 * financeiro contam o dia em BRT; contar em UTC liberaria o teto às 21h.
 */
export function inicioDoDiaBrasilia(agora: Date): string {
    const brt = new Date(agora.getTime() - 3 * 3600_000);
    return `${brt.toISOString().slice(0, 10)}T03:00:00.000Z`;
}


/** Quarentena da chave (item 3 da segurança, 18/10/2026 — plano 2026-10-18-asaas-seguranca-chaves-pix). */
export const HORAS_QUARENTENA = 24;

export interface Quarentena {
    alteradaEm: string;
    por: string;
    liberaEm: string;
    /** Quem quer enviar é quem alterou a chave: precisa de OUTRO administrador (ou esperar). */
    bloqueiaVoce: boolean;
}

/**
 * Chave PIX criada/alterada há menos de 24 h: quem fez a alteração não envia o PIX —
 * outro administrador envia, e é a confirmação dele ("quatro olhos"). Sem outro, espera
 * as 24 h. A alteração vem de `conta_bancaria_auditoria` (a mais recente da conta).
 * Alteração do sistema (autor 'sistema') não bloqueia ninguém, mas avisa.
 */
export function quarentenaDaChave(
    alteracao: { em: string; por: string } | null,
    agoraMs: number,
    quemEnvia: string | null,
): Quarentena | null {
    if (!alteracao) return null;
    const em = Date.parse(alteracao.em);
    if (!Number.isFinite(em)) return null;
    const libera = em + HORAS_QUARENTENA * 3600_000;
    if (agoraMs >= libera) return null;
    const mesmo = !!quemEnvia && alteracao.por.trim().toLowerCase() === quemEnvia.trim().toLowerCase();
    return { alteradaEm: alteracao.em, por: alteracao.por, liberaEm: new Date(libera).toISOString(), bloqueiaVoce: mesmo };
}

// ─── Saque para conta PRÓPRIA (plano 2026-11-09-conta-asaas-tela-financeiro, PR 2) ───
//
// Sem título: não passa por alçada nem pelos tetos de pagamento a terceiros
// (decisão aprovada com o plano). O que protege é o DESTINO — só outra conta de
// pagamento da mesma organização, do mesmo CNPJ da conta Asaas, com a chave PIX
// guardada por gatilho (só gestor altera, auditada, quarentena de 24 h) — e a
// validação de saque, que confere o titular pelo CNPJ.

export interface DestinoDoSaque {
    id: string;
    nome: string;
    ativa: boolean;
    kind: string | null;
    /** A conta é da mesma organização dona da conta Asaas. */
    mesmaOrganizacao: boolean;
    /** Chave cadastrada e válida (`validarChavePix`); o motivo quando inválida. */
    chaveValida: boolean;
    chaveInvalida: string | null;
    /** CNPJ (só dígitos) da empresa dona da conta de destino. */
    documento: string | null;
}

export interface FatosDoSaqueProprio {
    ehGestor: boolean;
    temConta: boolean;
    /** Saldo lido AGORA na Asaas; null = não foi possível ler. */
    saldo: number | null;
    valor: number;
    destino: DestinoDoSaque | null;
    /** CNPJ (só dígitos) da empresa dona da conta Asaas. */
    documentoDaContaAsaas: string | null;
    quarentena: Quarentena | null;
}

export function bloqueiosDoSaqueProprio(f: FatosDoSaqueProprio): string[] {
    const b: string[] = [];
    if (!f.temConta) b.push('A conta Asaas não tem chave de API cadastrada (Minha Organização › Contas).');
    if (!f.ehGestor) b.push('Só proprietário ou administrador da organização transfere o saldo da Asaas.');

    if (!(f.valor > 0)) b.push('Informe o valor a transferir.');
    else if (f.saldo == null) b.push('Não foi possível ler o saldo na Asaas agora — tente de novo em instantes.');
    else if (f.valor > f.saldo + 0.004) b.push(`O valor passa do saldo disponível na Asaas (${brl(f.saldo)}).`);

    const d = f.destino;
    if (!d) {
        b.push('Escolha a conta bancária de destino.');
        return b;
    }
    if (!d.mesmaOrganizacao) b.push('A conta de destino é de outra organização — o saque só vai para conta da organização dona da conta Asaas.');
    if (!d.ativa) b.push(`A conta ${d.nome} está desativada.`);
    if (d.kind !== 'banco') b.push(`A conta ${d.nome} não é uma conta bancária.`);
    if (!d.chaveValida) {
        b.push(d.chaveInvalida
            ? `A chave PIX da conta ${d.nome} é inválida: ${d.chaveInvalida}`
            : `A conta ${d.nome} não tem chave PIX cadastrada (Minha Organização › Contas).`);
    }

    const docDestino = (d.documento ?? '').replace(/\D/g, '');
    const docAsaas = (f.documentoDaContaAsaas ?? '').replace(/\D/g, '');
    if (docDestino.length !== 14 && docDestino.length !== 11) {
        b.push(`A conta ${d.nome} não tem empresa com CNPJ — é por ele que o titular da chave é conferido antes de o dinheiro sair.`);
    } else if (docAsaas && docAsaas !== docDestino) {
        b.push(`A conta ${d.nome} é de outro CNPJ: o saque para conta própria só vai para o mesmo titular da conta Asaas.`);
    }

    if (f.quarentena?.bloqueiaVoce) {
        b.push(`Você cadastrou ou alterou a chave PIX desta conta há menos de ${HORAS_QUARENTENA} h: outro administrador precisa enviar — ou aguarde.`);
    }
    return b;
}
