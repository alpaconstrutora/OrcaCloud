import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Search, Tag } from 'lucide-react';
import { Sheet, SheetHeader, SheetTitle, SheetDescription, SheetPanel } from './ui/sheet';
import { SortableHeader } from './ui/TableUtils';
import { getSupplierDisplayName } from '../services/supplierService';
import { appSettingsService } from '../services/appSettingsService';
import { useFocoAoAbrir, useListaDeEscolhaPorTeclado, FOCO_DA_LINHA } from '../hooks/useSeletorEmGaveta';

/**
 * Seletor de Fornecedor — drawer lateral com a lista em TRÊS colunas
 * ordenáveis (Nome, CNPJ/CPF, Categoria), busca por nome/documento e filtro
 * por categoria (pedido de 2026-09-10: o nome vinha com o CNPJ colado).
 *
 * Só seleciona; cadastrar fornecedor continua fora (botão "Novo" de quem usa).
 * Aceita a lista como `supplierService.listSuppliers` devolve.
 */
export interface SupplierOption {
    id: string;
    name: string;
    nickname?: string | null;
    document?: string | null;
    category?: string | null;
}

interface Props {
    suppliers: SupplierOption[];
    value: string;
    onChange: (id: string) => void;
    placeholder?: string;
    disabled?: boolean;
    /** 'md' (padrão) é o campo de formulário; 'sm' é o gatilho compacto h-9
     *  para barras/linhas, no recorte dos outros controles. Os dois têm 36px
     *  (§16/§30) — até 10/11/2026 o 'md' era `py-4 rounded-2xl` (~54px). */
    size?: 'md' | 'sm';
    /** Classe do gatilho quando a tela tem a própria régua (substitui a de `size`). */
    triggerClassName?: string;
    /** Célula de tabela: gatilho sem padding interno e sem o documento ao lado do nome. */
    compact?: boolean;
    /** Texto do gatilho quando `value` não resolve para ninguém da lista (o Extrato
     *  guarda o NOME da contraparte, que pode não estar no cadastro). */
    fallbackLabel?: string;
    /** Título do drawer — "Selecionar Fornecedor" por padrão; o Extrato usa
     *  "Selecionar Credor" (fornecedores + colaboradores). */
    title?: string;
    /** Linha de "limpar" com rótulo/valor próprios (edição em lote de Boletos —
     *  "Sem vínculo" precisa aparecer SEMPRE, mesmo sem nada selecionado ainda;
     *  por padrão a linha só aparece com `value` preenchido). Sem isto, comportamento
     *  inalterado — só aparece quando há seleção, gravando ''. */
    clearLabel?: string;
    clearValue?: string;
}

type ColKey = 'name' | 'document' | 'category';
const SEM_CATEGORIA = '—';

