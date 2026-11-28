import { describe, it, expect, vi } from 'vitest';

// contextoAssembleia lê as linhas cruas com o conversor do serviço da assembleia, que importa o cliente.
vi.mock('../lib/supabase', () => ({ supabase: { from: () => { throw new Error('sem banco no teste'); }, rpc: () => { throw new Error('sem banco no teste'); } } }));

import {
    CAMPOS_POR_CHAVE, GRUPOS_DOC, GRUPOS_EDITAL_ASSEMBLEIA, contextoDeExemplo, gruposDoTipo, resolverCampos, resolverTodos,
    rotuloDaChave, type ContextoDoc,
} from '../services/docGen/catalogoCampos';
import {
    FONTES_TABELA, FONTES_TABELA_EDITAL_ASSEMBLEIA, FONTE_POR_ID, fontesDoTipo, tabelasDoDocumento,
} from '../services/docGen/tabelasDinamicas';
import {
    contextoDaAssembleia, entradaDoPayloadDoSindico, organizacaoDoPayloadDoSindico, type PayloadEditalDoSindico,
} from '../services/docGen/contextoAssembleia';
import { montarDocDefinition } from '../services/docGen/motorRender';
import {
    INSTRUCOES_VOTO, REGRA_IMPEDIMENTO, REGRA_INSTALACAO, REGRA_QUORUM, ROTULO_FORMA_DE_VOTO, dataHoraBrasilia, formaDaAssembleia,
} from '../utils/assembleiaTextos';
import { LAYOUT_PADRAO, type DocTipTap } from '../types/docGen';
import type { Empreendimento } from '../types/empreendimento';

/**
 * E2 do edital de assembleia (docs/planos/2026-11-27-edital-assembleia-modelo.md):
 * variáveis assembleia.* e condominio.*, tabelas da pauta e das candidaturas, o
 * contexto montado a partir do payload do síndico e a prévia sem [[…]].
 */

// 19:00 de Brasília; e a 2ª às 23:30 de Brasília = 02:30 do DIA SEGUINTE em UTC (o CI roda em UTC).
const PRIMEIRA = '2026-12-10T22:00:00Z';
const SEGUNDA = '2026-12-11T02:30:00Z';

const assembleia = {
    id: 'a1', tipo: 'AGE' as const, titulo: 'Instalação do condomínio e eleição do síndico', status: 'RASCUNHO' as const,
    local: 'Salão de festas', linkTransmissao: 'https://meet.exemplo/abc',
    primeiraConvocacaoEm: PRIMEIRA, segundaConvocacaoEm: SEGUNDA,
};

// Fora de ordem de propósito: o contexto ordena pela `ordem`.
const itens = [
    { ordem: 2, titulo: 'Eleição do síndico', descricao: null, tipo: 'ESCOLHA' as const, opcoes: ['Chapa 1 — Ana', 'Chapa 2 — Bruno'], quorum: 'MAIORIA_PRESENTES' as const },
    { ordem: 1, titulo: 'Instalação do condomínio', descricao: 'Aprovar a instalação', tipo: 'APROVACAO' as const, opcoes: null, quorum: 'DOIS_TERCOS' as const },
];

const condominio = {
    id: 'e1', name: '010 - Bella Vista', code: '010',
    condominio_razao_social: 'Condomínio Residencial Bella Vista', condominio_cnpj: '12345678000190',
    endereco_street: 'Rua das Palmeiras', endereco_number: '10', endereco_complement: null,
    endereco_neighborhood: 'Centro', endereco_city: 'Cambuí', endereco_state: 'MG', endereco_zip_code: '37600-000',
} as unknown as Empreendimento;

const ctxDoEdital = (extra: Partial<ContextoDoc> = {}): ContextoDoc => ({
    ...contextoDaAssembleia({ assembleia, itens, condominio }),
    documento: { data: '2026-11-27' },
    ...extra,
});

const CHAVES_ASSEMBLEIA = GRUPOS_EDITAL_ASSEMBLEIA.find(g => g.id === 'assembleia')!.campos.map(c => c.chave);

