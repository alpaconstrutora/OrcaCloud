/**
 * Recebimento de pedido de compra — a REGRA, pura (sem banco, sem React).
 *
 * Uma regra, dois chamadores (docs/planos/2026-11-27-recebimento-mobile.md): a
 * tela usa para a prévia (celular, link `/celular` e o modal do computador) e a
 * Edge `pedido-recebimento` usa como verdade antes de gravar. Sem imports — o
 * Deno, o Vite e o Vitest carregam igual.
 *
 * Regras (decisões do usuário de 27/11/2026):
 *   • CIF pode ser recebido já "Em Trânsito" (antes, só "Entregue"); FOB só
 *     depois da retirada ("Entregue", que a tela chama de "Retirado").
 *   • Parcial: item a menor marcado "o resto vem depois" não é divergência — o
 *     pedido fica "Entregue" e aceita outra conferência com o SALDO. A menor sem
 *     a marca continua sendo divergência "faltando"; problema (quebrado/faltando)
 *     é sempre divergência.
 *   • Descrição, unidade e quantidade vêm do PEDIDO no banco; de quem confere
 *     chegam só, por índice, a quantidade recebida, o problema, a marca e a obs.
 *
 * Qualidade SiAC fase 3a — FVM no recebimento (docs/planos/2026-11-26-qualidade-siac-fase3a-implementacao.md):
 *   • Item marcado no pedido (`controlledItemId`) chega com a ficha do material, um
 *     LOTE por entrada ("+ outro lote"); os lotes somam exatamente a quantidade recebida.
 *   • Quantidade que conta = recebida − devolvida − retida sem decisão (aceito com
 *     restrição conta). Saldo = pedida − (recebida − devolvida): o devolvido volta a ser
 *     saldo; o retido pendente fica fora do saldo e do que conta.
 *   • Retido pendente — NESTA conferência ou numa ANTERIOR (`haRetidoPendente`) ⇒ conferência
 *     Parcial (vence qualquer divergência): o pedido não fecha com material sem decisão. Com
 *     retido pendente, falta, quebra e devolvido são sempre "o resto vem depois" (viram saldo,
 *     SEM divergência — senão ficariam abertos em dobro: saldo + divergência).
 *   • Sem retido pendente: devolvido com "a reposição vem depois" ⇒ Parcial; sem ⇒ divergência
 *     "reprovado" do item.
 *   ⚠️ REGRA IRMÃ em SQL: supabase/migrations/aplicar_20271204910000_qualidade_fase3a_nucleo.sql
 *     (`_recebimento_registrar_core` reconfere a ficha e o status × destino;
 *     `_recebimento_saldo_do_pedido` repete o saldo). Os motivos daqui são os MESMOS textos
 *     do núcleo — mudou lá, muda aqui (e vice-versa).
 */

export type Problema = 'faltando' | 'quebrado' | 'reprovado';
export type StatusDoRecebimento = 'Recebido' | 'Divergência' | 'Parcial';

/** Resultado da ficha de um lote; `sem_ficha` = material marcado cuja ficha não existe (só a marca). */
export type ResultadoDaFicha = 'aprovado' | 'reprovado' | 'sem_ficha';
/** Destino do reprovado. `aceito_restricao` só nasce da decisão do retido (`quality_decidir_retido`). */
export type DestinoDoLote = 'devolvido' | 'retido' | 'aceito_restricao';
export type RespostaDaFicha = 'conforme' | 'nao_conforme' | 'nao_aplicavel';
export type OrigemDoRecebimento = 'APP' | 'LINK';

/** Resposta a um item ATIVO da ficha do material (`oe_checklist_items`). */
export interface RespostaDoItemDaFicha {
    checklistItemId: string;
    responseStatus: RespostaDaFicha | null;
    notes: string | null;
}

/**
 * Um lote conferido de um item (uma linha de `purchase_receipt_item_quality`). Mesmas
 * chaves do núcleo em camelCase (`controlled_item_id` → `controlledItemId` …).
 */
