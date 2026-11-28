import { describe, it, expect, vi } from 'vitest';

/**
 * E4 — as regras puras do edital na tela (services/docGen/editalDaAssembleia.ts) e o que a
 * emissão do docGen passou a fazer pelo TIPO do documento (services/docGen/emissao.ts:
 * numeração, pasta do GED, nome/tipo no GED). Ofício não muda: tipo ausente = OFICIO.
 */

const n = vi.hoisted(() => ({ getNumberingConfig: vi.fn(), resolveVariables: vi.fn(async () => ({})) }));
// emissao.ts arrasta serviços que consultam ao carregar (sinapiService): uma cadeia que responde vazio.
vi.mock('../lib/supabase', () => {
    const cadeia: Record<string, unknown> = {};
    for (const op of ['from', 'select', 'eq', 'in', 'order', 'limit', 'maybeSingle', 'single']) cadeia[op] = () => cadeia;
    cadeia.then = (ok: (r: unknown) => unknown) => Promise.resolve({ data: [], count: 0, error: null }).then(ok);
    return { supabase: cadeia };
});
vi.mock('../services/documentNumbering', () => ({ getNumberingConfig: n.getNumberingConfig }));
vi.mock('../services/documentNumbering/resolvers', () => ({ resolveVariables: n.resolveVariables }));

import {
    camposVazios, docDoTexto, motivoParaConvocar, motivoParaEmitir, situacaoDoEdital, sugestoesDoEdital, textoDoCampo,
    type EditalDaAssembleia,
} from '../services/docGen/editalDaAssembleia';
import { campoLivreVazio } from '../services/docGen/validarDocumento';
import { caminhoDaPasta, caminhoDaPastaDoEdital, PERFIL_DO_ARQUIVO, valoresDaNumeracao } from '../services/docGen/emissao';
import { getDocTypeDefault } from '../services/documentNumbering/catalog';

const CAMPOS = [
    { nome: 'convocante', rotulo: 'Convocante', texto: '', sugestao: '', formatado: false },
    { nome: 'contato', rotulo: 'Contato', texto: '', sugestao: '', formatado: false },
];
const base = (over: Partial<EditalDaAssembleia> = {}): EditalDaAssembleia => ({
    estado: 'RASCUNHO', documentoId: 'd1', numero: null, versao: 1, emitidoEm: null, arquivadoNoGed: false, publicado: false,
    modelo: { id: 'm1', nome: 'Edital' }, exigeAprovacao: false, exigeAssinatura: false, faltamAssinar: [], campos: CAMPOS,
    pendencias: [], ...over,
});
const cheio = { convocante: 'Maria', contato: 'adm@x.com' };

describe('texto da caixa ⇄ campo livre (TipTap)', () => {
    it('uma linha, um parágrafo; vazio = documento vazio (o validador acusa)', () => {
        expect(docDoTexto('Maria\nSíndica')).toEqual({ type: 'doc', content: [
            { type: 'paragraph', content: [{ type: 'text', text: 'Maria' }] },
            { type: 'paragraph', content: [{ type: 'text', text: 'Síndica' }] },
        ] });
        expect(campoLivreVazio(docDoTexto('   '))).toBe(true);
        expect(campoLivreVazio(docDoTexto('x'))).toBe(false);
    });

    it('ida e volta sem perder texto; formatação gravada é sinalizada (a caixa não a mostra)', () => {
        const t = 'Linha 1\n\nLinha 3';
        expect(textoDoCampo(docDoTexto(t))).toEqual({ texto: t, formatado: false });
        const comNegrito = { type: 'doc' as const, content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Maria', marks: [{ type: 'bold' }] }] }] };
        expect(textoDoCampo(comNegrito)).toEqual({ texto: 'Maria', formatado: true });
        const lista = { type: 'doc' as const, content: [{ type: 'bulletList', content: [
            { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'a' }] }] },
            { type: 'listItem', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'b' }] }] },
        ] }] };
        expect(textoDoCampo(lista)).toEqual({ texto: '• a\n• b', formatado: true });
        expect(textoDoCampo(null)).toEqual({ texto: '', formatado: false });
        // Quebra de linha do TipTap vira linha nova.
        expect(textoDoCampo({ type: 'doc', content: [{ type: 'paragraph', content: [
            { type: 'text', text: 'a' }, { type: 'hardBreak' }, { type: 'text', text: 'b' }] }] }).texto).toBe('a\nb');
    });
});

