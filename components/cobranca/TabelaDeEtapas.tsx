import React from 'react';
import { ListChecks } from 'lucide-react';
import StandardTable, { StandardTableColumn } from '../ui/StandardTable';
import TableSwitch from '../ui/TableSwitch';
import ActionIconButton from '../ui/ActionIconButton';
import type { EtapaCobranca } from '../../services/dunningService';
import { resumoDaEtapa, type AlvoRegua } from '../../utils/reguaCobranca';

/**
 * As etapas de uma régua, em ordem de calendário — a mesma tabela em Financeiro › Cobrança automática
 * (Clientes e Contas a pagar) e no Sheet das réguas de tarefas em Configurações › Rotinas automáticas.
 * Plano: docs/planos/2026-11-29-reguas-cobranca.md (entrega 3).
 *
 * Clicar na linha abre a etapa (§9.1); sem permissão ela abre só para ler. Excluir e ligar/desligar
 * ficam desligados com o motivo (o invólucro leva o `title`: o botão desligado não recebe o mouse).
 */

interface Props {
    storageKey: string;
    alvo: AlvoRegua;
    etapas: EtapaCobranca[];
    loading?: boolean;
    /** null = pode; texto = por que não pode (vale por etapa: em "Todas", cada uma pela sua organização). */
    motivoSemEdicao: (e: EtapaCobranca) => string | null;
    onAbrir: (e: EtapaCobranca) => void;
    onExcluir: (e: EtapaCobranca) => void;
    onAlternar: (e: EtapaCobranca) => void;
    /** Etapas com gravação em andamento (interruptor ocupado). */
    gravando?: Set<string>;
    /** Coluna Organização (topo em "Todas"). */
    nomeDaOrg?: (orgId: string) => string;
    /** Tabela dentro de Sheet (§6.9). */
    dense?: boolean;
    bare?: boolean;
    toolbarRight?: React.ReactNode;
    empty: { title: string; subtitle?: string; acao?: { rotulo: string; onClick: () => void; desligadoPor?: string } };
}

export default function TabelaDeEtapas({
    storageKey, alvo, etapas, loading, motivoSemEdicao, onAbrir, onExcluir, onAlternar, gravando, nomeDaOrg, dense, bare, toolbarRight, empty,
}: Props) {
    const columns = React.useMemo<StandardTableColumn[]>(() => [
        { key: 'etapa', label: 'Etapa', sortable: true, width: dense ? 200 : 260 },
        { key: 'quando', label: 'Quando e como', sortable: true, width: dense ? 300 : 420 },
        { key: 'ativa', label: 'Situação', sortable: true, width: 130 },
        ...(nomeDaOrg ? [{ key: 'org', label: 'Organização', sortable: true, width: 180 }] : []),
    ], [dense, nomeDaOrg]);

    const renderCell = (key: string, e: EtapaCobranca): React.ReactNode => {
        switch (key) {
            case 'etapa':
                return <span className="block truncate text-sm font-normal text-gray-700" title={e.name}>{e.name}</span>;
            case 'quando':
                return <span className="block text-sm font-normal text-gray-600">{resumoDaEtapa(e, alvo)}</span>;
            case 'ativa': {
                const motivo = motivoSemEdicao(e);
                const ocupado = !!e.id && !!gravando?.has(e.id);
                return (
                    <TableSwitch
                        checked={e.is_active}
                        onChange={() => onAlternar(e)}
                        onLabel="Ligada"
                        offLabel="Desligada"
                        ariaLabel={`Etapa ${e.name}`}
                        disabled={!!motivo || ocupado}
                        title={motivo ?? (ocupado ? 'Gravando…' : e.is_active ? 'Desligar esta etapa' : 'Ligar esta etapa')}
                    />
                );
            }
            case 'org':
                return <span className="block truncate text-sm font-normal text-gray-700">{nomeDaOrg?.(e.organization_id) ?? '—'}</span>;
            default:
                return null;
        }
    };

    const sortValue = (key: string, e: EtapaCobranca) => {
        switch (key) {
            case 'etapa': return e.name;
            case 'quando': return e.days_offset * 100 + e.trigger_hour;
            case 'ativa': return e.is_active ? 1 : 0;
            case 'org': return nomeDaOrg?.(e.organization_id) ?? '';
            default: return null;
        }
    };

    return (
        <StandardTable<EtapaCobranca>
            storageKey={storageKey}
            columns={columns}
            rows={etapas}
            rowKey={e => e.id ?? `${e.organization_id}:${e.name}:${e.days_offset}`}
            rowLabel={e => e.name}
            loading={loading}
            dense={dense}
            bare={bare}
            // Poucas etapas por régua; a busca ajuda em "Todas", com as réguas de várias organizações.
            searchText={e => `${e.name} ${resumoDaEtapa(e, alvo)} ${nomeDaOrg?.(e.organization_id) ?? ''}`}
            searchPlaceholder="Buscar etapa..."
            defaultSort={{ column: 'quando', direction: 'asc' }}
            sortValue={sortValue}
            renderCell={renderCell}
            onRowClick={onAbrir}
            toolbarRight={toolbarRight}
            actions={{
                width: 96,
                render: e => {
                    const motivo = motivoSemEdicao(e);
                    return (
                        <div className="flex items-center justify-end gap-1.5">
                            {motivo
                                ? <ActionIconButton kind="view" title="Ver etapa" onClick={ev => { ev.stopPropagation(); onAbrir(e); }} />
                                : <ActionIconButton kind="edit" title="Editar etapa" onClick={ev => { ev.stopPropagation(); onAbrir(e); }} />}
                            <span className="inline-flex" title={motivo ?? undefined}>
                                <ActionIconButton kind="delete" title="Excluir etapa" disabled={!!motivo}
                                    onClick={ev => { ev.stopPropagation(); onExcluir(e); }} />
                            </span>
                        </div>
                    );
                },
            }}
            empty={{ icon: <ListChecks className="w-12 h-12 text-gray-300 mx-auto mb-4" />, ...empty }}
        />
    );
}
