import type { OpuraDocumentCategoria } from '../../types/documents';
import type { DocGenModelo, DocGenModeloStatus, DocGenTipoDocumental } from '../../types/docGen';

/** Mesmos rótulos das abas do GED (OpuraDocsModule › CATEGORIES). */
export const CATEGORIA_GED_LABEL: Record<OpuraDocumentCategoria, string> = {
    engenharia: 'Projetos',
    juridico: 'Contratos',
    compliance: 'Licenças & Alvarás',
    financeiro: 'Financeiro',
    comercial: 'Comercial',
    normas: 'Normas',
};

// Onde um ofício pode ser arquivado. Sem 'normas': a aba Normas é a biblioteca de
// normas técnicas (ABNT e similares), não lugar de correspondência.
export const CATEGORIAS_GED: OpuraDocumentCategoria[] = ['juridico', 'engenharia', 'compliance', 'financeiro', 'comercial'];

/** §8 — texto colorido simples, sem pílula. */
export const STATUS_MODELO: Record<DocGenModeloStatus, { label: string; className: string }> = {
    rascunho: { label: 'Rascunho', className: 'text-gray-600' },
    ativo: { label: 'Ativo', className: 'text-green-700' },
    inativo: { label: 'Inativo', className: 'text-red-600' },
};

export const formatarDataHora = (iso?: string | null) =>
    iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';

/** Linha antiga sem `tipo_documental` é ofício (o único tipo até 27/11/2026). */
export const tipoDoModelo = (m: Pick<DocGenModelo, 'tipo_documental'>): DocGenTipoDocumental => m.tipo_documental ?? 'OFICIO';