describe('edital · variáveis assembleia.*', () => {
    it('cada variável sai da assembleia, com os textos de utils/assembleiaTextos', () => {
        const v = resolverTodos(ctxDoEdital());
        expect(v['assembleia.titulo']).toBe('Instalação do condomínio e eleição do síndico');
        expect(v['assembleia.tipo']).toBe('Assembleia Geral Extraordinária');
        expect(v['assembleia.tipo_sigla']).toBe('AGE');
        expect(v['assembleia.primeira_convocacao']).toBe('10/12/2026 às 19:00');
        expect(v['assembleia.local']).toBe('Salão de festas');
        expect(v['assembleia.link']).toBe('https://meet.exemplo/abc');
        expect(v['assembleia.forma']).toBe(formaDaAssembleia(assembleia));
        expect(v['assembleia.instrucoes_voto']).toBe(INSTRUCOES_VOTO);
        expect(v['assembleia.regra_instalacao']).toBe(REGRA_INSTALACAO);
        expect(v['assembleia.regra_impedimento']).toBe(REGRA_IMPEDIMENTO);
        expect(v['assembleia.data_emissao']).toBe('27/11/2026');
    });

    it('hora no fuso de Brasília, igual a dataHoraBrasilia — 23:30 de Brasília não vira o dia seguinte (UTC)', () => {
        const v = resolverTodos(ctxDoEdital());
        expect(v['assembleia.segunda_convocacao']).toBe('10/12/2026 às 23:30');
        expect(v['assembleia.segunda_convocacao']).toBe(dataHoraBrasilia(SEGUNDA));
        expect(v['assembleia.primeira_convocacao']).toBe(dataHoraBrasilia(PRIMEIRA));
    });

    it('só por transmissão: local = "somente por transmissão" e a forma é eletrônica; sem data = pendência', () => {
        const a = { ...assembleia, local: '  ', primeiraConvocacaoEm: null, segundaConvocacaoEm: null };
        const v = resolverTodos({ ...contextoDaAssembleia({ assembleia: a, itens }) });
        expect(v['assembleia.local']).toBe('somente por transmissão');
        expect(v['assembleia.forma']).toBe(formaDaAssembleia(a));
        expect(v['assembleia.forma']).toContain('de forma eletrônica');
        expect(v['assembleia.primeira_convocacao']).toBe('');
        expect(v['assembleia.segunda_convocacao']).toBe('');
        const semNada = resolverTodos({ ...contextoDaAssembleia({ assembleia: { ...a, linkTransmissao: null }, itens }) });
        expect(semNada['assembleia.local']).toBe('');
        expect(semNada['assembleia.link']).toBe('');
    });

    it('sem assembleia no contexto: toda variável da assembleia fica pendente (string vazia)', () => {
        const v = resolverCampos(CHAVES_ASSEMBLEIA, {});
        for (const ch of CHAVES_ASSEMBLEIA) expect(v[ch], ch).toBe('');
    });
});

describe('edital · variáveis condominio.*', () => {
    it('nome = razão social (o mesmo critério de nomeDoCondominioNosDocumentos), CNPJ formatado, endereço', () => {
        const v = resolverTodos(ctxDoEdital());
        expect(v['condominio.nome']).toBe('Condomínio Residencial Bella Vista');
        expect(v['condominio.cnpj']).toBe('12.345.678/0001-90');
        expect(v['condominio.endereco']).toBe('Rua das Palmeiras, 10');
        expect(v['condominio.endereco_completo']).toBe('Rua das Palmeiras, 10 - Centro - Cambuí/MG - CEP 37600-000');
        expect(v['condominio.cidade_uf']).toBe('Cambuí/MG');
    });

    it('razão social em branco cai no nome do cadastro; sem CNPJ fica pendente (o modelo usa condição)', () => {
        const c = { ...condominio, condominio_razao_social: '   ', condominio_cnpj: null } as unknown as Empreendimento;
        const v = resolverTodos({ ...contextoDaAssembleia({ assembleia, itens, condominio: c }) });
        expect(v['condominio.nome']).toBe('010 - Bella Vista');
        expect(v['condominio.cnpj']).toBe('');
    });
});

