// @vitest-environment jsdom
/**
 * E5 — o edital numerado na tela da assembleia do PORTAL DO SÍNDICO (a MESMA tela do gestor,
 * `accent="portal"`, só pela porta `ops`). Plano: docs/planos/2026-11-27-edital-assembleia-modelo.md.
 *
 * `ops` falso (as portas têm o próprio teste: sindicoEditalPorta.test.ts) e o editor do campo
 * trocado por uma caixa simples que devolve o documento (o editor real tem o próprio teste:
 * sindicoEditalCampoLivre.test.ts). Aqui se trava o que só a TELA decide:
 *   • a caixa "Dados do edital" no portal usa o editor limitado (não a caixa de texto do gestor),
 *     em coral; sem Enviar/Retirar da aprovação, Excluir nem Cancelar (são da administradora);
 *   • campo da administração fora da gramática aparece SEM edição, com o motivo à vista;
 *   • gravar sobre um edital APROVADO avisa (à vista e na confirmação) que volta a rascunho;
 *   • formatação fora da gramática desliga Gravar e Emitir com o motivo à vista;
 *   • Emitir passa a versão lida; "Convocar" desligado com o motivo até emitido e publicado;
 *   • erro de qualquer ação aparece no card.
 */
import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/supabase', () => ({ supabase: {} }));
vi.mock('../components/condominio/assembleia/EditorDoCampoLivre', async () => {
    const R = await vi.importActual<typeof import('react')>('react');
    const { docDoTexto, textoDoCampo } = await vi.importActual<typeof import('../services/docGen/editalDaAssembleia')>('../services/docGen/editalDaAssembleia');
    const link = (t: string) => ({ type: 'doc', content: [{ type: 'paragraph', content: [
        { type: 'text', text: t, marks: [{ type: 'link', attrs: { href: 'https://x.invalid' } }] }] }] });
    const Falso = ({ rotuloId, value, onChange, disabled }: { rotuloId: string; value: never; onChange: (d: unknown) => void; disabled?: boolean }) =>
        R.createElement('textarea', {
            'aria-labelledby': rotuloId, 'data-editor': 'campo-livre', disabled, defaultValue: textoDoCampo(value).texto,
            onChange: (ev: { target: { value: string } }) => onChange(ev.target.value.startsWith('LINK:')
                ? link(ev.target.value.slice(5)) : docDoTexto(ev.target.value)),
        });
    return { default: Falso, EditorDoCampoLivre: Falso };
});

import { ConfirmProvider } from '../components/ui/confirm';
import AssembleiaDetalheView from '../components/condominio/AssembleiaDetalheView';
import type { Assembleia, AssembleiaCarregada, ItemAssembleia, OperacoesAssembleia } from '../services/condominioAssembleiaService';
import { docDoTexto, type CampoDoEdital, type EditalDaAssembleia } from '../services/docGen/editalDaAssembleia';
import { MOTIVO_FORMATACAO_DA_ADMINISTRACAO } from '../services/docGen/campoLivreDoSindico';
import type { DocTipTap } from '../types/docGen';

const E = { id: 'c1', name: 'Bella Vista', code: 'BV', condominio_razao_social: 'Condomínio Bella Vista', condominio_cnpj: null };
const DIA = 24 * 3600_000;
const futuro = (ms: number) => new Date(Date.now() + ms).toISOString();

function assembleia(over: Partial<Assembleia> = {}): Assembleia {
    return {
        id: 'a1', organizationId: 'org-condo', empreendimentoId: 'c1', tipo: 'AGE', titulo: 'Instalação',
        local: 'Salão', linkTransmissao: null, primeiraConvocacaoEm: futuro(10 * DIA), segundaConvocacaoEm: futuro(10 * DIA + 1800_000),
        status: 'RASCUNHO', convocadaEm: null, avisoId: null, editalEntregueEm: null, instaladaEm: null, instaladaConvocacao: null,
        quorumInstalacao: null, presidenteNome: null, secretarioNome: null, observacaoGeral: null, encerradaEm: null,
        retrato: null, ataDocumentoId: null, editalDocumentoId: null, canceladaEm: null, motivoCancelamento: null,
        createdBy: null, createdAt: '2026-11-20T12:00:00Z', updatedAt: '2026-11-20T12:00:00Z',
        ...over,
    };
}

