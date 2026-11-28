import { describe, it, expect, vi } from 'vitest';

// contextoDeExemplo/tabelas importam o conversor da assembleia, que importa o cliente.
vi.mock('../lib/supabase', () => ({ supabase: { from: () => { throw new Error('sem banco no teste'); } } }));

import { getSchema } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import TextAlign from '@tiptap/extension-text-align';
import { TableKit } from '@tiptap/extension-table';
import { Anexos, Assinaturas, CampoLivre, Condicional, TabelaDinamica, Variavel } from '../components/oficios/editorExtensoes';
import {
    CAMPOS_LIVRES_EDITAL, CAMPOS_OBRIGATORIOS_EDITAL, CONTEUDO_PADRAO_EDITAL, modeloAtivoDoEdital, modeloPadraoDoEdital,
} from '../services/docGen/modeloPadraoEdital';
import { contextoDeExemplo, gruposDoTipo, resolverTodos } from '../services/docGen/catalogoCampos';
import { fontesDoTipo, tabelasDoDocumento } from '../services/docGen/tabelasDinamicas';
import { camposLivresDoModelo, chavesDoModelo, condicoesDoModelo, modeloTem, montarDocDefinition } from '../services/docGen/motorRender';
import { erroDaCondicao } from '../services/docGen/condicional';
import { LAYOUT_PADRAO, type DocGenModelo, type DocTipTap } from '../types/docGen';

/**
 * E3 do edital de assembleia (docs/planos/2026-11-27-edital-assembleia-modelo.md):
 * o modelo padrão é o texto aprovado com variáveis/tabelas/condições/campos livres —
 * tem de abrir no editor (schema do TipTap) e sair no PDF da prévia sem pendência.
 */

const ofertadas = new Set(gruposDoTipo('EDITAL_ASSEMBLEIA').flatMap(g => g.campos.map(c => c.chave)));
const fontesEdital = new Set(fontesDoTipo('EDITAL_ASSEMBLEIA').map(f => f.id));

// Pendência no PDF = texto "[[…]]" (variável, campo livre, tabela ou condição); o `[[{` cru é corpo de tabela do pdfmake.
const PENDENCIA = /\[\[[^[\]{}"]+\]\]/;

const doc = (): DocTipTap => JSON.parse(JSON.stringify(CONTEUDO_PADRAO_EDITAL));

function render(ctx = contextoDeExemplo(), conteudo = doc()) {
    const camposLivres: Record<string, DocTipTap> = {};
    for (const c of camposLivresDoModelo(conteudo)) {
        camposLivres[c.nome] = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: `Texto do ${c.nome}` }] }] };
    }
    const def = montarDocDefinition({
        conteudo, layout: LAYOUT_PADRAO, valores: resolverTodos(ctx), camposLivres, assinaturas: [], anexos: [],
        logoDataUrl: null, titulo: 'Prévia', tabelas: tabelasDoDocumento({ conteudo }, ctx), marcarCondicaoInvalida: true,
    });
    return JSON.stringify(def.content);
}