export interface QualidadeDoLote {
    controlledItemId: string;
    lote: string | null;
    semLote: boolean;
    /** 'AAAA-MM-DD' */
    validade: string | null;
    quantidade: number;
    fichaResultado: ResultadoDaFicha | null;
    quantidadeReprovada: number;
    destino: DestinoDoLote | null;
    problema: string | null;
    respostas: RespostaDoItemDaFicha[];
}

/** NF do recibo — pedida quando há material com ficha. */
export interface NotaDoRecibo { notaFiscal: string | null; semNota: boolean; semNotaJustificativa: string | null }

/** Item ATIVO da ficha do material (só o id importa para a regra). */
export interface ItemDaFicha { id: string }

export interface ItemDoPedido {
    code?: string | null; description?: string | null; unit?: string | null; quantity: number;
    /** Marca do comprador no item do pedido (`purchase_orders.items[].controlledItemId`). */
    controlledItemId?: string | null;
}

/** O que o saldo precisa de um lote já gravado. */
export type LoteQueConta = Pick<QualidadeDoLote, 'destino' | 'quantidadeReprovada'>;

/** Item de uma conferência já gravada (`purchase_receipt_items`) e os lotes dele. */
export interface ItemRecebidoAntes { indice?: number | null; code?: string | null; quantidadeRecebida: number; lotes?: Partial<LoteQueConta>[] | null }
export interface RecebimentoAnterior { status: string; itens: ItemRecebidoAntes[] }

/** O que chega de quem confere, por item. */
export interface EntradaDoItem {
    indice: number;
    recebida: number;
    problema?: Problema | null;
    /** "O resto vem depois" (falta) / "a reposição vem depois" (devolvido). */
    restoDepois?: boolean;
    obs?: string | null;
    /** Os lotes conferidos (FVM). Sem a chave = item sem material controlado. */
    qualidade?: QualidadeDoLote[];
}

export interface LinhaDoRecebimento {
    indice: number;
    code: string;
    description: string;
    unit: string;
    /** O que se esperava NESTA conferência = saldo do item. */
    pedida: number;
    recebida: number;
    problema: Problema | null;
    restoDepois: boolean;
    obs: string | null;
    /** Marca do pedido (por índice — o código repete). */
    controlledItemId: string | null;
    qualidade: QualidadeDoLote[];
}

/** Erro de entrada (vira 400 na Edge). */
export class ErroDeRecebimento extends Error {}

const STATUS_CIF_QUE_RECEBE = ['Em Trânsito', 'Entregue'];

/** Pode registrar conferência neste status? */
export function podeReceber(status: string | null | undefined, ehFob: boolean): boolean {
    if (!status) return false;
    return ehFob ? status === 'Entregue' : STATUS_CIF_QUE_RECEBE.includes(status);
}

/** Por que não dá para receber (texto da tela/botão desligado), ou null. */
export function motivoParaNaoReceber(status: string | null | undefined, ehFob: boolean): string | null {
    if (podeReceber(status, ehFob)) return null;
    if (status === 'Recebido' || status === 'Divergência') return 'Este pedido já foi conferido.';
    if (status === 'Cancelado') return 'Pedido cancelado.';
    if (ehFob) return 'Registre a retirada antes de conferir.';
    return 'O fornecedor ainda não despachou este pedido.';
}

const arred = (n: number) => Math.round(n * 1e6) / 1e6;

const reprovadaPara = (lotes: Partial<LoteQueConta>[] | null | undefined, destino: DestinoDoLote) =>
    arred((lotes ?? []).reduce((s, l) => s + (l?.destino === destino ? (Number(l.quantidadeReprovada) || 0) : 0), 0));

/**
 * Quantidade que CONTA como recebida = recebida − devolvida − retida sem decisão
 * (aceito com restrição conta). Uma função só: o saldo daqui e o 3-Way Match
 * (`utils/recebidoPorItem.ts`) usam ela. Espelho SQL: `_recebimento_saldo_do_pedido.conta`.
 */