const ITENS: ItemAssembleia[] = [
    { id: 'i1', assembleiaId: 'a1', ordem: 1, titulo: 'Eleger síndico', descricao: null, tipo: 'ESCOLHA',
        opcoes: ['Ana', 'Bruno'], quorum: 'MAIORIA_PRESENTES', assunto: null, deliberacao: null },
];

const campo = (nome: string, rotulo: string, texto: string, sugestao = '', over: Partial<CampoDoEdital> = {}): CampoDoEdital => ({
    nome, rotulo, texto, sugestao, formatado: false, doc: texto ? docDoTexto(texto) : null, travado: null, ...over,
});
const VAZIOS = [
    campo('convocante', 'Convocante', '', 'Sara Souza'),
    campo('qualificacao', 'Na qualidade de', ''),
    campo('entrega', 'Data e forma de entrega', '', '28/11/2026, pelo Portal do Cliente'),
    campo('contato', 'Telefone e e-mail', '', '(35) 3000-0000 · adm@exemplo.com'),
];
const CHEIOS = [
    campo('convocante', 'Convocante', 'Sara Souza'),
    campo('qualificacao', 'Na qualidade de', 'síndica'),
    campo('entrega', 'Data e forma de entrega', '28/11/2026, pelo Portal do Cliente'),
    campo('contato', 'Telefone e e-mail', '(35) 3000-0000'),
];

function edital(over: Partial<EditalDaAssembleia> = {}): EditalDaAssembleia {
    return {
        estado: 'A_CRIAR', documentoId: null, numero: null, versao: null, emitidoEm: null, arquivadoNoGed: false,
        publicado: false, modelo: { id: 'm1', nome: 'Edital de assembleia' }, exigeAprovacao: false, exigeAssinatura: false,
        faltamAssinar: [], campos: VAZIOS, pendencias: [], portaDoSindico: true, ...over,
    };
}
const RASCUNHO = edital({ estado: 'RASCUNHO', documentoId: 'd1', versao: 3, campos: CHEIOS });
const EMITIDO = edital({ estado: 'EMITIDO', documentoId: 'd1', numero: 'ED-001/2026', versao: 3, emitidoEm: '2026-11-28T15:00:00Z',
    arquivadoNoGed: true, publicado: true, campos: CHEIOS });

/** As portas do SÍNDICO: sem enviar/retirar da aprovação, excluir nem cancelar. */
function opsDoSindico(a: Assembleia, ed: EditalDaAssembleia, extra: Partial<OperacoesAssembleia> = {}) {
    const dados: AssembleiaCarregada = { assembleia: a, itens: ITENS, unidades: [], votos: [] };
    const base = {
        carregar: vi.fn(async () => dados),
        apuracao: vi.fn(), impedimentos: vi.fn(async () => []), convocar: vi.fn(), cancelar: vi.fn(),
        registrarPresenca: vi.fn(), instalar: vi.fn(), lancarVoto: vi.fn(), encerrar: vi.fn(), vincularAta: vi.fn(),
        marcarImpedida: vi.fn(), cotasConferidas: vi.fn(async () => true), unidadesFora: vi.fn(async () => [] as string[]),
        leiturasDoAviso: vi.fn(async () => 0), enviarDocumento: vi.fn(), abrirDocumento: vi.fn(async () => 'https://x'),
        listar: vi.fn(async () => []), salvarRascunho: vi.fn(), salvarItens: vi.fn(), excluirRascunho: vi.fn(),
        edital: vi.fn(async () => ed),
        gravarDadosDoEdital: vi.fn(async () => ({ ...ed, estado: 'RASCUNHO' as const, documentoId: 'd1', versao: (ed.versao ?? 0) + 1 })),
        emitirEdital: vi.fn(async () => EMITIDO),
    };
    return { ...base, ...extra } as typeof base & OperacoesAssembleia;
}

function montar(ops: OperacoesAssembleia) {
    return render(
        <ConfirmProvider>
            <AssembleiaDetalheView assembleiaId="a1" empreendimento={E} ops={ops} onVoltar={() => {}} accent="portal" />
        </ConfirmProvider>,
    );
}

