import React from 'react';
import { useStore } from '../store/useStore';
import { orgsQueEditaCobranca } from '../utils/permissaoCobranca';

/**
 * Em quais organizações o usuário logado pode editar a cobrança automática
 * (regra em utils/permissaoCobranca.ts, a mesma do banco). Organização do registro, não do topo:
 * em "Todas", cada linha vale pela organização dela.
 */
export function usePermissaoCobranca() {
    const organizations = useStore(s => s.organizations);
    const emailDaSessao = useStore(s => s.session?.user?.email);
    const emailDoPerfil = useStore(s => s.currentProfile?.email);
    const email = emailDaSessao ?? emailDoPerfil ?? null;
    return React.useMemo(() => {
        const editaveis = new Set(orgsQueEditaCobranca(organizations, email));
        return {
            editaveis,
            /** Pode editar a cobrança NESTA organização. */
            podeNaOrg: (orgId: string | null | undefined) => !!orgId && editaveis.has(orgId),
            /** Pode editar em pelo menos uma organização (a folha Rotinas automáticas aparece). */
            algumaOrg: editaveis.size > 0,
        };
    }, [organizations, email]);
}