export function quantidadeQueConta(recebida: number, lotes: Partial<LoteQueConta>[] | null | undefined): number {
    return Math.max(0, arred((Number(recebida) || 0) - reprovadaPara(lotes, 'devolvido') - reprovadaPara(lotes, 'retido')));
}

/**
 * Saldo a receber de cada item (mesma ordem de `itens`): pedido − o que já
 * chegou em conferências PARCIAIS (só elas deixam o pedido aberto). Item de
 * conferência antiga sem índice casa pelo código, na ordem.
 * FVM: o devolvido volta a ser saldo (reposição pelo mesmo pedido); o retido sem
 * decisão NÃO volta (fica fora do saldo até decidir). Espelho SQL:
 * `_recebimento_saldo_do_pedido.saldo` = pedida − (recebida − devolvida).
 */
export function saldoPorItem(itens: ItemDoPedido[], anteriores: RecebimentoAnterior[]): number[] {
    const recebido = itens.map(() => 0);
    for (const r of anteriores) {
        if (r.status !== 'Parcial') continue;
        porItemDoPedido(itens, r, (i, it) => { recebido[i] += (Number(it.quantidadeRecebida) || 0) - reprovadaPara(it.lotes, 'devolvido'); });
    }
    return itens.map((p, i) => Math.max(0, arred((Number(p.quantity) || 0) - recebido[i])));
}

/**
 * Casa cada item de uma conferência gravada com o item do pedido (pelo índice; conferência antiga
 * sem índice casa pelo código, na ordem) — o mesmo casamento para o saldo e para o retido.
 */
function porItemDoPedido(itens: ItemDoPedido[], r: RecebimentoAnterior, fazer: (indice: number, it: ItemRecebidoAntes) => void): void {
    const usados = new Set<number>();
    for (const it of r.itens ?? []) {
        let i = typeof it.indice === 'number' && it.indice >= 0 && it.indice < itens.length ? it.indice : -1;
        if (i < 0) i = itens.findIndex((p, k) => !usados.has(k) && (p.code ?? '') === (it.code ?? ''));
        if (i < 0) continue;
        usados.add(i);
        fazer(i, it);
    }
}

/**
 * Quantidade RETIDA sem decisão nos lotes de um item já conferido (decidido, o lote vira
 * 'devolvido' ou 'aceito_restricao' e sai daqui). As telas mostram "retido aguardando decisão"
 * com ela, nunca "recebido".
 */
export function retidoSemDecisao(lotes: Partial<LoteQueConta>[] | null | undefined): number {
    return reprovadaPara(lotes, 'retido');
}

/** Retido sem decisão de cada item do pedido (mesma ordem de `itens`), somando todas as conferências. */
export function retidoPendentePorItem(itens: ItemDoPedido[], anteriores: RecebimentoAnterior[]): number[] {
    const retido = itens.map(() => 0);
    for (const r of anteriores) porItemDoPedido(itens, r, (i, it) => { retido[i] += retidoSemDecisao(it.lotes); });
    return retido.map(arred);
}

/**
 * Há material RETIDO sem decisão em alguma conferência já gravada do pedido? (lote com
 * destino 'retido' — decidido, ele vira 'devolvido' ou 'aceito_restricao'.) Com ele, a
 * conferência nova fica Parcial: o pedido só fecha depois da decisão da qualidade
 * (`quality_decidir_retido` fecha 'Entregue' → 'Recebido' quando o saldo zera).
 */
export function haRetidoPendente(anteriores: RecebimentoAnterior[]): boolean {
    return anteriores.some(r => (r.itens ?? []).some(it => retidoSemDecisao(it.lotes) > 0));
}

/** Texto do pedido sem saldo a receber que só espera a decisão do retido (telas de conferir). */
export const MOTIVO_AGUARDANDO_RETIDO = 'Aguardando a decisão da qualidade sobre o material retido.';

/**
 * Pedido sem saldo a receber e com retido sem decisão: não há o que conferir (a Edge recusaria com
 * "Não há saldo a receber") — a tela mostra `MOTIVO_AGUARDANDO_RETIDO` no lugar de "Conferir e receber".
 * A decisão (`quality_decidir_retido`) fecha o pedido ou devolve saldo.
 */