const caixa = () => screen.findByRole('region', { name: 'Dados do edital' });
const editores = (c: HTMLElement) => c.querySelectorAll('[data-editor="campo-livre"]');

beforeEach(() => { vi.clearAllMocks(); });

describe('portal: caixa "Dados do edital" com o editor limitado, no coral', () => {
    it('abre com as sugestões, sem caixa de texto do gestor; Emitir desligado com o motivo à vista; coral', async () => {
        montar(opsDoSindico(assembleia(), edital()));
        const c = await caixa();
        expect(editores(c)).toHaveLength(4);
        expect(within(c).getByRole('textbox', { name: 'Convocante' })).toHaveValue('Sara Souza');
        expect(within(c).getByRole('textbox', { name: 'Na qualidade de' })).toHaveValue('');
        expect(within(c).getAllByText('Sugestão do app (ainda não gravada).')).toHaveLength(3);
        const emitir = within(c).getByRole('button', { name: 'Emitir edital' });
        expect(emitir).toBeDisabled();
        expect(emitir.className).toContain('bg-[#E1553C]');
        expect(emitir.className).not.toContain('bg-blue-600');
        expect(within(c).getByText('Emitir: Preencha os dados do edital: Na qualidade de.')).toBeInTheDocument();
        // O que é da administradora não aparece no portal.
        for (const nome of ['Enviar para aprovação', 'Excluir rascunho do edital', 'Retirar da aprovação', 'Abrir o modelo do edital']) {
            expect(screen.queryByRole('button', { name: nome })).not.toBeInTheDocument();
        }
    });

    it('Convocar desligado (coral) com o motivo à vista até o edital estar emitido e publicado', async () => {
        montar(opsDoSindico(assembleia(), edital()));
        // O motivo FINAL primeiro: enquanto o edital carrega, o botão já nasce desligado por
        // "Conferindo o edital…" — esperar só o `disabled` passava antes da hora (mesma falha do
        // assembleiaEditalTela no CI do main, run #5591, 29/11/2026).
        expect(await screen.findByText('Emita o edital antes de convocar (seção Edital e ata).')).toBeInTheDocument();
        const convocar = screen.getByRole('button', { name: 'Convocar' });
        expect(convocar).toBeDisabled();
        expect(convocar.className).toContain('bg-[#E1553C]');
    });

    it('antes da 1ª leitura do edital, Convocar já nasce desligado ("Conferindo o edital…")', async () => {
        const ops = opsDoSindico(assembleia(), EMITIDO, { edital: vi.fn(() => new Promise<EditalDaAssembleia>(() => {})) });
        montar(ops);
        const convocar = await screen.findByRole('button', { name: 'Convocar' });
        expect(convocar).toBeDisabled();
        expect(screen.getByText('Conferindo o edital…')).toBeInTheDocument();
    });

    it('emitido e publicado: Convocar ligado, a caixa some, sem "Cancelar edital" (é da administradora)', async () => {
        montar(opsDoSindico(assembleia({ editalDocumentoId: 'cd1' }), EMITIDO));
        await waitFor(() => expect(screen.getByRole('button', { name: 'Convocar' })).toBeEnabled());
        expect(screen.queryByRole('region', { name: 'Dados do edital' })).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Cancelar edital' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Baixar edital' })).toBeInTheDocument();
    });

    it('"Só o dela": edital da administradora emitido sem PDF — sem "Publicar o edital", o motivo à vista no card e no Convocar', async () => {
        const motivo = 'a administradora emitiu este edital e publica o PDF dele pelo app.';
        const ops = opsDoSindico(assembleia(), { ...EMITIDO, publicado: false, naoPublicaAqui: motivo });
        montar(ops);
        expect(await screen.findByText(`Publicar o edital: ${motivo}`)).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Publicar o edital' })).not.toBeInTheDocument();
        expect(screen.getByText(`O PDF do edital ED-001/2026 ainda não foi publicado: ${motivo}`)).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Convocar' })).toBeDisabled();
        expect(ops.emitirEdital).not.toHaveBeenCalled();
    });

    it('sem modelo: a frase manda pedir à administradora (sem atalho do modelo)', async () => {
        montar(opsDoSindico(assembleia(), edital({ estado: 'SEM_MODELO', modelo: null, campos: [] })));
        expect(await screen.findByText(/peça a ela que crie o modelo do edital/)).toBeInTheDocument();
    });
});

