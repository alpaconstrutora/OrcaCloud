// @ts-ignore
import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
// @ts-ignore
import { createClient } from "https://esm.sh/@supabase/supabase-js@2"
import { chamadaDeCron, exigirMembro, respostaDeErro } from "../_shared/auth.ts"
import { escapeHtml } from "../_shared/html.ts"
import {
    comandoIdDaRegua, diasDoVencimento, planoDeEnvios, renderizar, telefoneDaPessoa, variaveisDoItem,
    type AlvoRegua, type CanalRegua, type EtapaRegua, type ItemRegua,
} from "../_shared/reguaCobranca.ts"
import { chatIdDoTelefone } from "../../../utils/whatsappOpenwa.ts"

/**
 * dunning-notifier — executor das RÉGUAS DE COBRANÇA (plano docs/planos/2026-11-29-reguas-cobranca.md).
 *
 * De hora em hora (job `dunning-notifier-hourly`), para cada régua ATIVA, manda as etapas cuja hora
 * (`trigger_hour`, Brasília) é a de agora e cujo dia (offset antes/depois do vencimento, com
 * repetição opcional) é hoje. Alvos:
 *   • titulo_receber — títulos a receber em aberto; destinatário = o CLIENTE do título (clients por
 *     party_id). Sem e-mail/telefone do cliente o envio NÃO sai e o histórico registra
 *     `sem_contato` — antes caía no primeiro membro da org (63 de 80 e-mails foram para a equipe).
 *   • tarefa_equipe — tarefas de equipe abertas; destinatário = login do colaborador, senão o dono.
 *   • conta_pagar — contas a pagar pendentes; destinatários = os usuários escolhidos na régua (só
 *     quem ainda é membro da org).
 * Canais: e-mail (Resend) e WhatsApp do ÒPURA (fila do OpenWA — nunca a API da Meta), quando a org
 * usa o OpenWA e o destinatário tem telefone.
 * Idempotência: um evento por (etapa, item, ocorrência, canal, destinatário) — UNIQUE no banco.
 * E-mail que falhou é tentado de novo nas horas seguintes do MESMO dia.
 *
 * Modo manual ("Executar agora"): JWT de membro da org do body; ignora a hora.
 */

declare const Deno: { env: { get(key: string): string | undefined } };

// deno-lint-ignore no-explicit-any
type Admin = any;

const corsHeaders = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });

interface Regua { id: string; organization_id: string; nome: string; alvo: AlvoRegua; destinatarios: string[] | null }
interface Etapa extends EtapaRegua {
    regua_id: string; name: string; trigger_hour: number; canais: CanalRegua[] | null;
    subject_template: string; body_template: string; whatsapp_template: string | null;
}
interface Destino { email: string | null; telefone: string | null; nome: string | null }
interface Item extends ItemRegua {
    organization_id: string;
    valor: number | null; descricao: string | null; projeto: string | null;
    nome: string | null; fornecedor: string | null; tarefa: string | null;
    destinos: Destino[];
    transacao: string | null;
}