export function aguardandoDecisaoDoRetido(saldo: number[], anteriores: RecebimentoAnterior[]): boolean {
    return saldo.every(s => !(s > 0)) && haRetidoPendente(anteriores);
}

/** O que a regra precisa saber das conferências anteriores. */
export interface ContextoDoRecebimento {
    /** Há retido sem decisão numa conferência anterior (`haRetidoPendente(anteriores)`). */
    retidoAnterior?: boolean;
}

/**
 * As linhas da conferência: uma por item com saldo > 0, cada uma com a entrada
 * do mesmo índice. Lança `ErroDeRecebimento` em entrada inválida.
 */
export function montarLinhas(itens: ItemDoPedido[], saldo: number[], entradas: EntradaDoItem[]): LinhaDoRecebimento[] {
    if (!Array.isArray(entradas)) throw new ErroDeRecebimento('Conferência sem itens.');
    const porIndice = new Map<number, EntradaDoItem>();
    for (const e of entradas) {
        if (!e || !Number.isInteger(e.indice) || e.indice < 0 || e.indice >= itens.length) {
            throw new ErroDeRecebimento('Item da conferência não existe neste pedido.');
        }
        if (porIndice.has(e.indice)) throw new ErroDeRecebimento('Item conferido duas vezes.');
        if ((saldo[e.indice] ?? 0) <= 0) throw new ErroDeRecebimento(`O item ${e.indice + 1} já foi todo recebido.`);
        porIndice.set(e.indice, e);
    }
    const linhas: LinhaDoRecebimento[] = [];
    itens.forEach((p, i) => {
        const pedida = saldo[i] ?? 0;
        if (pedida <= 0) return;
        const e = porIndice.get(i);
        if (!e) throw new ErroDeRecebimento(`Falta conferir o item ${i + 1} (${p.description || p.code || 'sem descrição'}).`);
        const recebida = Number(e.recebida);
        if (!Number.isFinite(recebida) || recebida < 0) throw new ErroDeRecebimento(`Quantidade inválida no item ${i + 1}.`);
        if (recebida > pedida + 1e-9) throw new ErroDeRecebimento(`O item ${i + 1} recebeu mais do que o saldo (${pedida}).`);
        const falta = recebida < pedida - 1e-9;
        // 'reprovado' é problema da divergência (vem da ficha), nunca de quem confere.
        const problema = e.problema === 'faltando' || e.problema === 'quebrado' ? e.problema : null;
        if (e.problema != null && !problema) throw new ErroDeRecebimento(`Problema inválido no item ${i + 1}.`);
        const qualidade = Array.isArray(e.qualidade) ? e.qualidade : [];
        const restoDepois = !!e.restoDepois;
        if (restoDepois && !falta && reprovadaPara(qualidade, 'devolvido') <= 0) {
            throw new ErroDeRecebimento(`"O resto vem depois" só vale para item recebido a menor ou devolvido (item ${i + 1}).`);
        }
        if (restoDepois && problema) throw new ErroDeRecebimento(`Item ${i + 1}: marque problema OU "o resto vem depois", não os dois.`);
        const obs = typeof e.obs === 'string' && e.obs.trim() ? e.obs.trim().slice(0, 500) : null;
        linhas.push({
            indice: i, code: p.code ?? '', description: p.description ?? '', unit: p.unit ?? '',
            pedida, recebida, problema, restoDepois, obs,
            controlledItemId: typeof p.controlledItemId === 'string' && p.controlledItemId ? p.controlledItemId : null,
            qualidade,
        });
    });
    if (linhas.length === 0) throw new ErroDeRecebimento('Não há saldo a receber neste pedido.');
    return linhas;
}

