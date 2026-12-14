import React from 'react';
import { Loader2 } from 'lucide-react';
import { useOrgContext } from '../../hooks/useOrgContext';
import { useImovibPermissaoPorOrg } from '../../hooks/useImovibEdicao';
import { useStore } from '../../store/useStore';
import { imovibService } from '../../services/imovibService';
import type { ImovibStudy } from '../../types/imovib';

/**
 * O estudo de viabilidade que recebe o que o Market envia (plano
 * docs/planos/2026-12-14-imovib-mercado-do-painel.md): leituras do Painel (F2) e
 * anúncios como comparáveis (F3). Um lugar só para os dois Sheets.
 *
 * Os estudos vêm da organização do topo; em "Todas", de todas as do usuário
 * (REGRA #5: ler nunca bloqueia) — o estudo já tem dona, não há o que perguntar.
 * Estudo sem permissão de edição aparece desligado, com o motivo.
 * Um estudo editável só: já vem escolhido.
 */
const CAMPO = 'h-9 w-full px-3 bg-white border border-gray-300 enabled:hover:border-gray-400 rounded-[6px] text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500';

export function useEstudoDeDestino(): { estudo: ImovibStudy | null; campo: React.ReactNode } {
    const { orgId, isAllOrgs } = useOrgContext();
    const organizations = useStore(s => s.organizations);
    const avaliar = useImovibPermissaoPorOrg();

    const [estudos, setEstudos] = React.useState<ImovibStudy[] | null>(null);
    const [erro, setErro] = React.useState<string | null>(null);
    const [tentativa, setTentativa] = React.useState(0);
    const [estudoId, setEstudoId] = React.useState('');

    React.useEffect(() => {
        let vivo = true;
        setEstudos(null);
        setErro(null);
        imovibService.getStudies(orgId ?? undefined)
            .then(ls => { if (vivo) setEstudos([...ls].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))); })
            .catch(e => { if (vivo) setErro((e as Error).message); });
        return () => { vivo = false; };
    }, [orgId, tentativa]);

    const nomeDaOrg = (id: string | undefined) => organizations.find(o => o.id === id)?.name ?? 'Organização não identificada';
    const comPermissao = React.useMemo(
        () => (estudos ?? []).map(e => ({ e, edicao: avaliar(e.organization_id) })),
        [estudos, avaliar],
    );
    const editaveis = comPermissao.filter(x => x.edicao.pode);
    const soLeitura = comPermissao.filter(x => !x.edicao.pode);
    React.useEffect(() => {
        if (!estudoId && editaveis.length === 1) setEstudoId(editaveis[0].e.id);
    }, [editaveis, estudoId]);

    const campo = (
        <div className="space-y-1">
            <label htmlFor="enviar-estudo" className="block text-xs font-semibold text-slate-500">Estudo de destino</label>
            {erro ? (
                <p className="text-sm text-red-700">
                    Não foi possível ler os estudos: {erro}{' '}
                    <button type="button" className="font-medium text-blue-600 hover:text-blue-800" onClick={() => setTentativa(t => t + 1)}>Tentar de novo</button>
                </p>
            ) : estudos == null ? (
                <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="w-4 h-4 animate-spin" /> Lendo os estudos de viabilidade…</p>
            ) : estudos.length === 0 ? (
                <p className="text-sm text-slate-600">
                    {isAllOrgs ? 'Nenhum estudo de viabilidade nas suas organizações.' : `Nenhum estudo de viabilidade em ${nomeDaOrg(orgId ?? undefined)}.`} Crie o estudo em Incorporação › Estudos de Viabilidade.
                </p>
            ) : (
                <>
                    <select id="enviar-estudo" value={estudoId} onChange={e => setEstudoId(e.target.value)} className={CAMPO}>
                        <option value="">Escolha o estudo…</option>
                        {comPermissao.map(({ e, edicao }) => (
                            <option key={e.id} value={e.id} disabled={!edicao.pode}>
                                {e.name}{isAllOrgs ? ` · ${nomeDaOrg(e.organization_id)}` : ''}{edicao.pode ? '' : ' (só leitura)'}
                            </option>
                        ))}
                    </select>
                    {soLeitura.length > 0 && (
                        <p className="text-xs text-amber-700">
                            {soLeitura.length === 1 ? '1 estudo está' : `${soLeitura.length} estudos estão`} só para leitura: {soLeitura[0].edicao.motivo}
                        </p>
                    )}
                </>
            )}
        </div>
    );

    return { estudo: estudos?.find(e => e.id === estudoId) ?? null, campo };
}