describe('sugestões do app (o que ele sabe, nunca texto pela metade)', () => {
    const org = { nome: 'Alpa Administradora', email: 'adm@alpa.com', telefone: '(11) 4000-0000' };
    it('com síndico vigente: ele convoca, como síndico(a)', () => {
        const s = sugestoesDoEdital({ organizacao: org, operadoraEhDoEmpreendimento: false, sindico: { nome: 'Maria' }, hoje: '2026-11-28' });
        expect(s).toEqual({
            convocante: 'Maria', qualificacao: 'síndico(a) do condomínio',
            entrega: '28/11/2026, pelo Portal do Cliente (documentos do condomínio e aviso no mural)',
            contato: '(11) 4000-0000 · adm@alpa.com',
        });
    });
    it('sem síndico e o condomínio operado pela org do empreendimento: a incorporadora convoca', () => {
        const s = sugestoesDoEdital({ organizacao: org, operadoraEhDoEmpreendimento: true, sindico: null, hoje: '2026-11-28' });
        expect(s.convocante).toBe('Alpa Administradora');
        expect(s.qualificacao).toBe('incorporadora responsável pela instituição do condomínio');
    });
    it('sem síndico e com org própria do condomínio: a qualidade fica em branco (o app não sabe)', () => {
        const s = sugestoesDoEdital({ organizacao: { nome: 'Org', email: null, telefone: null }, operadoraEhDoEmpreendimento: false, sindico: null, hoje: '2026-11-28' });
        expect(s.qualificacao).toBe('');
        expect(s.contato).toBe('');
    });
});

describe('motivo de Emitir desligado', () => {
    it('campo vazio na caixa (o que está na tela, não o gravado)', () => {
        expect(motivoParaEmitir(base(), { convocante: 'Maria', contato: '  ' }, true)).toBe('Preencha os dados do edital: Contato.');
        expect(camposVazios(base(), {})).toEqual(['Convocante', 'Contato']);
        expect(motivoParaEmitir(base(), cheio, true)).toBeNull();
    });
    it('pendência do texto (não de campo livre) aparece; a de campo livre é refeita pela caixa', () => {
        const e = base({ pendencias: [
            { chave: 'campo:contato', rotulo: 'Contato', mensagem: 'campo', severidade: 'bloqueante' },
            { chave: 'assembleia.primeira_convocacao', rotulo: '1ª', mensagem: 'Falta a 1ª convocação.', severidade: 'bloqueante' },
            { chave: 'condominio.cnpj', rotulo: 'CNPJ', mensagem: 'aviso', severidade: 'aviso' },
        ] });
        expect(motivoParaEmitir(e, cheio, false)).toBe('Falta a 1ª convocação.');
    });
    it('aprovação exigida: alterado → gravar e enviar; não aprovado → enviar; aprovado → pode', () => {
        expect(motivoParaEmitir(base({ exigeAprovacao: true }), cheio, true)).toMatch(/grave os dados do edital e envie/);
        expect(motivoParaEmitir(base({ exigeAprovacao: true }), cheio, false)).toMatch(/envie o edital para aprovação/);
        expect(motivoParaEmitir(base({ exigeAprovacao: true, estado: 'APROVADO' }), cheio, false)).toBeNull();
        expect(motivoParaEmitir(base({ estado: 'EM_APROVACAO' }), cheio, false)).toMatch(/em aprovação/);
    });
    it('assinatura exigida e faltando', () => {
        expect(motivoParaEmitir(base({ exigeAssinatura: true, faltamAssinar: ['Ana'] }), cheio, false)).toBe('Falta a assinatura de: Ana.');
    });
    it('sem modelo', () => {
        expect(motivoParaEmitir(base({ estado: 'SEM_MODELO', campos: [] }), {}, false)).toMatch(/Crie o modelo/);
    });
});