const faltaNaLinha = (l: LinhaDoRecebimento) => l.recebida < l.pedida - 1e-9;
const devolvidaNaLinha = (l: LinhaDoRecebimento) => reprovadaPara(l.qualidade, 'devolvido');
const retidaNaLinha = (l: LinhaDoRecebimento) => reprovadaPara(l.qualidade, 'retido');
/** Falta (problema ou a menor sem "o resto vem depois") — divergência faltando/quebrado. */
const faltaDiverge = (l: LinhaDoRecebimento) => !!l.problema || (faltaNaLinha(l) && !l.restoDepois);
/** Devolvido sem "a reposição vem depois" — divergência 'reprovado'. */
const devolvidoDiverge = (l: LinhaDoRecebimento) => devolvidaNaLinha(l) > 0 && !l.restoDepois;
const divergeNaLinha = (l: LinhaDoRecebimento) => faltaDiverge(l) || devolvidoDiverge(l);

/** Retido sem decisão nesta conferência ou numa anterior. */
export function retidoPendenteNa(linhas: LinhaDoRecebimento[], ctx: ContextoDoRecebimento = {}): boolean {
    return !!ctx.retidoAnterior || linhas.some(l => retidaNaLinha(l) > 0);
}

/**
 * Retido pendente (nesta conferência ou numa anterior) ⇒ Parcial, e VENCE as divergências
 * (o núcleo recusa retido fora de Parcial; as divergências vão junto). Depois: divergência
 * ⇒ Divergência; a menor ou devolvido com "o resto vem depois" ⇒ Parcial.
 */
export function statusDoRecebimento(linhas: LinhaDoRecebimento[], ctx: ContextoDoRecebimento = {}): StatusDoRecebimento {
    if (retidoPendenteNa(linhas, ctx)) return 'Parcial';
    if (linhas.some(divergeNaLinha)) return 'Divergência';
    if (linhas.some(l => l.restoDepois && (faltaNaLinha(l) || devolvidaNaLinha(l) > 0))) return 'Parcial';
    return 'Recebido';
}

/** O pedido não tem status "Parcial" (CHECK do banco): fica "Entregue", a receber o resto. */
export function statusDoPedidoApos(st: StatusDoRecebimento): 'Entregue' | 'Recebido' | 'Divergência' {
    return st === 'Parcial' ? 'Entregue' : st;
}

export interface DivergenciaDoRecebimento {
    orderItemCode: string; description: string; unit: string; issue: Problema; quantity: number; notes: string | null;
}

/**
 * Divergências a abrir (`purchase_discrepancies`): só as linhas que divergem. Com retido
 * pendente (desta conferência ou de anterior) NENHUMA: a conferência é Parcial e o núcleo
 * devolve ao saldo o que faltou, chegou quebrado ou foi devolvido — com a divergência junto
 * ficaria aberto em dobro (decisão do usuário, 04/12). O devolvido
 * abre a 'reprovado' do item (com o código do item — o núcleo casa por ele) quando a
 * conferência FECHA (não Parcial): sem reposição, ou "com reposição" mas outro item diverge
 * — com o pedido fechado a reposição não vem (o núcleo recusa devolvido fora de Parcial sem
 * a 'reprovado' do item). Conferência Parcial (inclusive por retido pendente, desta ou de
 * conferência anterior) ⇒ o devolvido vira saldo e NÃO abre 'reprovado' — senão ficaria
 * aberto em dobro (saldo + divergência).
 */
export function divergenciasDe(linhas: LinhaDoRecebimento[], ctx: ContextoDoRecebimento = {}): DivergenciaDoRecebimento[] {
    if (retidoPendenteNa(linhas, ctx)) return [];
    const fecha = statusDoRecebimento(linhas, ctx) !== 'Parcial';
    return linhas.flatMap(l => {
        const out: DivergenciaDoRecebimento[] = [];
        if (faltaDiverge(l)) {
            out.push({
                orderItemCode: l.code, description: l.description, unit: l.unit,
                issue: l.problema ?? 'faltando',
                quantity: Math.max(0, arred(l.pedida - l.recebida)),
                notes: l.obs,
            });
        }
        if (devolvidaNaLinha(l) > 0 && fecha) {
            const problemas = l.qualidade
                .filter(q => q.destino === 'devolvido' && typeof q.problema === 'string' && q.problema.trim())
                .map(q => (q.problema as string).trim());
            out.push({
                orderItemCode: l.code, description: l.description, unit: l.unit,
                issue: 'reprovado',
                quantity: devolvidaNaLinha(l),
                notes: problemas.length > 0 ? problemas.join('; ').slice(0, 500) : l.obs,
            });
        }
        return out;
    });
}

