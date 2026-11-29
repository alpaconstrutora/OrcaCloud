/**
 * Permissão "Cobrança automática · editar" — quem grava as réguas de cobrança e as etapas delas
 * (Financeiro › Cobrança automática: clientes e contas a pagar; Configurações › Rotinas automáticas: tarefas).
 * Plano: docs/planos/2026-11-29-reguas-cobranca.md (entrega 3).
 *
 * É a MESMA conta do banco (`_cobranca_pode_editar`, migration aplicar_20271129981000), que é o
 * efetivo de Minha organização › Usuários (`effectivePerms` = `getDefaultPermissions(role)` + o
 * gravado, components/OrganizationUsers.tsx):
 *   - superadmin (`temAcessoTotal`, a lista de `public.superadmins`) — sempre;
 *   - `canEditDunning` gravado decide: true pode, false não pode;
 *   - sem nada gravado vale o papel: owner/admin podem (o padrão deles liga tudo), member/viewer não.
 * A tela só espelha; quem barra a gravação é a RLS.
 */
import type { Organization } from '../types';
import { temAcessoTotal } from '../lib/acessoTotal';
import { vinculosDoUsuario } from './modulosPermitidos';

type Permissoes = Record<string, unknown> | null | undefined;

/** O valor gravado lido como o banco lê (`permissions ->> 'canEditDunning'`, sem caixa). */
function gravado(v: unknown): boolean | null {
    const s = String(v ?? '').trim().toLowerCase();
    if (s === 'true') return true;
    if (s === 'false') return false;
    return null;
}

export function podeEditarCobranca(args: {
    /** Papel do usuário NA organização (`owner`/`admin`/`member`/`viewer`); null = não é membro. */
    papel: string | null | undefined;
    permissoes: Permissoes;
    acessoTotal: boolean;
}): boolean {
    if (args.acessoTotal) return true;
    if (!args.papel) return false;
    const g = gravado(args.permissoes?.canEditDunning);
    if (g !== null) return g;
    return args.papel === 'owner' || args.papel === 'admin';
}

/** As organizações (ids, na ordem da lista) em que o e-mail pode editar a cobrança. */
export function orgsQueEditaCobranca(organizations: Organization[], email: string | null | undefined): string[] {
    if (!email) return [];
    if (temAcessoTotal(email)) return organizations.map(o => o.id);
    return vinculosDoUsuario(organizations, email)
        .filter(v => podeEditarCobranca({
            papel: v.member.role,
            permissoes: v.member.permissions as unknown as Record<string, unknown> | undefined,
            acessoTotal: false,
        }))
        .map(v => v.org.id);
}

export const MOTIVO_SEM_EDICAO_COBRANCA =
    'Você pode consultar, mas não editar: peça a permissão "Cobrança automática · editar" a um administrador da organização (Minha organização › Usuários).';