describe('motivo de Convocar desligado (o mesmo que o banco confere)', () => {
    it('sem edital emitido, sem PDF publicado, publicado', () => {
        expect(motivoParaConvocar(base(), false, null)).toBe('Emita o edital antes de convocar (seção Edital e ata).');
        expect(motivoParaConvocar(base({ estado: 'EMITIDO', numero: 'ED-001/2026' }), false, null))
            .toBe('Publique o PDF do edital ED-001/2026 antes de convocar (seção Edital e ata).');
        expect(motivoParaConvocar(base({ estado: 'EMITIDO', numero: 'ED-001/2026', publicado: true }), false, null)).toBeNull();
    });
    it('lendo, erro de leitura, e sem leitura nenhuma (ops sem edital: o banco decide)', () => {
        expect(motivoParaConvocar(null, true, null)).toBe('Conferindo o edital…');
        expect(motivoParaConvocar(null, false, 'rede')).toBe('Não foi possível conferir o edital (rede).');
        expect(motivoParaConvocar(null, false, null)).toBeNull();
    });
});

describe('situação em uma linha', () => {
    it('emitido publicado × não publicado', () => {
        expect(situacaoDoEdital(base({ estado: 'EMITIDO', numero: 'ED-001/2026', publicado: true }), '28/11/2026 às 12:00'))
            .toBe('Emitido ED-001/2026 em 28/11/2026 às 12:00. PDF publicado nos documentos do condomínio (visível no portal).');
        expect(situacaoDoEdital(base({ estado: 'EMITIDO', numero: 'ED-001/2026' }))).toMatch(/"Publicar o edital" termina a emissão/);
    });
});

describe('emissão do docGen pelo TIPO do documento (ofício não muda)', () => {
    it('valoresDaNumeracao lê a máscara do tipo do documento; sem tipo, OFICIO', async () => {
        n.getNumberingConfig.mockResolvedValue(getDocTypeDefault('EDITAL_ASSEMBLEIA'));
        const doc = { organization_id: 'o1', project_id: null, empreendimento_id: 'e1', client_id: null, supplier_id: null, department_id: null };
        await valoresDaNumeracao({ ...doc, tipo_documental: 'EDITAL_ASSEMBLEIA' });
        expect(n.getNumberingConfig).toHaveBeenLastCalledWith('o1', 'EDITAL_ASSEMBLEIA');
        n.getNumberingConfig.mockResolvedValue(getDocTypeDefault('OFICIO'));
        await valoresDaNumeracao(doc);
        expect(n.getNumberingConfig).toHaveBeenLastCalledWith('o1', 'OFICIO');
        await valoresDaNumeracao({ ...doc, tipo_documental: 'OFICIO' });
        expect(n.getNumberingConfig).toHaveBeenLastCalledWith('o1', 'OFICIO');
    });

    it('pasta do edital: Condomínios / <condomínio> / Editais / <ano>; a do ofício segue igual', () => {
        expect(caminhoDaPastaDoEdital('Bella Vista', '2026')).toEqual(['Condomínios', 'Bella Vista', 'Editais', '2026']);
        expect(caminhoDaPastaDoEdital('  ', '2026')).toEqual(['Condomínios', 'Sem nome', 'Editais', '2026']);
        expect(caminhoDaPasta('2026', 'Engenharia')).toEqual(['Ofícios', '2026', 'Engenharia']);
    });

    it('no GED: "Edital de assembleia" para o edital; "Ofício" para o ofício (como antes)', () => {
        expect(PERFIL_DO_ARQUIVO.EDITAL_ASSEMBLEIA).toEqual({ nome: 'Edital', tipoDocumento: 'Edital de assembleia', etiqueta: 'edital' });
        expect(PERFIL_DO_ARQUIVO.OFICIO).toEqual({ nome: 'Ofício', tipoDocumento: 'Ofício', etiqueta: 'oficio' });
    });
});