/**
 * Rótulo do problema da divergência (`purchase_discrepancies.issue`), minúsculo — cabe no meio da
 * frase ("3 sc faltou", "20 sc reprovado"). Valor desconhecido sai como veio.
 */
export const ROTULO_DO_PROBLEMA: Record<Problema, string> = { faltando: 'faltou', quebrado: 'quebrado', reprovado: 'reprovado' };
export function rotuloDoProblema(issue: string | null | undefined): string {
    if (!issue) return '';
    return Object.prototype.hasOwnProperty.call(ROTULO_DO_PROBLEMA, issue) ? ROTULO_DO_PROBLEMA[issue as Problema] : issue;
}

/** Campo legado `purchase_orders.discrepancy_report` (exibição antiga). */
export function relatorioLegado(linhas: LinhaDoRecebimento[], ctx: ContextoDoRecebimento = {}) {
    const r = divergenciasDe(linhas, ctx).map(d => ({ code: d.orderItemCode, description: d.description, issue: d.issue, quantity: d.quantity }));
    return r.length > 0 ? r : null;
}

// ── FVM: a ficha do material (motivos = os textos do núcleo) ─────────────────────

export const MOTIVO_SO_APP_LOGADO = 'Confira este material pelo app logado ou no computador';
export const MOTIVO_SEM_NOTA_SEM_JUSTIFICATIVA = 'Sem nota fiscal: escreva a justificativa.';
export const MOTIVO_SEM_NOTA_FISCAL = 'Informe o número da nota fiscal ou marque "Sem nota fiscal" com a justificativa.';
/**
 * Só da tela (o núcleo não tem estes casos com texto próprio): material com ficha cujos itens não
 * vieram no `recebimento_abrir` sem o motivo do bloqueio (não deveria acontecer).
 */
export const MOTIVO_FICHA_NAO_VEIO = 'A ficha deste material não veio na conferência — feche e abra de novo.';
/**
 * Só da tela: item marcado com um material que o `recebimento_abrir` não devolveu (de outro SGQ,
 * não MATERIAL, apagado) — o núcleo recusaria (42501) sem pista do que fazer.
 */
export function motivoMaterialForaDoSgq(rotulo: string): string {
    return `O material controlado do ${rotulo} não está no sistema da qualidade desta organização — peça ao comprador para corrigir a marca no pedido.`;
}
const MOTIVOS_DA_NOTA = [MOTIVO_SEM_NOTA_SEM_JUSTIFICATIVA, MOTIVO_SEM_NOTA_FISCAL];

const preenchido = (v: unknown) => typeof v === 'string' && v.trim() !== '';
const mesmoId = (a: string | null | undefined, b: string | null | undefined) =>
    (a ?? '').toLowerCase() === (b ?? '').toLowerCase();

/** "item 3 (Cimento)" — o mesmo rótulo do núcleo nas mensagens. */
export function rotuloDoItem(indice: number, description?: string | null): string {
    const d = (description ?? '').trim();
    return `item ${indice + 1}${d ? ` (${d})` : ''}`;
}

/** Resultado da ficha pelas respostas: algum "não conforme" ⇒ reprovado. */
export function resultadoDaFicha(respostas: RespostaDoItemDaFicha[]): 'aprovado' | 'reprovado' {
    return respostas.some(r => r.responseStatus === 'nao_conforme') ? 'reprovado' : 'aprovado';
}