describe('campo da administração fora da gramática da porta', () => {
    it('aparece sem edição, com o texto e o motivo à vista; os outros seguem editáveis', async () => {
        const comLink: DocTipTap = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Administradora Exemplo', marks: [{ type: 'link' }] }] }] };
        const campos = [campo('convocante', 'Convocante', 'Administradora Exemplo', '', { doc: comLink, travado: MOTIVO_FORMATACAO_DA_ADMINISTRACAO }), ...CHEIOS.slice(1)];
        montar(opsDoSindico(assembleia(), { ...RASCUNHO, campos }));
        const c = await caixa();
        expect(editores(c)).toHaveLength(3);
        const travado = within(c).getByRole('textbox', { name: 'Convocante' });
        expect(travado).toHaveAttribute('aria-readonly', 'true');
        expect(travado).toHaveTextContent('Administradora Exemplo');
        expect(travado.className).toContain('text-gray-900');
        expect(within(c).getByText(MOTIVO_FORMATACAO_DA_ADMINISTRACAO)).toBeInTheDocument();
    });

    it('travado com sugestão do app: a sugestão nunca entra por cima (nada a gravar)', async () => {
        // Gravado fora da gramática e SEM texto (só um nó que o portal não grava): o caso em que a
        // sugestão poderia "parecer" o valor do campo.
        const comLink: DocTipTap = { type: 'doc', content: [{ type: 'paragraph', attrs: { indent: 2 } }] };
        const campos = [campo('convocante', 'Convocante', '', 'Sara Souza', { doc: comLink, travado: MOTIVO_FORMATACAO_DA_ADMINISTRACAO }), ...CHEIOS.slice(1)];
        const ops = opsDoSindico(assembleia(), { ...RASCUNHO, campos });
        montar(ops);
        const c = await caixa();
        expect(within(c).getByRole('button', { name: 'Dados do edital gravados' })).toBeDisabled();
        expect(within(c).queryByText('Sugestão do app (ainda não gravada).')).not.toBeInTheDocument();
        // Gravar outro campo manda o travado como está gravado (o serviço o deixa de fora), nunca a sugestão.
        fireEvent.change(within(c).getByRole('textbox', { name: 'Telefone e e-mail' }), { target: { value: '(35) 9 9999-0000' } });
        fireEvent.click(within(c).getByRole('button', { name: 'Gravar dados do edital' }));
        await waitFor(() => expect(ops.gravarDadosDoEdital).toHaveBeenCalledTimes(1));
        expect((ops.gravarDadosDoEdital as ReturnType<typeof vi.fn>).mock.calls[0][1].convocante).toEqual(comLink);
    });
});