/** Uma vez por janela de 366 dias para cada lado: cobre qualquer offset e repetição de até um ano. */
function janela(hoje: string, dias: number): string {
    const d = new Date(`${hoje}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + dias);
    return d.toISOString().slice(0, 10);
}

function hojeBrasilia(agora: Date): string {
    return agora.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
}

function dataBrasiliaDe(instante: string): string {
    return new Date(instante).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
}

/** Contato de uma pessoa (usuário do app): e-mail do login; telefone membro → perfil → colaborador. */
async function contatoDoUsuario(admin: Admin, cache: Map<string, Destino>, org: string, userId: string): Promise<Destino> {
    const chave = `${org}:${userId}`;
    const ja = cache.get(chave);
    if (ja) return ja;
    const [auth, membro, perfil, colaborador] = await Promise.all([
        admin.auth.admin.getUserById(userId),
        admin.from('organization_members').select('name, phone').eq('organization_id', org).eq('user_id', userId).limit(1).maybeSingle(),
        admin.from('profiles').select('name, phone').eq('id', userId).maybeSingle(),
        admin.from('employees').select('name, phone').eq('user_id', userId).not('phone', 'is', null).limit(1).maybeSingle(),
    ]);
    const destino: Destino = {
        email: auth?.data?.user?.email ?? null,
        telefone: telefoneDaPessoa({ membro: membro.data?.phone, perfil: perfil.data?.phone, colaborador: colaborador.data?.phone }),
        nome: membro.data?.name ?? perfil.data?.name ?? colaborador.data?.name ?? null,
    };
    cache.set(chave, destino);
    return destino;
}

async function nomesDeProjetos(admin: Admin, ids: string[]): Promise<Map<string, string>> {
    const m = new Map<string, string>();
    if (ids.length === 0) return m;
    const { data } = await admin.from('projects').select('id, name').in('id', ids);
    for (const p of data ?? []) m.set(p.id, p.name ?? '');
    return m;
}

/** Itens em aberto do alvo da régua, com quem recebe. */
async function carregarItens(admin: Admin, regua: Regua, hoje: string, contatos: Map<string, Destino>): Promise<Item[]> {
    const de = janela(hoje, -366), ate = janela(hoje, 366);

    if (regua.alvo === 'titulo_receber') {
        const { data, error } = await admin.from('internal_transactions')
            .select('id, organization_id, amount, description, party_id, party_name, project_id, due_date, status, business_status')
            .eq('organization_id', regua.organization_id).eq('direction', 'CREDIT')
            .neq('status', 'CANCELLED').not('business_status', 'in', '(RECEBIDO,CANCELADO,RENEGOCIADO)')
            .gte('due_date', de).lte('due_date', ate).limit(5000);
        if (error) throw new Error(`títulos a receber: ${error.message}`);
        const linhas = data ?? [];
        const clientesIds = [...new Set(linhas.map((l: { party_id: string | null }) => l.party_id).filter(Boolean))] as string[];
        const clientes = new Map<string, { name: string | null; email: string | null; phone: string | null }>();
        for (let i = 0; i < clientesIds.length; i += 200) {
            const { data: cs } = await admin.from('clients').select('id, name, email, phone')
                .eq('organization_id', regua.organization_id).in('id', clientesIds.slice(i, i + 200));
            for (const c of cs ?? []) clientes.set(c.id, c);
        }
        const projetos = await nomesDeProjetos(admin, [...new Set(linhas.map((l: { project_id: string | null }) => l.project_id).filter(Boolean))] as string[]);
        return linhas.map((l: Record<string, string | number | null>) => {
            const c = l.party_id ? clientes.get(String(l.party_id)) : undefined;
            const email = (c?.email ?? '').trim() || null;
            const telefone = (c?.phone ?? '').trim() || null;
            return {
                id: String(l.id), organization_id: regua.organization_id, vencimento: String(l.due_date ?? ''),
                status: l.status as string, business_status: l.business_status as string,
                valor: Number(l.amount) || 0, descricao: (l.description as string) ?? null,
                projeto: l.project_id ? projetos.get(String(l.project_id)) ?? null : null,
                nome: c?.name ?? (l.party_name as string) ?? null, fornecedor: null, tarefa: null,
                destinos: email || telefone ? [{ email, telefone, nome: c?.name ?? null }] : [],
                transacao: String(l.id),
            };
        });
    }

    if (regua.alvo === 'conta_pagar') {
        const { data, error } = await admin.from('internal_transactions')
            .select('id, organization_id, amount, description, party_name, project_id, due_date, status, business_status')
            .eq('organization_id', regua.organization_id).eq('direction', 'DEBIT').eq('status', 'PENDING')
            .gte('due_date', de).lte('due_date', ate).limit(5000);
        if (error) throw new Error(`contas a pagar: ${error.message}`);
        // Só quem a régua escolheu E ainda é membro da org.
        const escolhidos = (regua.destinatarios ?? []).filter(Boolean);
        let membros: string[] = [];
        if (escolhidos.length) {
            const { data: ms } = await admin.from('organization_members').select('user_id')
                .eq('organization_id', regua.organization_id).in('user_id', escolhidos);
            membros = [...new Set((ms ?? []).map((m: { user_id: string }) => m.user_id))] as string[];
        }
        const destinos = await Promise.all(membros.map(u => contatoDoUsuario(admin, contatos, regua.organization_id, u)));
        const linhas = data ?? [];
        const projetos = await nomesDeProjetos(admin, [...new Set(linhas.map((l: { project_id: string | null }) => l.project_id).filter(Boolean))] as string[]);
        return linhas.map((l: Record<string, string | number | null>) => ({
            id: String(l.id), organization_id: regua.organization_id, vencimento: String(l.due_date ?? ''),
            status: l.status as string, business_status: l.business_status as string,
            valor: Number(l.amount) || 0, descricao: (l.description as string) ?? null,
            projeto: l.project_id ? projetos.get(String(l.project_id)) ?? null : null,
            nome: null, fornecedor: (l.party_name as string) ?? null, tarefa: null,
            destinos, transacao: String(l.id),
        }));
    }

    // tarefa_equipe: com colaborador responsável ou num espaço (a agenda pessoal fica fora)
    const { data, error } = await admin.from('tasks')
        .select('id, org_id, user_id, title, description, due_date, status, assignee_employee_id, space_id, employees:assignee_employee_id(user_id)')
        .eq('org_id', regua.organization_id).eq('status', 'open').not('due_date', 'is', null)
        .or('assignee_employee_id.not.is.null,space_id.not.is.null')
        .gte('due_date', `${de}T00:00:00Z`).lte('due_date', `${ate}T23:59:59Z`).limit(5000);
    if (error) throw new Error(`tarefas: ${error.message}`);
    const itens: Item[] = [];
    for (const t of data ?? []) {
        const responsavel: string = t.employees?.user_id ?? t.user_id;
        const destino = responsavel ? await contatoDoUsuario(admin, contatos, regua.organization_id, responsavel) : null;
        itens.push({
            id: t.id, organization_id: regua.organization_id, vencimento: dataBrasiliaDe(t.due_date),
            status: t.status, business_status: null, valor: null, descricao: t.description ?? null, projeto: null,
            nome: destino?.nome ?? null, fornecedor: null, tarefa: t.title ?? null,
            destinos: destino ? [destino] : [], transacao: null,
        });
    }
    return itens;
}

serve(async (req: Request) => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const resendApiKey   = Deno.env.get('RESEND_API_KEY') ?? '';
    const fromEmail      = Deno.env.get('REPORT_FROM_EMAIL') ?? 'cobranca@opura.com.br';
    const supabaseUrl    = Deno.env.get('SUPABASE_URL') ?? '';
    const anonKey        = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

    if (!resendApiKey) return json({ error: 'RESEND_API_KEY não configurada.' }, 503);

    const authHeader = req.headers.get('Authorization') ?? '';
    // Cron compara com CRON_SECRET (ver _shared/auth.ts). O caminho manual: JWT do usuário,
    // validado em getUser(), e o chamador precisa ser MEMBRO do organization_id do body.
    const isCron = chamadaDeCron(req);

    const admin = createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });

    let manualOrgId: string | null = null;
    if (!isCron) {
        const userClient = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: authHeader } } });
        const { data: { user }, error: authErr } = await userClient.auth.getUser();
        if (authErr || !user) return json({ error: 'Unauthorized' }, 401);
        try { manualOrgId = (await req.json())?.organization_id ?? null; } catch { /* body vazio */ }
        if (!manualOrgId) return json({ error: 'organization_id obrigatório no modo manual.' }, 400);
        // Autenticar não basta: as consultas abaixo rodam como service_role e a mensagem sai para os
        // devedores da org do body. Fica DEPOIS do getUser()/400 de propósito: a sonda de
        // scripts/check-rls-postura.sh manda '{}' sem token e espera 401.
        const vinculo = await exigirMembro(req, manualOrgId);
        if (!vinculo.ok) return respostaDeErro(vinculo, corsHeaders);
    } else {
        try { manualOrgId = (await req.json())?.organization_id ?? null; } catch { /* body vazio */ }
    }

    const agora = new Date();
    const hoje = hojeBrasilia(agora);
    const hora = isCron
        ? parseInt(agora.toLocaleTimeString('en-US', { timeZone: 'America/Sao_Paulo', hour12: false, hour: '2-digit' }), 10) % 24
        : -1; // manual: ignora a hora

    // Réguas ativas e as etapas ativas delas (na hora de agora, no cron)
    let qReguas = admin.from('dunning_reguas').select('id, organization_id, nome, alvo, destinatarios').eq('ativa', true);
    if (manualOrgId) qReguas = qReguas.eq('organization_id', manualOrgId);
    const { data: reguas, error: eReguas } = await qReguas;
    if (eReguas) return json({ error: eReguas.message }, 500);
    if (!reguas?.length) return json({ message: 'Nenhuma régua ativa.', hoje, hora });

    let qEtapas = admin.from('dunning_rules')
        .select('id, regua_id, organization_id, name, days_offset, trigger_hour, canais, subject_template, body_template, whatsapp_template, repetir_a_cada_dias, repetir_vezes')
        .eq('is_active', true).in('regua_id', reguas.map((r: Regua) => r.id));
    if (hora >= 0) qEtapas = qEtapas.eq('trigger_hour', hora);
    const { data: etapas, error: eEtapas } = await qEtapas;
    if (eEtapas) return json({ error: eEtapas.message }, 500);
    if (!etapas?.length) return json({ message: 'Nenhuma etapa nesta hora.', hoje, hora });

    const { data: usos } = await admin.from('wa_uso_por_org').select('organization_id');
    const usaWhatsapp = new Set((usos ?? []).map((u: { organization_id: string }) => u.organization_id));
    const empresas = new Map<string, string>();
    const contatos = new Map<string, Destino>();
    const totais = { enviados: 0, na_fila: 0, sem_contato: 0, falhas: 0, ja_feitos: 0 };
    const erros: string[] = [];

    /**
     * Reserva o envio (INSERT do evento; a UNIQUE impede o repetido). Devolve o id do evento, ou
     * null se já foi feito — salvo e-mail que falhou HOJE, que é tentado de novo.
     */
    async function reservar(linha: Record<string, unknown>): Promise<string | null> {
        const { data, error } = await admin.from('dunning_events').insert(linha).select('id').single();
        if (!error && data?.id) return data.id;
        if (error?.code !== '23505') throw new Error(`histórico: ${error?.message}`);
        const { data: ja } = await admin.from('dunning_events').select('id, status, sent_at')
            .eq('rule_id', linha.rule_id).eq('entidade_tipo', linha.entidade_tipo).eq('entidade_id', linha.entidade_id)
            .eq('ocorrencia', linha.ocorrencia).eq('channel', linha.channel).eq('destinatario', linha.destinatario).maybeSingle();
        if (ja && ja.status === 'failed' && linha.channel === 'email' && ja.sent_at && dataBrasiliaDe(ja.sent_at) === hoje) return ja.id;
        totais.ja_feitos++;
        return null;
    }

    for (const regua of reguas as Regua[]) {
        const dela = (etapas as Etapa[]).filter(e => e.regua_id === regua.id);
        if (!dela.length) continue;
        let itens: Item[];
        try {
            itens = await carregarItens(admin, regua, hoje, contatos);
        } catch (e) {
            erros.push(`${regua.nome}: ${e instanceof Error ? e.message : String(e)}`);
            continue;
        }
        if (!empresas.has(regua.organization_id)) {
            const { data: o } = await admin.from('organizations').select('name').eq('id', regua.organization_id).maybeSingle();
            empresas.set(regua.organization_id, (o?.name ?? '').replace(/\s+/g, ' ').trim());
        }
        const empresa = empresas.get(regua.organization_id) ?? '';

        for (const { etapa, item, ocorrencia } of planoDeEnvios(regua.alvo, dela, itens, hoje)) {
            const delta = diasDoVencimento(hoje, item.vencimento);
            const base = {
                organization_id: regua.organization_id, rule_id: etapa.id, entidade_tipo: regua.alvo, entidade_id: item.id,
                ocorrencia, party_name: item.nome ?? item.fornecedor ?? item.tarefa, amount: item.valor, due_date: item.vencimento,
                // transaction_id fica nulo: a UNIQUE antiga (transaction_id, rule_id) não deixaria a repetição
                // nem o 2º canal. O item é entidade_tipo + entidade_id.
                transaction_id: null,
            };
            for (const canal of (etapa.canais?.length ? etapa.canais : ['email']) as CanalRegua[]) {
                const destinos = item.destinos.filter(d => (canal === 'email' ? !!d.email : !!chatIdDoTelefone(d.telefone)));
                const canalAtivo = canal === 'email' || usaWhatsapp.has(regua.organization_id);
                if (!canalAtivo) continue;   // org não usa o WhatsApp do ÒPURA: o canal não se aplica
                if (destinos.length === 0) {
                    try {
                        const id = await reservar({ ...base, channel: canal, destinatario: '', status: 'sem_contato',
                            error_message: canal === 'email' ? 'sem e-mail cadastrado' : 'sem telefone cadastrado' });
                        if (id) totais.sem_contato++;
                    } catch (e) { erros.push(String(e)); }
                    continue;
                }
                for (const d of destinos) {
                    const vars = variaveisDoItem(regua.alvo, {
                        nome: item.nome, responsavel: d.nome ?? item.nome, tarefa: item.tarefa, fornecedor: item.fornecedor,
                        valor: item.valor, vencimento: item.vencimento, descricao: item.descricao, projeto: item.projeto, empresa,
                    }, delta);
                    try {
                        if (canal === 'email') {
                            const id = await reservar({ ...base, channel: 'email', destinatario: d.email, recipient_email: d.email,
                                status: 'failed', error_message: 'enviando' });
                            if (!id) continue;
                            const res = await fetch('https://api.resend.com/emails', {
                                method: 'POST',
                                headers: { 'Authorization': `Bearer ${resendApiKey}`, 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                    from: fromEmail, to: [d.email],
                                    // Assunto é texto puro (sem escape, senão apareceria `&amp;`); corpo é HTML.
                                    subject: renderizar(etapa.subject_template, vars),
                                    html: renderizar(etapa.body_template, vars, escapeHtml),
                                }),
                            });
                            const ok = res.ok;
                            await admin.from('dunning_events').update({
                                status: ok ? 'sent' : 'failed',
                                error_message: ok ? null : `Resend ${res.status}: ${(await res.text()).slice(0, 300)}`,
                                sent_at: new Date().toISOString(),
                            }).eq('id', id);
                            if (ok) totais.enviados++; else totais.falhas++;
                        } else {
                            const chatId = chatIdDoTelefone(d.telefone);
                            const telefone = chatId.replace(/@c\.us$/, '');
                            const id = await reservar({ ...base, channel: 'whatsapp', destinatario: telefone, status: 'na_fila' });
                            if (!id) continue;
                            const corpo = renderizar(etapa.whatsapp_template || etapa.subject_template, vars).trim();
                            const { data: fila, error: eFila } = await admin.from('wa_mensagens').insert({
                                organization_id: regua.organization_id, direcao: 'saida', telefone, chat_id_remoto: chatId,
                                // O número do ÒPURA é da plataforma: a mensagem abre com a empresa (como o pedido).
                                texto: `*${empresa || 'ÒPURA'}*\n\n${corpo}`,
                                status: 'pendente', comando_id: comandoIdDaRegua(id),
                                entidade_tipo: 'dunning_event', entidade_id: id, criado_por: null,
                            }).select('id').single();
                            if (eFila && eFila.code !== '23505') {
                                await admin.from('dunning_events').update({ status: 'failed', error_message: `fila do WhatsApp: ${eFila.message}` }).eq('id', id);
                                totais.falhas++;
                            } else {
                                if (fila?.id) await admin.from('dunning_events').update({ wa_mensagem_id: fila.id }).eq('id', id);
                                totais.na_fila++;
                            }
                        }
                    } catch (e) {
                        erros.push(e instanceof Error ? e.message : String(e));
                        totais.falhas++;
                    }
                }
            }
        }
    }

    console.log(`[dunning-notifier] ${hoje} hora=${hora} cron=${isCron} org=${manualOrgId ?? 'todas'}`, totais, erros.slice(0, 5));
    // Compatível com o "Executar agora" de hoje (totalSent/totalSkipped/totalFailed).
    return json({
        hoje, hora, ...totais, erros: erros.slice(0, 20),
        totalSent: totais.enviados + totais.na_fila, totalSkipped: totais.sem_contato + totais.ja_feitos, totalFailed: totais.falhas,
    });
});
