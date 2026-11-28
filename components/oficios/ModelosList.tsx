import React from 'react';
import { FileText, Copy, Power } from 'lucide-react';
import StandardTable, { type StandardTableColumn } from '../ui/StandardTable';
import { InlineDisclosureMenu } from '../ui/inline-disclosure-menu';
import type { DocGenModelo, DocGenTipoDocumental } from '../../types/docGen';
import { CATEGORIA_GED_LABEL, STATUS_MODELO, formatarDataHora, tipoDoModelo } from './rotulos';
import { chavePorNome } from '../../utils/agruparLinhas';

/**
 * Documentos › Ofícios › Modelos — tabela (§6.10 StandardTable). Clicar na
 * linha abre o editor (ação dominante, §9.1); a coluna de ações fica com
 * duplicar, ativar/inativar e excluir.
 *
 * `tipo` (padrão OFICIO): só os modelos desse tipo documental entram — Ofícios ›
 * Modelos nunca mostra o edital de assembleia, e o Condomínio só mostra editais
 * (o serviço já filtra; aqui é a segunda trava, a da tela).
 */
// Soma alvo ≈ 1.000 px: o espaçador fica com o resto (§6.1.1).
const COLUMNS: StandardTableColumn[] = [
    { key: 'nome', label: 'Nome', sortable: true, width: 300 },
    { key: 'categoria_ged', label: 'Categoria no GED', sortable: true, width: 160 },
    { key: 'departamento', label: 'Departamento', sortable: true, width: 170 },
    { key: 'status', label: 'Status', sortable: true, width: 110 },
    { key: 'versao', label: 'Versão', sortable: true, width: 90, align: 'right' },
    { key: 'updated_at', label: 'Atualizado em', sortable: true, width: 160 },
];

interface Props {
    modelos: DocGenModelo[];
    loading: boolean;
    nomeDepartamento: (id: string | null) => string;
    onAbrir: (m: DocGenModelo) => void;
    onDuplicar: (m: DocGenModelo) => void;
    onAlternarStatus: (m: DocGenModelo) => void;
    onExcluir: (m: DocGenModelo) => void;
    tipo?: DocGenTipoDocumental;
}

const VAZIO: Record<DocGenTipoDocumental, { title: string; subtitle: string }> = {
    OFICIO: { title: 'Nenhum modelo de documento', subtitle: 'Crie o primeiro modelo em "Novo modelo": cabeçalho, variáveis do sistema e campos de redação livre.' },
    EDITAL_ASSEMBLEIA: { title: 'Nenhum modelo de edital', subtitle: 'Crie o modelo a partir do padrão: o texto do edital com as variáveis da assembleia e do condomínio.' },
};

export default function ModelosList({ modelos: todos, loading, nomeDepartamento, onAbrir, onDuplicar, onAlternarStatus, onExcluir, tipo = 'OFICIO' }: Props) {
    const modelos = React.useMemo(() => todos.filter(m => tipoDoModelo(m) === tipo), [todos, tipo]);
    // "Agrupar" — guia de UI §6.12. Chave = o MESMO texto que a coluna mostra.
    const agrupamento = React.useMemo(() => {
        const SEM: Record<string, string> = { categoria: 'Sem categoria', departamento: 'Sem departamento', status: 'Sem status' };
        return {
            opcoes: [
                { value: 'categoria', label: 'Categoria no GED' },
                { value: 'departamento', label: 'Departamento' },
                { value: 'status', label: 'Status' },
            ],
            chave: (campo: string, mo: DocGenModelo) => {
                switch (campo) {
                    case 'categoria': return chavePorNome(CATEGORIA_GED_LABEL[mo.categoria_ged]);
                    case 'departamento': return chavePorNome(nomeDepartamento(mo.department_id));
                    case 'status': return chavePorNome(STATUS_MODELO[mo.status]?.label);
                    default: return null;
                }
            },
            semRotulo: (campo: string) => SEM[campo] ?? 'Sem valor',
            title: 'Agrupar os modelos',
        };
    }, [nomeDepartamento]);

    return (
        <StandardTable<DocGenModelo>
            storageKey={tipo === 'OFICIO' ? 'oficios:modelos' : `modelos:${tipo}`}
            columns={COLUMNS}
            rows={modelos}
            rowKey={m => m.id}
            loading={loading}
            agrupamento={agrupamento}
            searchText={m => `${m.nome} ${m.descricao ?? ''} ${CATEGORIA_GED_LABEL[m.categoria_ged]} ${nomeDepartamento(m.department_id)}`}
            searchPlaceholder="Buscar por nome, descrição, categoria ou departamento..."
            sortValue={(key, m) => {
                switch (key) {
                    case 'nome': return m.nome;
                    case 'categoria_ged': return CATEGORIA_GED_LABEL[m.categoria_ged];
                    case 'departamento': return nomeDepartamento(m.department_id);
                    case 'status': return STATUS_MODELO[m.status].label;
                    case 'versao': return m.versao;
                    case 'updated_at': return m.updated_at;
                    default: return null;
                }
            }}
            onRowClick={onAbrir}
            renderCell={(key, m) => {
                switch (key) {
                    case 'nome':
                        return (
                            <span className="block min-w-0">
                                <span className="block truncate text-sm font-normal text-gray-700" title={m.nome}>{m.nome}</span>
                                {m.descricao && <span className="block truncate text-xs text-gray-400" title={m.descricao}>{m.descricao}</span>}
                            </span>
                        );
                    case 'categoria_ged':
                        return <span className="text-sm font-normal text-gray-700">{CATEGORIA_GED_LABEL[m.categoria_ged]}</span>;
                    case 'departamento': {
                        const nome = nomeDepartamento(m.department_id);
                        return <span className={`block truncate text-sm font-normal ${nome ? 'text-gray-700' : 'text-gray-400'}`} title={nome}>{nome || '—'}</span>;
                    }
                    case 'status': {
                        const s = STATUS_MODELO[m.status];
                        return <span className={`text-sm font-normal ${s.className}`}>{s.label}</span>;
                    }
                    case 'versao':
                        return <span className="text-sm font-normal text-gray-600">v{m.versao}</span>;
                    case 'updated_at':
                        return <span className="text-sm font-normal text-gray-600">{formatarDataHora(m.updated_at)}</span>;
                    default:
                        return null;
                }
            }}
            actions={{
                width: 90,
                render: m => (
                    <div className="flex items-center justify-end" onClick={e => e.stopPropagation()}>
                        <InlineDisclosureMenu
                            menuItems={[
                                { icon: <Copy className="w-[18px] h-[18px]" />, label: 'Duplicar', onClick: () => onDuplicar(m) },
                                { icon: <Power className="w-[18px] h-[18px]" />, label: m.status === 'ativo' ? 'Inativar' : 'Ativar', onClick: () => onAlternarStatus(m) },
                            ]}
                            showDelete
                            onDelete={() => onExcluir(m)}
                        />
                    </div>
                ),
            }}
            empty={{
                icon: <FileText className="w-12 h-12 text-gray-300 mx-auto mb-4" />,
                title: VAZIO[tipo].title,
                subtitle: VAZIO[tipo].subtitle,
            }}
        />
    );
}