describe('gravar e emitir pela porta do síndico', () => {
    it('gravar manda o documento do editor e a versão lida', async () => {
        const ops = opsDoSindico(assembleia(), RASCUNHO);
        montar(ops);
        const c = await caixa();
        fireEvent.change(within(c).getByRole('textbox', { name: 'Na qualidade de' }), { target: { value: 'síndica eleita' } });
        fireEvent.click(within(c).getByRole('button', { name: 'Gravar dados do edital' }));
        await waitFor(() => expect(ops.gravarDadosDoEdital).toHaveBeenCalledTimes(1));
        const [id, valores, versao] = (ops.gravarDadosDoEdital as ReturnType<typeof vi.fn>).mock.calls[0];
        expect(id).toBe('a1');
        expect(versao).toBe(3);
        expect(valores.qualificacao).toEqual(docDoTexto('síndica eleita'));
        // O que não mudou vai como o gravado (o serviço manda só o que difere).
        expect(valores.convocante).toEqual(docDoTexto('Sara Souza'));
    });

    it('edital APROVADO: aviso à vista; gravar pede confirmação de que volta a rascunho', async () => {
        const ops = opsDoSindico(assembleia(), { ...RASCUNHO, estado: 'APROVADO' });
        montar(ops);
        const c = await caixa();
        expect(within(c).getByText(/alterar os dados o devolve a rascunho, e ele precisa ser aprovado de novo/)).toBeInTheDocument();
        fireEvent.change(within(c).getByRole('textbox', { name: 'Telefone e e-mail' }), { target: { value: '(35) 9 9999-0000' } });
        fireEvent.click(within(c).getByRole('button', { name: 'Gravar dados do edital' }));
        const dialogo = await screen.findByRole('dialog');
        expect(within(dialogo).getByText('Alterar o edital aprovado?')).toBeInTheDocument();
        expect(ops.gravarDadosDoEdital).not.toHaveBeenCalled();
        fireEvent.click(within(dialogo).getByRole('button', { name: 'Gravar e voltar a rascunho' }));
        await waitFor(() => expect(ops.gravarDadosDoEdital).toHaveBeenCalledWith('a1', expect.anything(), 3));
    });

    it('formatação fora da gramática (link colado): Gravar e Emitir desligados, com o motivo à vista', async () => {
        const ops = opsDoSindico(assembleia(), RASCUNHO);
        montar(ops);
        const c = await caixa();
        fireEvent.change(within(c).getByRole('textbox', { name: 'Telefone e e-mail' }), { target: { value: 'LINK:site da administradora' } });
        expect(await within(c).findByText(/^Gravar: O campo "Telefone e e-mail" tem formatação que o portal não grava/)).toBeInTheDocument();
        expect(within(c).getByRole('button', { name: 'Gravar dados do edital' })).toBeDisabled();
        expect(within(c).getByRole('button', { name: 'Emitir edital' })).toBeDisabled();
        expect(within(c).getByText(/^Emitir: O campo "Telefone e e-mail" tem formatação/)).toBeInTheDocument();
    });

    it('emitir (nada mudou) passa a versão lida; não grava antes', async () => {
        const ops = opsDoSindico(assembleia(), RASCUNHO);
        montar(ops);
        const c = await caixa();
        const emitir = within(c).getByRole('button', { name: 'Emitir edital' });
        await waitFor(() => expect(emitir).toBeEnabled());
        fireEvent.click(emitir);
        fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Emitir edital' }));
        await waitFor(() => expect(ops.emitirEdital).toHaveBeenCalledWith('a1', 3));
        expect(ops.gravarDadosDoEdital).not.toHaveBeenCalled();
    });

    it('modelo que exige aprovação: Emitir desligado e o motivo manda pedir à administradora', async () => {
        montar(opsDoSindico(assembleia(), { ...RASCUNHO, exigeAprovacao: true }));
        const c = await caixa();
        expect(within(c).getByText('Emitir: O modelo exige a aprovação da administradora antes da emissão: peça a ela que aprove o edital.'))
            .toBeInTheDocument();
        expect(within(c).getByRole('button', { name: 'Emitir edital' })).toBeDisabled();
    });

    it('em aprovação: editores travados e a frase do portal (sem "Retirar da aprovação")', async () => {
        montar(opsDoSindico(assembleia(), { ...RASCUNHO, estado: 'EM_APROVACAO' }));
        const c = await caixa();
        expect(within(c).getByText('Em aprovação na administradora: os dados não mudam até a decisão.')).toBeInTheDocument();
        editores(c).forEach(ed => expect(ed).toBeDisabled());
        expect(within(c).queryByRole('button', { name: 'Retirar da aprovação' })).not.toBeInTheDocument();
    });

    it('erro ao emitir aparece no card (e o edital é relido)', async () => {
        const ops = opsDoSindico(assembleia(), RASCUNHO, {
            emitirEdital: vi.fn(async () => { throw new Error('Erro ao publicar o edital: tente "Publicar o edital" de novo.'); }),
        });
        montar(ops);
        const c = await caixa();
        const emitir = within(c).getByRole('button', { name: 'Emitir edital' });
        await waitFor(() => expect(emitir).toBeEnabled());
        fireEvent.click(emitir);
        fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Emitir edital' }));
        const alerta = await screen.findByRole('alert');
        expect(alerta).toHaveTextContent('Erro ao publicar o edital: tente "Publicar o edital" de novo.');
        await waitFor(() => expect(ops.edital).toHaveBeenCalledTimes(2));
    });
});