describe('edital · tabelas dinâmicas', () => {
    const pauta = FONTE_POR_ID['assembleia_pauta'];
    const candidaturas = FONTE_POR_ID['assembleia_candidaturas'];

    it('pauta: #, item, forma de voto e quórum (rótulo — regra legal, como no edital antigo), na ordem da pauta', () => {
        const t = pauta.montar(ctxDoEdital());
        expect(t.colunas).toEqual(['#', 'Item', 'Forma de voto', 'Quórum']);
        expect(t.linhas).toEqual([
            ['1', 'Instalação do condomínio — Aprovar a instalação', 'Sim / Não / Abstenção', `2/3 dos condôminos — ${REGRA_QUORUM.DOIS_TERCOS}`],
            ['2', 'Eleição do síndico', 'Escolha entre os candidatos/chapas', `Maioria dos presentes — ${REGRA_QUORUM.MAIORIA_PRESENTES}`],
        ]);
        expect(t.linhas[0][3]).toContain('CC arts. 1.341 I, 1.342 e 1.351');
        expect(t.vazia).toBeNull();
        expect(ROTULO_FORMA_DE_VOTO.ESCOLHA).toBe('Escolha entre os candidatos/chapas');
        expect(ROTULO_FORMA_DE_VOTO.APROVACAO).toBe('Sim / Não / Abstenção');
    });

    it('candidaturas: só os itens de ESCOLHA, opções juntadas por " · "', () => {
        const t = candidaturas.montar(ctxDoEdital());
        expect(t.colunas).toEqual(['Cargo', 'Candidatos']);
        expect(t.linhas).toEqual([['Eleição do síndico', 'Chapa 1 — Ana · Chapa 2 — Bruno']]);
        expect(t.vazia).toBeNull();
    });

    it('candidaturas: opção vazia ou só espaços não vira candidato', () => {
        const comBranco = [{ ...itens[0], opcoes: ['  Chapa 1 — Ana ', '   ', '', 'Chapa 2 — Bruno'] }];
        const t = candidaturas.montar({ ...contextoDaAssembleia({ assembleia, itens: comBranco }) });
        expect(t.linhas).toEqual([['Eleição do síndico', 'Chapa 1 — Ana · Chapa 2 — Bruno']]);
    });

    it('pauta só de aprovação: candidaturas vazia com o motivo', () => {
        const t = candidaturas.montar({ ...contextoDaAssembleia({ assembleia, itens: [itens[1]] }) });
        expect(t.linhas).toEqual([]);
        expect(t.vazia).toBe('Não há eleição de candidatos ou chapas nesta pauta.');
    });

    it('sem assembleia: as duas tabelas vazias com o motivo; pauta vazia diz que não há item', () => {
        for (const f of [pauta, candidaturas]) {
            const t = f.montar({});
            expect(t.linhas).toEqual([]);
            expect(t.vazia).toBe('Sem assembleia vinculada ao documento.');
        }
        expect(pauta.montar({ ...contextoDaAssembleia({ assembleia, itens: [] }) }).vazia).toBe('Nenhum item na pauta.');
    });

    it('tabelasDoDocumento monta as fontes do edital usadas no modelo', () => {
        const conteudo: DocTipTap = { type: 'doc', content: [
            { type: 'tabelaDinamica', attrs: { fonte: 'assembleia_pauta' } },
            { type: 'tabelaDinamica', attrs: { fonte: 'assembleia_candidaturas' } },
        ] };
        const t = tabelasDoDocumento({ conteudo }, ctxDoEdital());
        expect(Object.keys(t)).toEqual(['assembleia_pauta', 'assembleia_candidaturas']);
        expect(t.assembleia_pauta.linhas).toHaveLength(2);
    });
});