/** Motivos da NF do recibo (pedida quando há material com ficha). */
function motivosDaNota(nota: NotaDoRecibo | null | undefined): string[] {
    if (nota?.semNota) return preenchido(nota.semNotaJustificativa) ? [] : [MOTIVO_SEM_NOTA_SEM_JUSTIFICATIVA];
    return preenchido(nota?.notaFiscal) ? [] : [MOTIVO_SEM_NOTA_FISCAL];
}

/**
 * A ficha de UM lote está completa? Devolve os motivos (em português, os textos do
 * núcleo, na ordem em que ele confere); vazio = ok.
 *   • `itensDaFicha` = os itens ATIVOS da ficha do material; `null` = material SEM ficha
 *     (nada pedido — só não pode chegar ficha preenchida).
 *   • `lote` null = ficha ainda não aberta.
 *   • Pelo LINK, material com ficha é recusado com o motivo exato (o celular sem login
 *     nunca manda a ficha).
 *   • `rotulo` (opcional): "item 3 (Cimento)", para a mensagem sair igual à do núcleo.
 */
export function fichaMaterialCompleta(
    itensDaFicha: ItemDaFicha[] | null,
    lote: QualidadeDoLote | null,
    notaDoRecibo: NotaDoRecibo | null,
    origem: OrigemDoRecebimento,
    rotulo = 'item',
): string[] {
    if (itensDaFicha === null) {
        if (!lote) return [];
        const preenchida = (lote.fichaResultado ?? 'sem_ficha') !== 'sem_ficha'
            || (lote.respostas?.length ?? 0) > 0 || lote.destino != null || (Number(lote.quantidadeReprovada) || 0) !== 0;
        return preenchida ? [`O material do ${rotulo} não tem ficha de verificação — recarregue a conferência.`] : [];
    }
    if (origem === 'LINK') return [MOTIVO_SO_APP_LOGADO];

    const motivos: string[] = [];
    if (!lote) return [`Preencha a ficha de verificação do ${rotulo}.`, ...motivosDaNota(notaDoRecibo)];

    const resultado = lote.fichaResultado;
    if (resultado !== 'aprovado' && resultado !== 'reprovado') motivos.push(`Preencha a ficha de verificação do ${rotulo}.`);
    if (!lote.semLote && !preenchido(lote.lote)) motivos.push(`Informe o lote do ${rotulo} ou marque "A granel, sem lote".`);

    const respostas = Array.isArray(lote.respostas) ? lote.respostas : [];
    const validas = respostas.filter(r => r.responseStatus === 'conforme' || r.responseStatus === 'nao_conforme' || r.responseStatus === 'nao_aplicavel');
    const ids = validas.map(r => (r.checklistItemId ?? '').toLowerCase());
    const ativos = new Set(itensDaFicha.map(i => i.id.toLowerCase()));
    if (ids.length !== new Set(ids).size || ids.some(id => !ativos.has(id)) || [...ativos].some(id => !ids.includes(id))) {
        motivos.push(`Responda todos os itens da ficha de verificação do ${rotulo}.`);
    }
    if (validas.some(r => r.responseStatus === 'nao_aplicavel' && !preenchido(r.notes))) {
        motivos.push(`Ficha do ${rotulo}: "não se aplica" exige observação.`);
    }
    if (resultado === 'aprovado' || resultado === 'reprovado') {
        if (validas.some(r => r.responseStatus === 'nao_conforme') !== (resultado === 'reprovado')) {
            motivos.push(`O resultado da ficha do ${rotulo} não confere com as respostas.`);
        }
        const reprovada = Number(lote.quantidadeReprovada) || 0;
        if (resultado === 'reprovado' && (
            reprovada <= 0 || reprovada > (Number(lote.quantidade) || 0)
            || (lote.destino !== 'devolvido' && lote.destino !== 'retido')
            || !preenchido(lote.problema))) {
            motivos.push(`Item não conforme no ${rotulo}: informe a quantidade reprovada (até a do lote), o destino (Devolvido ou Retido aguardando decisão) e o problema.`);
        }
        if (resultado === 'aprovado' && (lote.destino != null || reprovada !== 0)) {
            motivos.push(`Ficha aprovada no ${rotulo} não tem quantidade reprovada nem destino.`);
        }
    }
    return [...motivos, ...motivosDaNota(notaDoRecibo)];
}

