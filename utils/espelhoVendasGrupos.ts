import { agruparLinhas, chavePorNome, chavePorRotulo, type ChaveDeGrupo, type DirecaoGrupos, type Grupo } from './agruparLinhas';

/**
 * Agrupar e ordenar a tabela do Espelho de Vendas (`components/empreendimento/EspelhoVendasTab.tsx`).
 * Pedido de 28/11/2026: "implemente na aba espelho de vendas filtro grupo na tabela + classificação +
 * expandir/recolher + ajuste automatico de largura de coluna" — docs/planos/2026-11-28-espelho-vendas-agrupar.md.
 * Mesmo recurso das demais telas (guia §6.12, `agruparLinhas`): recebe a lista já ordenada e devolve os grupos.
 *
 * Só colunas que a tabela MOSTRA, com UM valor por linha (Unidade fica fora: uma por linha). No LOTE a tabela troca
 * Torre/Pav./Dormitórios/Vagas/Banheiros por Quadra/Nº do lote — as opções seguem (Nº do lote também fica fora).
 */

export type CampoAgruparEspelho =
    | 'publicar' | 'vendavel' | 'torre' | 'pavimento' | 'quadra' | 'area' | 'dormitorios' | 'vagas' | 'banheiros'
    | 'status' | 'statusComercial';

/** Colunas ordenáveis (cabeçalho clicável). */
export type ColunaDoEspelho =
    | 'name' | 'torre' | 'floor' | 'quadra' | 'lote' | 'area' | 'bedrooms' | 'parking' | 'bathrooms' | 'status' | 'statusComercial';

export interface UnidadeDoEspelho {
    id: string;
    name: string;
    status: string;
    _tower_name?: string | null;
    floor?: number | null;
    quadra?: string | null;
    lote?: string | null;
    private_area?: number | null;
    bedrooms?: number | null;
    parking_spaces?: number | null;
    bathrooms?: number | null;
    price?: number | null;
    is_vendavel?: boolean | null;
}

/** O que a tela resolve e o agrupamento só lê. */
export interface LeitorDoEspelho {
    /** O switch "Publicar" (estado desejado) está ligado? */
    publicar: (u: UnidadeDoEspelho) => boolean;
    /** O texto da coluna Status (Comercial): "Disponível", "Não publicado", "Vínculo quebrado"… */
    statusComercial: (u: UnidadeDoEspelho) => string;
    /** Rótulos do status do Empreendimento, na ordem do ciclo (Disponível → Permutado). */
    rotulosDeStatus: Record<string, string>;
    /** Preço de tabela da unidade: o do Comercial quando publicada (é lá que ele mora — no Garden nenhuma unidade
     *  tem preço no cadastro do empreendimento), senão o da unidade. Sem ele, `u.price`. */
    preco?: (u: UnidadeDoEspelho) => number | null | undefined;
}

export function opcoesDeAgruparEspelho(ehLote: boolean): { value: CampoAgruparEspelho; label: string }[] {
    return [
        { value: 'publicar', label: 'Publicar' },
        { value: 'vendavel', label: 'Vendável' },
        ...(ehLote
            ? [{ value: 'quadra' as const, label: 'Quadra' }]
            : [{ value: 'torre' as const, label: 'Torre' }, { value: 'pavimento' as const, label: 'Pavimento' }]),
        { value: 'area', label: 'Área privativa' },
        ...(ehLote ? [] : [
            { value: 'dormitorios' as const, label: 'Dormitórios' },
            { value: 'vagas' as const, label: 'Vagas' },
            { value: 'banheiros' as const, label: 'Banheiros' },
        ]),
        { value: 'status', label: 'Status (Empr.)' },
        { value: 'statusComercial', label: 'Status (Comercial)' },
    ];
}

const SEM: Record<CampoAgruparEspelho, string> = {
    publicar: '', vendavel: '',
    torre: 'Sem torre', pavimento: 'Sem pavimento', quadra: 'Sem quadra', area: 'Sem área privativa',
    dormitorios: 'Sem dormitórios informados', vagas: 'Sem vagas informadas', banheiros: 'Sem banheiros informados',
    status: 'Sem status', statusComercial: 'Sem status',
};

const numero = (v: number | null | undefined): v is number => v != null && Number.isFinite(v);
const m2 = (v: number) => `${v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} m²`;
const contagem = (v: number | null | undefined, um: string, varios: string): ChaveDeGrupo =>
    numero(v) ? { key: String(v), label: `${v} ${v === 1 ? um : varios}` } : null;