describe('edital · por tipo documental (Ofícios não mudam)', () => {
    it('GRUPOS_DOC e FONTES_TABELA continuam os dos ofícios — o painel de variáveis dos ofícios não vê o edital', () => {
        expect(GRUPOS_DOC.map(g => g.id)).toEqual(['empresa', 'destinatario', 'documento', 'assinante', 'usuario', 'obra', 'empreendimento', 'contrato', 'cliente', 'fornecedor']);
        expect(FONTES_TABELA.map(f => f.id)).toEqual(['parcelas_em_aberto', 'parcelas_pagas', 'medicoes', 'anexos']);
    });

    it('gruposDoTipo / fontesDoTipo: OFICIO (padrão) sem os do edital; EDITAL_ASSEMBLEIA com eles', () => {
        expect(gruposDoTipo().map(g => g.id)).toEqual(GRUPOS_DOC.map(g => g.id));
        expect(gruposDoTipo('OFICIO').map(g => g.id)).not.toContain('assembleia');
        const doEdital = gruposDoTipo('EDITAL_ASSEMBLEIA').map(g => g.id);
        expect(doEdital).toEqual(expect.arrayContaining(['assembleia', 'condominio', 'empresa', 'documento', 'assinante', 'usuario']));
        expect(fontesDoTipo().map(f => f.id)).toEqual(FONTES_TABELA.map(f => f.id));
        expect(fontesDoTipo('EDITAL_ASSEMBLEIA').map(f => f.id)).toEqual(expect.arrayContaining(['assembleia_pauta', 'assembleia_candidaturas', 'anexos']));
        for (const g of GRUPOS_EDITAL_ASSEMBLEIA) expect(g.tipos).toEqual(['EDITAL_ASSEMBLEIA']);
        for (const f of FONTES_TABELA_EDITAL_ASSEMBLEIA) expect(f.tipos).toEqual(['EDITAL_ASSEMBLEIA']);
    });

    it('as chaves do edital resolvem por CAMPOS_POR_CHAVE e têm rótulo', () => {
        expect(CAMPOS_POR_CHAVE['assembleia.titulo']).toBeDefined();
        expect(CAMPOS_POR_CHAVE['condominio.nome']).toBeDefined();
        expect(rotuloDaChave('assembleia.primeira_convocacao')).toBe('Assembleia › 1ª convocação (data e hora)');
        expect(rotuloDaChave('condominio.nome')).toBe('Condomínio › Nome (razão social)');
    });
});

describe('edital · contexto a partir do payload do síndico (sindico_portal_edital_contexto)', () => {
    const payload: PayloadEditalDoSindico = {
        organizacao: { id: 'o1', name: 'Administradora Exemplo', cnpj: '11.222.333/0001-44', email: 'adm@exemplo.com', phone: '(35) 3000-0000', website: null, logo_url: 'https://x/logo.png', address: { city: 'Cambuí', state: 'MG' }, code: 'ADM' },
        condominio: { ...(condominio as unknown as Record<string, unknown>), organization_id: 'o0', condominio_org_id: 'o1', sindico_client_id: 'c1', sindico_mandato_inicio: null, sindico_mandato_fim: null },
        sindico: { clientId: 'c1', nome: 'Ana' },
        assembleia: {
            id: 'a1', organization_id: 'o1', empreendimento_id: 'e1', tipo: 'AGE', titulo: 'Instalação do condomínio e eleição do síndico',
            local: 'Salão de festas', link_transmissao: 'https://meet.exemplo/abc', primeira_convocacao_em: PRIMEIRA, segunda_convocacao_em: SEGUNDA,
            status: 'RASCUNHO', created_at: '2026-11-20T10:00:00Z', updated_at: '2026-11-20T10:00:00Z',
        },
        itens: [
            { id: 'i2', assembleia_id: 'a1', ordem: 2, titulo: 'Eleição do síndico', descricao: null, tipo: 'ESCOLHA', opcoes: ['Chapa 1 — Ana', 'Chapa 2 — Bruno'], quorum: 'MAIORIA_PRESENTES', assunto: 'ELEGER_SINDICO', deliberacao: null },
            { id: 'i1', assembleia_id: 'a1', ordem: 1, titulo: 'Instalação do condomínio', descricao: 'Aprovar a instalação', tipo: 'APROVACAO', opcoes: null, quorum: 'DOIS_TERCOS', assunto: 'OUTRO', deliberacao: null },
        ],
        modelo: null, fonte: null, edital: null, assinaturas: [],
    };

    it('linhas cruas → o mesmo contexto do gestor (mesmas variáveis e tabelas)', () => {
        const ctx: ContextoDoc = { ...contextoDaAssembleia(entradaDoPayloadDoSindico(payload)), documento: { data: '2026-11-27' } };
        expect(ctx.assembleia?.itens.map(i => i.ordem)).toEqual([1, 2]);
        expect(ctx.empreendimento?.condominio_razao_social).toBe('Condomínio Residencial Bella Vista');
        const v = resolverTodos(ctx);
        const g = resolverTodos(ctxDoEdital());
        for (const ch of [...CHAVES_ASSEMBLEIA, 'condominio.nome', 'condominio.cnpj', 'condominio.endereco_completo']) expect(v[ch], ch).toBe(g[ch]);
        expect(FONTE_POR_ID.assembleia_pauta.montar(ctx)).toEqual(FONTE_POR_ID.assembleia_pauta.montar(ctxDoEdital()));
        expect(FONTE_POR_ID.assembleia_candidaturas.montar(ctx)).toEqual(FONTE_POR_ID.assembleia_candidaturas.montar(ctxDoEdital()));
    });

    it('organização operadora do payload → Organization (empresa.* do edital do síndico)', () => {
        const org = organizacaoDoPayloadDoSindico(payload.organizacao);
        expect(org).toMatchObject({ id: 'o1', name: 'Administradora Exemplo', logoUrl: 'https://x/logo.png', address: { city: 'Cambuí', state: 'MG' } });
        const v = resolverCampos(['empresa.razao_social', 'empresa.cnpj', 'empresa.cidade_uf'], { organization: org });
        expect(v).toEqual({ 'empresa.razao_social': 'Administradora Exemplo', 'empresa.cnpj': '11.222.333/0001-44', 'empresa.cidade_uf': 'Cambuí/MG' });
        expect(organizacaoDoPayloadDoSindico({ id: 'o2', name: 'X', address: null }).address).toEqual({});
    });
});

