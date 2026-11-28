import type { Organization } from '../../types/users';
import type { DocGenTipoDocumental, DocTipTap, LayoutModelo } from '../../types/docGen';
import { contextoDeExemplo, resolverTodos } from './catalogoCampos';
import { camposLivresDoModelo, montarDocDefinition, type AnexoRasterizado, type EntradaRender } from './motorRender';
import { tabelasDoDocumento, type TabelaRender } from './tabelasDinamicas';
import { gerarPdfBlob, type CarregadorDeFonte } from './pdf';

/**
 * Prévia de um MODELO (antes de existir documento): contexto de exemplo com a
 * organização real quando houver, campos livres preenchidos com texto de
 * amostra, assinante e anexos fictícios. Serve para ver margens, cabeçalho,
 * quebras de página e quais variáveis o modelo usa.
 */
const AMOSTRA_CAMPO_LIVRE_OFICIO = (rotulo: string): DocTipTap => ({
    type: 'doc',
    content: [
        { type: 'paragraph', content: [{ type: 'text', text: `[Texto de exemplo do campo "${rotulo}".] Vimos por meio deste solicitar a Vossa Senhoria as providências necessárias para a ligação definitiva de energia elétrica do empreendimento, conforme projeto aprovado e documentação anexa.` }] },
        { type: 'paragraph', content: [{ type: 'text', text: 'Colocamo-nos à disposição para quaisquer esclarecimentos.' }] },
    ],
});

/** Edital de assembleia: texto curto e neutro — a amostra do ofício ("ligação de energia…") confunde. */
const AMOSTRA_CAMPO_LIVRE_EDITAL = (rotulo: string): DocTipTap => ({
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text: `(a preencher: ${rotulo})` }] }],
});

export function amostraDeCampoLivre(rotulo: string, tipo: DocGenTipoDocumental = 'OFICIO'): DocTipTap {
    return tipo === 'EDITAL_ASSEMBLEIA' ? AMOSTRA_CAMPO_LIVRE_EDITAL(rotulo) : AMOSTRA_CAMPO_LIVRE_OFICIO(rotulo);
}

// Mora em utils/logoComoDataUrl.ts desde 15/11/2026: o relatório do Imovib usa sem trazer o pdfmake.
export { logoComoDataUrl } from '../../utils/logoComoDataUrl';
import { logoComoDataUrl } from '../../utils/logoComoDataUrl';

export interface EntradaPrevia {
    conteudo: DocTipTap;
    layout: LayoutModelo;
    titulo: string;
    /** Organização real (nome, endereço, contato, logo). Sem ela, a de exemplo. */
    organization?: Organization | null;
    /** Tipo documental do modelo (amostra dos campos livres). Padrão OFICIO. */
    tipo?: DocGenTipoDocumental;
}

export async function previaDoModelo(e: EntradaPrevia): Promise<Blob> {
    const ctx = contextoDeExemplo();
    if (e.organization) ctx.organization = e.organization;
    const valores = resolverTodos(ctx);
    const camposLivres: Record<string, DocTipTap> = {};
    for (const c of camposLivresDoModelo(e.conteudo)) camposLivres[c.nome] = amostraDeCampoLivre(c.rotulo, e.tipo);
    const logoDataUrl = e.layout.cabecalho.logo === 'organizacao'
        ? await logoComoDataUrl(e.organization?.logoUrl ?? null)
        : null;

    const def = montarDocDefinition({
        conteudo: e.conteudo,
        layout: e.layout,
        valores,
        camposLivres,
        assinaturas: ctx.assinante ? [{ nome: ctx.assinante.nome, cargo: ctx.assinante.cargo, registroProfissional: ctx.assinante.registroProfissional }] : [],
        anexos: ctx.documento?.anexos ?? [],
        logoDataUrl,
        titulo: `Prévia — ${e.titulo}`,
        tabelas: tabelasDoDocumento({ conteudo: e.conteudo }, ctx),
        marcarCondicaoInvalida: true,
    });
    // Data fixa: a prévia do mesmo modelo é sempre o mesmo arquivo.
    return gerarPdfBlob(def, { id: 'previa-do-modelo', criadoEm: new Date(Date.UTC(2026, 0, 1, 12)) });
}