export function chaveDoGrupoEspelho(campo: CampoAgruparEspelho, u: UnidadeDoEspelho, leitor: LeitorDoEspelho): ChaveDeGrupo {
    switch (campo) {
        case 'publicar': return leitor.publicar(u) ? { key: 'sim', label: 'Publicar' } : { key: 'nao', label: 'Não publicar' };
        // `is_vendavel` vazio vale como vendável (padrão do banco) — o mesmo do switch.
        case 'vendavel': return u.is_vendavel !== false ? { key: 'sim', label: 'Vendável' } : { key: 'nao', label: 'Não vendável' };
        case 'torre': return chavePorNome(u._tower_name);
        case 'pavimento': return numero(u.floor) ? { key: String(u.floor), label: `Pavimento ${u.floor}` } : null;
        case 'quadra': return chavePorNome(u.quadra);
        case 'area': return numero(u.private_area) ? { key: String(u.private_area), label: m2(u.private_area) } : null;
        case 'dormitorios': return contagem(u.bedrooms, 'dormitório', 'dormitórios');
        case 'vagas': return contagem(u.parking_spaces, 'vaga', 'vagas');
        case 'banheiros': return contagem(u.bathrooms, 'banheiro', 'banheiros');
        case 'status': return chavePorRotulo(u.status, leitor.rotulosDeStatus);
        case 'statusComercial': return chavePorNome(leitor.statusComercial(u));
    }
}

/** Numéricos em ordem numérica; Status na ordem do ciclo; Publicar/Vendável com "sim" primeiro; o resto A→Z. */
export function agruparEspelho<T extends UnidadeDoEspelho>(
    lista: T[], campo: CampoAgruparEspelho, direcao: DirecaoGrupos, leitor: LeitorDoEspelho,
): Grupo<T>[] {
    const valorNumerico: Partial<Record<CampoAgruparEspelho, (u: T) => number | null | undefined>> = {
        pavimento: u => u.floor, area: u => u.private_area, dormitorios: u => u.bedrooms, vagas: u => u.parking_spaces, banheiros: u => u.bathrooms,
    };
    const f = valorNumerico[campo];
    const ordem = f ? [...new Set(lista.map(f).filter(numero))].sort((a, b) => a - b).map(String)
        : campo === 'status' ? Object.keys(leitor.rotulosDeStatus)
        : campo === 'publicar' || campo === 'vendavel' ? ['sim', 'nao']
        : 'rotulo';
    return agruparLinhas(lista, {
        chave: u => chaveDoGrupoEspelho(campo, u, leitor),
        semRotulo: SEM[campo],
        // Total do grupo = soma do preço de tabela das unidades.
        valor: u => (leitor.preco ? leitor.preco(u) : u.price),
        ordem,
        direcao,
    });
}

/** Ordena pela coluna clicada; no empate (e sem coluna), a ordem que veio do serviço. Vazio vai por último nos dois sentidos. */
export function ordenarEspelho<T extends UnidadeDoEspelho>(
    lista: T[], coluna: ColunaDoEspelho | null, direcao: 'asc' | 'desc', leitor: LeitorDoEspelho,
): T[] {
    if (!coluna) return lista;
    const valor = (u: T): string | number | null => {
        switch (coluna) {
            case 'name': return u.name;
            case 'torre': return u._tower_name ?? null;
            case 'floor': return u.floor ?? null;
            case 'quadra': return u.quadra ?? null;
            case 'lote': return u.lote ?? null;
            case 'area': return u.private_area ?? null;
            case 'bedrooms': return u.bedrooms ?? null;
            case 'parking': return u.parking_spaces ?? null;
            case 'bathrooms': return u.bathrooms ?? null;
            // Status na ordem do ciclo, não alfabética.
            case 'status': { const i = Object.keys(leitor.rotulosDeStatus).indexOf(u.status); return i === -1 ? null : i; }
            case 'statusComercial': return leitor.statusComercial(u);
        }
    };
    const sinal = direcao === 'asc' ? 1 : -1;
    return lista
        .map((u, i) => ({ u, i, v: valor(u) }))
        .sort((a, b) => {
            const va = a.v, vb = b.v;
            if (va == null || va === '') return vb == null || vb === '' ? a.i - b.i : 1;
            if (vb == null || vb === '') return -1;
            const d = typeof va === 'number' && typeof vb === 'number'
                ? va - vb
                : String(va).localeCompare(String(vb), 'pt-BR', { numeric: true, sensitivity: 'base' });
            return d !== 0 ? d * sinal : a.i - b.i;
        })
        .map(x => x.u);
}