describe('edital · prévia do modelo (contextoDeExemplo)', () => {
    it('o exemplo resolve toda variável do edital e monta as duas tabelas', () => {
        const ctx = contextoDeExemplo('2026-10-07');
        const v = resolverTodos(ctx);
        const vazias = GRUPOS_EDITAL_ASSEMBLEIA.flatMap(g => g.campos.map(c => c.chave)).filter(ch => !v[ch]);
        expect(vazias).toEqual([]);
        for (const f of FONTES_TABELA_EDITAL_ASSEMBLEIA) {
            const t = f.montar(ctx);
            expect(t.linhas.length, f.id).toBeGreaterThan(0);
        }
    });

    it('modelo com TODAS as variáveis e tabelas do edital: o PDF da prévia não tem [[…]]', () => {
        const ctx = contextoDeExemplo();
        const chaves = GRUPOS_EDITAL_ASSEMBLEIA.flatMap(g => g.campos.map(c => c.chave));
        const conteudo: DocTipTap = { type: 'doc', content: [
            ...chaves.map(chave => ({ type: 'paragraph', content: [{ type: 'variavel', attrs: { chave } }] })),
            ...FONTES_TABELA_EDITAL_ASSEMBLEIA.map(f => ({ type: 'tabelaDinamica', attrs: { fonte: f.id } })),
        ] };
        const def = montarDocDefinition({
            conteudo, layout: LAYOUT_PADRAO, valores: resolverTodos(ctx), camposLivres: {}, assinaturas: [], anexos: [],
            logoDataUrl: null, titulo: 'Prévia', tabelas: tabelasDoDocumento({ conteudo }, ctx), marcarCondicaoInvalida: true,
        });
        const json = JSON.stringify(def.content);
        // `[[` cru também é o corpo de tabela do pdfmake; a pendência é o texto "[[grupo.campo]]".
        expect(json).not.toMatch(/\[\[[a-z_]+\.[\w]+\]\]/i);
        expect(json).toContain('Chapa 1');
        // A régua pega a pendência de verdade: tirando a assembleia, as variáveis dela aparecem como [[…]].
        const semAssembleia = JSON.stringify(montarDocDefinition({
            conteudo, layout: LAYOUT_PADRAO, valores: resolverTodos({ ...ctx, assembleia: null }), marcarCondicaoInvalida: true,
        }).content);
        expect(semAssembleia).toContain('[[assembleia.titulo]]');
    });
});