// ─── F2: prévia do DOCUMENTO (dados reais) ───────────────────────────────────

export interface EntradaPreviaDocumento {
    conteudoModelo: DocTipTap;
    layout: LayoutModelo;
    titulo: string;
    /** Valores finais (cadastro + overrides). */
    valores: Record<string, string>;
    camposLivres: Record<string, DocTipTap>;
    assinaturas: { nome: string; cargo?: string | null; registroProfissional?: string | null; imagemDataUrl?: string | null }[];
    anexos: string[];
    organization?: Organization | null;
    /** Número já emitido; no rascunho, o texto avisa que ele nasce na emissão. */
    numero?: string | null;
    /** F5: QR + endereço da validação pública. */
    validacaoUrl?: string | null;
    /** F5: anexos do GED já rasterizados (quando o ofício os leva dentro do PDF). */
    paginasAnexas?: AnexoRasterizado[] | null;
    /** F6: tabelas dinâmicas do documento (`tabelasDoDocumento`). */
    tabelas?: Record<string, TabelaRender> | null;
    /**
     * E5: de onde vêm os arquivos da fonte do modelo. Sem ele, o cadastro da organização (RLS
     * do membro); o síndico, que não é membro, passa o dele (URLs assinadas da Edge Function).
     */
    carregarFonte?: CarregadorDeFonte;
}

export const NUMERO_NO_RASCUNHO = 'nº atribuído na emissão';

/** O que o motor recebe para o documento — o MESMO para o PDF e para o Word. */
async function entradaDoDocumento(e: EntradaPreviaDocumento, oficial: boolean): Promise<EntradaRender> {
    const logoDataUrl = e.layout.cabecalho.logo === 'organizacao'
        ? await logoComoDataUrl(e.organization?.logoUrl ?? null)
        : null;
    return {
        conteudo: e.conteudoModelo,
        layout: e.layout,
        valores: { ...e.valores, 'documento.numero': e.numero || NUMERO_NO_RASCUNHO },
        camposLivres: e.camposLivres,
        assinaturas: e.assinaturas,
        anexos: e.anexos,
        logoDataUrl,
        titulo: e.titulo,
        validacao: e.validacaoUrl ? { url: e.validacaoUrl } : null,
        paginasAnexas: e.paginasAnexas ?? null,
        tabelas: e.tabelas ?? null,
        marcarCondicaoInvalida: !oficial,
    };
}

export async function previaDoDocumento(
    e: EntradaPreviaDocumento,
    /** PDF DEFINITIVO (emissão): id do documento e data da emissão — o mesmo registro dá os mesmos bytes. */
    oficial?: { id: string; criadoEm: Date },
): Promise<Blob> {
    const def = montarDocDefinition(await entradaDoDocumento(e, !!oficial));
    return gerarPdfBlob(def, oficial ?? { id: 'previa-do-documento', criadoEm: new Date(Date.UTC(2026, 0, 1, 12)) }, e.carregarFonte);
}

/**
 * Cópia EDITÁVEL em Word (.docx) do documento — mesmos dados da prévia/PDF.
 * `nota` vai no rodapé (ofício emitido: "o oficial é o PDF/A do GED").
 * O `docx` só carrega aqui (`import()`), como o pdfmake na prévia.
 */
export async function docxDoDocumento(e: EntradaPreviaDocumento, nota?: string | null): Promise<Blob> {
    const entrada = await entradaDoDocumento({ ...e, paginasAnexas: null }, false);
    const { gerarDocxBlob } = await import('./motorDocx');
    return gerarDocxBlob({ ...entrada, marcarCondicaoInvalida: false, nota: nota ?? null });
}
