import type { EmpreendimentoUnit } from '../../types';
import type { ImagemEnviada } from '../../services/paginaDeVendaService';
import type { ImagemDaPagina } from '../../utils/paginaDeVenda/fachadaQueAcende';

/** Empreendimento › Página de venda: o que a aba passa ao editor de cada formato. */
export type UnidadeDoEditor = EmpreendimentoUnit & { _tower_name?: string };

export interface EditorDaPaginaProps<P> {
    pagina: P;
    mudar: (f: (p: P) => P) => void;
    torres: { id: string; nome: string }[];
    unidades: UnidadeDoEditor[];
    porId: ReadonlyMap<string, UnidadeDoEditor>;
    /** O campo que está subindo imagem agora (null = nenhum). */
    enviando: string | null;
    /** Sobe a imagem (o arquivo sai do bucket se a página não for salva); null = falhou e o aviso já saiu. */
    enviarArquivo: (campo: string, arquivo: File) => Promise<ImagemEnviada | null>;
    /** A imagem que sai do rascunho: se subiu nesta edição, apaga já. */
    soltarImagem: (img: ImagemDaPagina | null) => void;
    avisar: (mensagem: string, tipo?: 'success' | 'error') => void;
}

export const botaoTexto = 'inline-flex items-center gap-1.5 h-9 px-3 rounded-[6px] border border-gray-300 bg-white text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed';
export const campo = 'w-full px-4 h-9 border border-gray-300 rounded-[6px] text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-400 enabled:hover:border-gray-400 placeholder:text-gray-400';
export const rotulo = 'block text-xs font-semibold text-slate-500';
export const secao = 'rounded-[10px] border border-gray-200 bg-white p-5 space-y-4';
export const unidadesParaMarcar = (us: readonly UnidadeDoEditor[]) =>
    us.map(u => ({ id: u.id, name: u.name, floor: u.floor ?? null, sort_order: u.sort_order ?? null, tower_id: u.tower_id }));