/**
 * A FVM da conferência inteira: motivos na ordem em que o núcleo confere (item a item;
 * a NF por último, uma vez). Vazio = ok. A tela mostra todos (botão desligado); a Edge
 * recusa com o primeiro — o mesmo texto que o núcleo daria.
 *   • `fichas`: material → itens ATIVOS da ficha (`null` = material sem ficha). Material
 *     fora do mapa: quem responde é o núcleo (material de outro SGQ → 42501).
 */
export function motivosDaFvm(
    linhas: LinhaDoRecebimento[],
    fichas: Record<string, ItemDaFicha[] | null>,
    nota: NotaDoRecibo | null,
    origem: OrigemDoRecebimento,
): string[] {
    const fichaDe = (id: string): ItemDaFicha[] | null | undefined => {
        const k = Object.keys(fichas).find(x => mesmoId(x, id));
        return k === undefined ? undefined : fichas[k];
    };
    const motivos: string[] = [];
    const daNota = new Set<string>();
    for (const l of linhas) {
        const rot = rotuloDoItem(l.indice, l.description);
        const lotes = l.qualidade;
        if (lotes.length === 0) {
            if (l.controlledItemId && l.recebida > 0) {
                const ficha = fichaDe(l.controlledItemId);
                // Material fora do mapa (outro SGQ, não MATERIAL): o núcleo responde.
                if (ficha === undefined) continue;
                motivos.push(origem === 'LINK' && Array.isArray(ficha)
                    ? MOTIVO_SO_APP_LOGADO
                    : `Item marcado como material controlado no pedido: confira o ${rot} com a ficha do material.`);
            }
            continue;
        }
        const material = lotes[0].controlledItemId;
        if (lotes.some(q => !mesmoId(q.controlledItemId, material))) {
            motivos.push(`Os lotes do ${rot} têm de ser de um material controlado só.`);
            continue;
        }
        if (l.controlledItemId && !mesmoId(material, l.controlledItemId)) {
            motivos.push(`Item marcado como material controlado no pedido: o material conferido no ${rot} não é o do pedido.`);
            continue;
        }
        if (lotes.some(q => !((Number(q.quantidade) || 0) > 0))) {
            motivos.push(`Quantidade de lote inválida no ${rot}.`);
            continue;
        }
        const soma = arred(lotes.reduce((s, q) => s + Number(q.quantidade), 0));
        if (soma !== arred(l.recebida)) {
            motivos.push(l.controlledItemId
                ? `Item marcado como material controlado no pedido: a ficha tem de cobrir toda a quantidade recebida do ${rot} (${soma} de ${arred(l.recebida)}).`
                : `Os lotes do ${rot} têm de somar a quantidade recebida (${soma} de ${arred(l.recebida)}).`);
            continue;
        }
        const ficha = fichaDe(material);
        if (ficha === undefined) continue;
        for (const q of lotes) {
            for (const m of fichaMaterialCompleta(ficha, q, nota, origem, rot)) {
                if (MOTIVOS_DA_NOTA.includes(m)) daNota.add(m);
                else motivos.push(m);
            }
            if (ficha !== null && origem === 'LINK') break;
        }
    }
    // Sem repetição (material sem ficha com vários lotes daria o mesmo motivo por lote).
    return [...new Set(motivos), ...daNota];
}

/** Caminho fixo da foto do comprovante no bucket `receipts` (pasta = pedido). */
export function caminhoDoComprovante(orderId: string, receiptId: string): string {
    return `${orderId}/receipt_${receiptId}.jpg`;
}

/** Texto do botão de confirmar, pelo status que vai ser gravado. */
export function rotuloDoConfirmar(st: StatusDoRecebimento): string {
    if (st === 'Recebido') return 'Confirmar recebimento total';
    if (st === 'Parcial') return 'Registrar recebimento parcial';
    return 'Registrar com divergências';
}