const SupplierSelect: React.FC<Props> = ({
    suppliers, value, onChange, placeholder = 'Selecione um fornecedor', disabled = false, size = 'md',
    clearLabel, clearValue,
    triggerClassName, compact = false, fallbackLabel, title = 'Selecionar Fornecedor',
}) => {
    const [open, setOpen] = useState(false);
    // Drawer por PORTAL em `document.body`, montado só enquanto aberto — mesmo motivo
    // do `ClientSelect`: quem usa este campo costuma estar dentro de um `Sheet`/aba com
    // `transform`, e um `fixed` filho ficaria preso ali. `shown` vira true um frame
    // depois para a transição de entrada acontecer.
    const [mounted, setMounted] = useState(false);
    const [shown, setShown] = useState(false);
    useEffect(() => {
        if (open) {
            setMounted(true);
            const r = requestAnimationFrame(() => setShown(true));
            return () => cancelAnimationFrame(r);
        }
        setShown(false);
        const t = window.setTimeout(() => setMounted(false), 300);
        return () => window.clearTimeout(t);
    }, [open]);
    // Busca/filtro/ordenação transitórios de propósito (exceção ao §3 do
    // guia, que é para filtro de TELA): zeram ao fechar; se persistissem, o
    // seletor reabriria filtrado e esconderia fornecedores sem aviso.
    const [search, setSearch] = useState('');
    const [categoria, setCategoria] = useState('');
    const [sortColumn, setSortColumn] = useState<ColKey>('name');
    const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');
    // Foco na busca ao ABRIR: o `autoFocus` disparava na montagem, com o Sheet
    // ainda fechado (`inert` desde o #213), e o navegador recusava.
    const searchRef = useRef<HTMLInputElement>(null);
    useFocoAoAbrir(shown, searchRef);
    const teclado = useListaDeEscolhaPorTeclado(searchRef);

    const modo = appSettingsService.get().supplierNameDisplay;
    const linhas = useMemo(() => suppliers.map(s => ({
        id: s.id,
        // trim: cadastro com espaço à frente ia para o topo da ordenação.
        name: getSupplierDisplayName(s, modo).trim(),
        document: s.document?.trim() || '',
        category: s.category?.trim() || '',
    })), [suppliers, modo]);

    const categorias = useMemo(
        () => [...new Set(linhas.map(l => l.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR')),
        [linhas],
    );

    const selected = linhas.find(l => l.id === value);

    const visiveis = useMemo(() => {
        const q = search.trim().toLowerCase();
        const qDigits = q.replace(/\D/g, '');
        const lista = linhas.filter(l => {
            if (categoria && l.category !== categoria) return false;
            if (!q) return true;
            return l.name.toLowerCase().includes(q)
                || (qDigits.length > 0 && l.document.replace(/\D/g, '').includes(qDigits))
                || l.document.toLowerCase().includes(q);
        });
        const dir = sortDirection === 'asc' ? 1 : -1;
        // CNPJ/CPF ordena pelos dígitos: com e sem máscara ficam juntos.
        const chave = (l: typeof lista[number]) => sortColumn === 'document' ? l.document.replace(/\D/g, '') : l[sortColumn];
        return [...lista].sort((a, b) => {
            const va = chave(a), vb = chave(b);
            // Vazio sempre por último, em qualquer direção.
            if (!va && vb) return 1;
            if (va && !vb) return -1;
            return va.localeCompare(vb, 'pt-BR', { numeric: true }) * dir;
        });
    }, [linhas, search, categoria, sortColumn, sortDirection]);

    const onSort = (col: string) => {
        if (col === sortColumn) setSortDirection(d => (d === 'asc' ? 'desc' : 'asc'));
        else { setSortColumn(col as ColKey); setSortDirection('asc'); }
    };

    const fechar = () => { setOpen(false); setSearch(''); setCategoria(''); };
    const escolher = (id: string) => { onChange(id); fechar(); };
    // Enter na busca escolhe o primeiro fornecedor — só com algo digitado.
    const escolherPrimeiro = () => { if (search.trim() && visiveis[0]) escolher(visiveis[0].id); };

    const thCls = 'px-4 py-2 border-r border-gray-100 last:border-r-0';
    const tdCls = 'px-4 py-2.5 border-r border-gray-100 last:border-r-0 text-sm font-normal';

    return (
        <div>
            <button
                type="button"
                disabled={disabled}
                onClick={() => setOpen(true)}
                aria-haspopup="dialog"
                aria-expanded={open}
                className={`w-full flex items-center justify-between gap-2 text-left focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500 transition-all disabled:bg-gray-50 disabled:cursor-not-allowed ${
                    triggerClassName ?? (size === 'sm'
                        ? 'h-9 bg-white border border-gray-300 enabled:hover:border-gray-400 rounded-[6px] pl-3 pr-2'
                        : 'h-9 bg-white border border-gray-300 enabled:hover:border-gray-400 rounded-[6px] pl-3 pr-2')
                }`}
            >
                {selected ? (
                    <span className="flex items-center gap-2 flex-1 min-w-0">
                        <span className={`text-sm text-gray-900 truncate ${compact ? 'font-normal' : 'font-medium'}`}>{selected.name}</span>
                        {selected.document && !compact && (
                            <span className="text-xs font-normal text-gray-400 truncate shrink-0">{selected.document}</span>
                        )}
                    </span>
                ) : fallbackLabel ? (
                    <span className="text-sm font-normal text-gray-900 truncate flex-1 min-w-0" title={fallbackLabel}>{fallbackLabel}</span>
                ) : (
                    <span className="text-sm text-gray-400 truncate">{placeholder}</span>
                )}
                <ChevronDown className={`w-4 h-4 text-gray-400 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
            </button>

            {/* `4xl` (896px): pedido expresso de 11/09/2026 — em 672px o Nome
                cortava ("ALINE FACILITE FERRAGENS E FERRAM..."). Ver o aviso em
                `ui/sheet.tsx`. zIndex 10000: por portal, fora do overlay que o abriu
                (mesma camada do ClientSelect). */}
            {mounted && createPortal(
            <Sheet open={shown} onClose={fechar} side="right" size="4xl" zIndex={10000}>
                <SheetHeader onClose={fechar}>
                    <SheetTitle>{title}</SheetTitle>
                    <SheetDescription>Busque por nome ou CNPJ/CPF, filtre pela categoria e clique na linha para selecionar.</SheetDescription>
                </SheetHeader>

                <div className="p-4 border-b border-gray-100 shrink-0 flex items-center gap-2">
                    <div className="relative flex-1">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                        <input
                            ref={searchRef}
                            type="text"
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                            onKeyDown={teclado.busca(escolherPrimeiro)}
                            aria-label="Buscar fornecedor por nome ou CNPJ/CPF"
                            placeholder="Buscar por nome ou CNPJ/CPF..."
                            className="w-full h-9 pl-9 pr-3 text-form-input rounded-[6px] bg-white border border-gray-300 outline-none focus:border-slate-300 placeholder-slate-400 font-medium text-slate-700 enabled:hover:border-gray-400"
                        />
                    </div>
                    <div className="relative flex items-center shrink-0">
                        <Tag className="absolute left-3 w-3.5 h-3.5 text-gray-400 pointer-events-none" />
                        <select
                            value={categoria}
                            onChange={e => setCategoria(e.target.value)}
                            disabled={categorias.length === 0}
                            title="Filtrar por categoria"
                            className="h-9 pl-9 pr-8 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all cursor-pointer appearance-none disabled:opacity-50 disabled:cursor-not-allowed max-w-[220px] enabled:hover:border-gray-400 disabled:bg-gray-50"
                        >
                            <option value="">Todas as categorias</option>
                            {categorias.map(c => <option key={c} value={c}>{c}</option>)}
                        </select>
                        <ChevronDown className="w-3.5 h-3.5 text-gray-400 pointer-events-none absolute right-2.5" />
                    </div>
                </div>

                <SheetPanel className="p-0">
                    {/* Larguras em px, não em %: CNPJ mascarado tem 18 caracteres
                        fixos e Categoria vem de um catálogo curto — as duas cabem
                        inteiras em largura fixa (com 27% de 672px a Categoria cortava,
                        2026-09-11). O Nome, único texto livre, absorve o resto
                        (~516px em 4xl) e QUEBRA em linha em vez de truncar: nome
                        cortado foi a reclamação que voltou no mesmo dia. */}
                    <table className="w-full table-fixed">
                        <colgroup>
                            <col />
                            <col style={{ width: 168 }} />
                            <col style={{ width: 212 }} />
                        </colgroup>
                        <thead className="bg-white sticky top-0 z-10">
                            <tr>
                                <SortableHeader label="Nome" colKey="name" uppercase={false} sortColumn={sortColumn} sortDirection={sortDirection} onSort={onSort} className={thCls} />
                                <SortableHeader label="CNPJ / CPF" colKey="document" uppercase={false} sortColumn={sortColumn} sortDirection={sortDirection} onSort={onSort} className={thCls} />
                                <SortableHeader label="Categoria" colKey="category" uppercase={false} sortColumn={sortColumn} sortDirection={sortDirection} onSort={onSort} className={thCls} />
                            </tr>
                        </thead>
                        <tbody ref={teclado.corpoRef} className="divide-y divide-gray-100">
                            {(clearLabel || value) && (
                                <tr {...teclado.linha(() => escolher(clearLabel ? (clearValue ?? '') : ''))}
                                    onClick={() => escolher(clearLabel ? (clearValue ?? '') : '')} className={`cursor-pointer hover:bg-gray-50 transition-colors ${FOCO_DA_LINHA}`}>
                                    <td colSpan={3} className="px-4 py-2 text-form-input font-medium text-slate-400">{clearLabel ?? placeholder}</td>
                                </tr>
                            )}
                            {visiveis.length === 0 ? (
                                <tr>
                                    <td colSpan={3} className="px-4 py-6 text-xs font-medium text-slate-400 text-center">Nenhum fornecedor encontrado</td>
                                </tr>
                            ) : visiveis.map(l => (
                                <tr
                                    key={l.id}
                                    {...teclado.linha(() => escolher(l.id))}
                                    onClick={() => escolher(l.id)}
                                    aria-current={l.id === value || undefined}
                                    className={`cursor-pointer transition-colors hover:bg-blue-50/50 ${FOCO_DA_LINHA} ${l.id === value ? 'bg-gray-100' : ''}`}
                                >
                                    <td className={`${tdCls} text-gray-900`}><p className="break-words">{l.name}</p></td>
                                    <td className={`${tdCls} text-gray-600 whitespace-nowrap`}>{l.document || <span className="text-gray-300">{SEM_CATEGORIA}</span>}</td>
                                    <td className={`${tdCls} text-gray-600`}><p className="truncate" title={l.category || undefined}>{l.category || <span className="text-gray-300">{SEM_CATEGORIA}</span>}</p></td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </SheetPanel>
            </Sheet>,
            document.body)}
        </div>
    );
};

export default SupplierSelect;