describe('CONTEUDO_PADRAO_EDITAL', () => {
    it('é um documento válido no schema do editor (os mesmos nós do EditorRico)', () => {
        const schema = getSchema([
            StarterKit.configure({ heading: { levels: [1, 2, 3] } }),
            TextAlign.configure({ types: ['heading', 'paragraph'] }),
            TableKit.configure({ table: { resizable: false } }),
            Variavel, CampoLivre, Assinaturas, Anexos, Condicional, TabelaDinamica,
        ]);
        const no = schema.nodeFromJSON(CONTEUDO_PADRAO_EDITAL);
        expect(() => no.check()).not.toThrow();
    });

    it('toda variável é oferecida ao edital, toda tabela é fonte do edital, toda condição é válida', () => {
        const chaves = chavesDoModelo(CONTEUDO_PADRAO_EDITAL);
        expect(chaves.filter(c => !ofertadas.has(c))).toEqual([]);
        expect(chaves).toEqual(expect.arrayContaining([
            'assembleia.tipo', 'assembleia.titulo', 'assembleia.forma', 'assembleia.primeira_convocacao', 'assembleia.segunda_convocacao',
            'assembleia.local', 'assembleia.link', 'assembleia.regra_instalacao', 'assembleia.regra_impedimento', 'assembleia.instrucoes_voto',
            'assembleia.data_emissao', 'condominio.nome', 'condominio.cnpj', 'condominio.endereco', 'condominio.cidade_uf',
        ]));
        const fontes: string[] = [];
        const percorrer = (n: { type: string; attrs?: Record<string, unknown>; content?: unknown[] }) => {
            if (n.type === 'tabelaDinamica') fontes.push(String(n.attrs?.fonte));
            (n.content as typeof n[] | undefined)?.forEach(percorrer);
        };
        percorrer(CONTEUDO_PADRAO_EDITAL as never);
        expect(fontes).toEqual(['assembleia_pauta', 'assembleia_candidaturas']);
        expect(fontes.every(f => fontesEdital.has(f))).toBe(true);
        const condicoes = condicoesDoModelo(CONTEUDO_PADRAO_EDITAL);
        expect(condicoes).toEqual(['condominio.cnpj preenchido', 'assembleia.link preenchido']);
        expect(condicoes.map(erroDaCondicao)).toEqual([null, null]);
        expect(CAMPOS_OBRIGATORIOS_EDITAL.every(c => chaves.includes(c))).toBe(true);
    });

    it('campos livres: convocante, qualificação, entrega e contato (o fecho repete os dois primeiros); sem bloco de assinaturas', () => {
        expect(camposLivresDoModelo(CONTEUDO_PADRAO_EDITAL)).toEqual(
            Object.entries(CAMPOS_LIVRES_EDITAL).map(([nome, rotulo]) => ({ nome, rotulo })),
        );
        expect(modeloTem(CONTEUDO_PADRAO_EDITAL, 'assinaturas')).toBe(false);
    });

    it('com o contexto de exemplo: o PDF sai sem [[…]], com o texto aprovado, a pauta, as chapas, o CNPJ e o link', () => {
        const json = render();
        expect(json).not.toMatch(PENDENCIA);
        for (const trecho of [
            'Edital de convocação', 'Assembleia Geral Extraordinária', 'Instalação do condomínio e eleição do síndico',
            'Condomínio Residencial Central', '45.987.654/0001-32', 'https://meet.exemplo.com.br/assembleia',
            '(horário de Brasília)', 'Chapa 1 — Ana Pereira', 'Previsão orçamentária', 'CC art. 1.333', 'CC art. 1.354',
            'Texto do convocante', 'Texto do qualificacao', 'Texto do entrega', 'Texto do contato', 'Cambuí/MG',
        ]) expect(json, trecho).toContain(trecho);
    });

    it('sem CNPJ e sem link: as linhas condicionais somem (nada de [[condominio.cnpj]] nem "Transmissão:")', () => {
        const ctx = contextoDeExemplo();
        ctx.empreendimento = { ...ctx.empreendimento!, condominio_cnpj: null } as typeof ctx.empreendimento;
        ctx.assembleia = { ...ctx.assembleia!, assembleia: { ...ctx.assembleia!.assembleia, linkTransmissao: null } };
        const json = render(ctx);
        expect(json).not.toMatch(PENDENCIA);
        expect(json).not.toContain('CNPJ:');
        expect(json).not.toContain('Transmissão:');
        // A régua enxerga a pendência: sem assembleia, as variáveis dela aparecem.
        expect(render({ ...contextoDeExemplo(), assembleia: null })).toContain('[[assembleia.titulo]]');
        expect('x [[Convocante (nome de quem convoca)]] y').toMatch(PENDENCIA);
    });

    it('a prévia do modelo (previaDoModelo, pdfmake de verdade) gera o PDF sem erro', async () => {
        const { previaDoModelo } = await import('../services/docGen/previa');
        const blob = await previaDoModelo({ conteudo: CONTEUDO_PADRAO_EDITAL, layout: LAYOUT_PADRAO, titulo: 'Edital de assembleia', organization: null });
        expect(blob.size).toBeGreaterThan(1000);
    }, 30000);
});

describe('modeloPadraoDoEdital / modeloAtivoDoEdital', () => {
    it('padrão: tipo EDITAL_ASSEMBLEIA, nome, categoria jurídico, sem aprovação nem assinatura', () => {
        const m = modeloPadraoDoEdital('ativo');
        expect(m).toMatchObject({
            nome: 'Edital de assembleia', tipo_documental: 'EDITAL_ASSEMBLEIA', categoria_ged: 'juridico', status: 'ativo',
            exige_aprovacao: false, exige_assinatura: false, conteudo: CONTEUDO_PADRAO_EDITAL, layout: LAYOUT_PADRAO,
        });
        expect('organization_id' in m).toBe(false);
    });

    it('ativo = o mesmo critério do banco: ativo do tipo edital, alterado por último (desempate pelo id)', () => {
        const mo = (id: string, tipo: DocGenModelo['tipo_documental'], status: DocGenModelo['status'], updated_at: string) =>
            ({ id, tipo_documental: tipo, status, updated_at } as DocGenModelo);
        expect(modeloAtivoDoEdital([])).toBeNull();
        expect(modeloAtivoDoEdital([mo('a', 'OFICIO', 'ativo', '2026-11-30'), mo('b', 'EDITAL_ASSEMBLEIA', 'rascunho', '2026-11-30')])).toBeNull();
        expect(modeloAtivoDoEdital([
            mo('c', 'EDITAL_ASSEMBLEIA', 'ativo', '2026-11-01'),
            mo('e', 'EDITAL_ASSEMBLEIA', 'ativo', '2026-11-20'),
            mo('d', 'EDITAL_ASSEMBLEIA', 'ativo', '2026-11-20'),
            mo('f', 'EDITAL_ASSEMBLEIA', 'inativo', '2026-11-29'),
        ])!.id).toBe('d');
    });
});
