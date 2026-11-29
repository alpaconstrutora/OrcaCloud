// @vitest-environment jsdom
/**
 * E4 — o edital numerado na tela da assembleia (components/condominio/AssembleiaDetalheView.tsx
 * + assembleia/EditalAtaSecao.tsx). Plano: docs/planos/2026-11-27-edital-assembleia-modelo.md.
 *
 * `ops` falso: a regra (número, trava, convocar exige edital publicado) é do banco e do serviço
 * (emissaoEdital.ts, com os próprios testes). Aqui se trava o que só a TELA decide:
 *   • "Convocar" desligado, com o motivo À VISTA, até o edital estar emitido e publicado;
 *   • a caixa "Dados do edital" abre com o gravado; vazio → a sugestão do app (marcada);
 *   • "Emitir edital" desligado com o motivo à vista enquanto algum campo está vazio;
 *   • emitir grava antes o que está na caixa (com a versão lida) e depois emite;
 *   • erro de emissão aparece no card e no aviso — nunca só no console;
 *   • emitido sem PDF publicado → "Publicar o edital"; sem modelo → atalho do modelo;
 *   • em aprovação a caixa trava e oferece "Retirar da aprovação"; o modelo que exige
 *     aprovação oferece "Enviar para aprovação"; gravar um aprovado pede confirmação;
 *   • `ops` sem edital (síndico, antes da E5): Convocar segue como antes (o banco decide).
 */
import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/supabase', () => ({ supabase: {} }));

import { ConfirmProvider } from '../components/ui/confirm';
import AssembleiaDetalheView from '../components/condominio/AssembleiaDetalheView';
import type {
    Assembleia, AssembleiaCarregada, ItemAssembleia, OperacoesAssembleia,
} from '../services/condominioAssembleiaService';
import type { EditalDaAssembleia } from '../services/docGen/editalDaAssembleia';
import type { Empreendimento } from '../types/empreendimento';

const E = {
    id: 'emp1', organization_id: 'org-construtora', condominio_org_id: 'org-condo', name: 'Bella Vista', code: 'BV',
    condominio_razao_social: 'Condomínio Residencial Bella Vista', condominio_cnpj: null,
} as unknown as Empreendimento;

const DIA = 24 * 3600_000;
const futuro = (ms: number) => new Date(Date.now() + ms).toISOString();

function assembleia(over: Partial<Assembleia> = {}): Assembleia {
    return {
        id: 'a1', organizationId: 'org-condo', empreendimentoId: 'emp1', tipo: 'AGE', titulo: 'Instalação',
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

const CAMPOS = [
    { nome: 'convocante', rotulo: 'Convocante (nome de quem convoca)', texto: '', sugestao: 'Alpa Construtora', formatado: false },
    { nome: 'qualificacao', rotulo: 'Na qualidade de', texto: '', sugestao: '', formatado: false },
    { nome: 'entrega', rotulo: 'Data e forma de entrega', texto: '', sugestao: '28/11/2026, pelo Portal do Cliente', formatado: false },
    { nome: 'contato', rotulo: 'Telefone e e-mail', texto: '', sugestao: '(11) 4000-0000 · adm@alpa.com', formatado: false },
];

function edital(over: Partial<EditalDaAssembleia> = {}): EditalDaAssembleia {
    return {
        estado: 'A_CRIAR', documentoId: null, numero: null, versao: null, emitidoEm: null, arquivadoNoGed: false,
        publicado: false, modelo: { id: 'm1', nome: 'Edital de assembleia' }, exigeAprovacao: false, exigeAssinatura: false,
        faltamAssinar: [], campos: CAMPOS, pendencias: [], ...over,
    };
}

const EMITIDO = edital({
    estado: 'EMITIDO', documentoId: 'd1', numero: 'ED-001/2026', versao: 2, emitidoEm: '2026-11-28T15:00:00Z',
    arquivadoNoGed: true, publicado: true,
    campos: CAMPOS.map(c => ({ ...c, texto: c.sugestao || 'Síndico(a)', sugestao: '' })),
});

function opsFalso(a: Assembleia, ed: EditalDaAssembleia | null, extra: Partial<OperacoesAssembleia> = {}) {
    const dados: AssembleiaCarregada = { assembleia: a, itens: ITENS, unidades: [], votos: [] };
    const base = {
        carregar: vi.fn(async () => dados),
        apuracao: vi.fn(), impedimentos: vi.fn(async () => []), convocar: vi.fn(), cancelar: vi.fn(),
        registrarPresenca: vi.fn(), instalar: vi.fn(), lancarVoto: vi.fn(), encerrar: vi.fn(), vincularAta: vi.fn(),
        marcarImpedida: vi.fn(), cotasConferidas: vi.fn(async () => true), unidadesFora: vi.fn(async () => [] as string[]),
        leiturasDoAviso: vi.fn(async () => 0), enviarDocumento: vi.fn(), abrirDocumento: vi.fn(async () => 'https://x'),
        listar: vi.fn(async () => []), salvarRascunho: vi.fn(), salvarItens: vi.fn(), excluirRascunho: vi.fn(),
    };
    const comEdital = ed ? {
        edital: vi.fn(async () => ed),
        gravarDadosDoEdital: vi.fn(async (_id: string, v: Record<string, string>) =>
            ({ ...ed, estado: 'RASCUNHO' as const, documentoId: 'd1', versao: (ed.versao ?? 0) + 1,
                campos: ed.campos.map(c => ({ ...c, texto: v[c.nome] ?? c.texto })) })),
        emitirEdital: vi.fn(async () => EMITIDO),
        enviarEditalParaAprovacao: vi.fn(async () => ({ ...ed, estado: 'EM_APROVACAO' as const })),
        retirarEditalDaAprovacao: vi.fn(async () => ({ ...ed, estado: 'RASCUNHO' as const })),
        cancelarEdital: vi.fn(async () => edital()),
        excluirRascunhoDoEdital: vi.fn(async () => edital()),
    } : {};
    return { ...base, ...comEdital, ...extra } as typeof base & typeof comEdital & OperacoesAssembleia;
}

function montar(ops: OperacoesAssembleia, extra: { onAbrirModeloDoEdital?: () => void } = {}) {
    return render(
        <ConfirmProvider>
            <AssembleiaDetalheView assembleiaId="a1" empreendimento={E} ops={ops} onVoltar={() => {}} {...extra} />
        </ConfirmProvider>,
    );
}

const caixa = () => screen.findByRole('region', { name: 'Dados do edital' });

beforeEach(() => { vi.clearAllMocks(); });

describe('Convocar exige o edital emitido e publicado (motivo à vista)', () => {
    it('sem edital emitido: Convocar desligado e o motivo escrito na tela', async () => {
        montar(opsFalso(assembleia(), edital()));
        const convocar = await screen.findByRole('button', { name: 'Convocar' });
        await waitFor(() => expect(convocar).toBeDisabled());
        // findByText, não getByText: o botão já nasce desligado enquanto "Conferindo o edital…", e o motivo só aparece
        // quando a conferência termina — na CI (lenta) o getByText chegava antes e o teste caía (29/11/2026, run 5591).
        expect(await screen.findByText('Emita o edital antes de convocar (seção Edital e ata).')).toBeInTheDocument();
    });

    it('emitido sem PDF publicado: motivo diz publicar; "Publicar o edital" refaz a publicação', async () => {
        const ops = opsFalso(assembleia(), { ...EMITIDO, publicado: false });
        montar(ops);
        expect(await screen.findByText('Publique o PDF do edital ED-001/2026 antes de convocar (seção Edital e ata).')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Convocar' })).toBeDisabled();
        fireEvent.click(screen.getByRole('button', { name: 'Publicar o edital' }));
        await waitFor(() => expect(ops.emitirEdital).toHaveBeenCalledWith('a1', 2));
        await waitFor(() => expect(screen.getByRole('button', { name: 'Convocar' })).toBeEnabled());
    });

    it('emitido e publicado: Convocar ligado; a caixa some; Cancelar edital aparece', async () => {
        montar(opsFalso(assembleia({ editalDocumentoId: 'doc-ed' }), EMITIDO));
        await waitFor(() => expect(screen.getByRole('button', { name: 'Convocar' })).toBeEnabled());
        expect(screen.getByText(/Emitido ED-001\/2026 em 28\/11\/2026 às 12:00\. PDF publicado/)).toBeInTheDocument();
        expect(screen.queryByRole('region', { name: 'Dados do edital' })).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Cancelar edital' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Baixar edital' })).toBeInTheDocument();
    });

    it('ops sem edital (portal do síndico antes da E5): Convocar segue como antes e a seção diz quem emite', async () => {
        montar(opsFalso(assembleia(), null));
        expect(await screen.findByRole('button', { name: 'Convocar' })).toBeEnabled();
        expect(screen.getByText(/emitido pela administradora, no app/)).toBeInTheDocument();
    });

    it('falha ao ler o edital: a seção diz o erro e "Tentar de novo" relê', async () => {
        const ops = opsFalso(assembleia(), edital());
        (ops.edital as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('rede caiu'));
        montar(ops);
        // Na seção e no motivo do Convocar (desligado: sem conferir o edital, não se afirma nada).
        expect(await screen.findAllByText(/Não foi possível conferir o edital \(rede caiu\)/)).toHaveLength(2);
        expect(screen.getByRole('button', { name: 'Convocar' })).toBeDisabled();
        fireEvent.click(screen.getByRole('button', { name: 'Tentar de novo' }));
        await waitFor(() => expect(ops.edital).toHaveBeenCalledTimes(2));
    });
});

describe('caixa "Dados do edital"', () => {
    it('abre com as sugestões do app, marca o que é sugestão e desliga Emitir com o motivo à vista', async () => {
        montar(opsFalso(assembleia(), edital()));
        const c = await caixa();
        expect(within(c).getByLabelText('Convocante (nome de quem convoca)')).toHaveValue('Alpa Construtora');
        expect(within(c).getByLabelText('Telefone e e-mail')).toHaveValue('(11) 4000-0000 · adm@alpa.com');
        expect(within(c).getByLabelText('Na qualidade de')).toHaveValue('');
        expect(within(c).getAllByText('Sugestão do app (ainda não gravada).')).toHaveLength(3);
        expect(within(c).getByRole('button', { name: 'Emitir edital' })).toBeDisabled();
        expect(within(c).getByText('Emitir: Preencha os dados do edital: Na qualidade de.')).toBeInTheDocument();
    });

    it('emitir grava antes o que está na caixa (versão lida) e depois emite', async () => {
        const ed = edital({ estado: 'RASCUNHO', documentoId: 'd1', versao: 3 });
        const ops = opsFalso(assembleia(), ed);
        montar(ops);
        const c = await caixa();
        fireEvent.change(within(c).getByLabelText('Na qualidade de'), { target: { value: 'síndico(a) do condomínio' } });
        const emitir = within(c).getByRole('button', { name: 'Emitir edital' });
        await waitFor(() => expect(emitir).toBeEnabled());
        fireEvent.click(emitir);
        fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Emitir edital' }));
        // Emite a versão que a gravação devolveu (3 → 4), não a de antes.
        await waitFor(() => expect(ops.emitirEdital).toHaveBeenCalledWith('a1', 4));
        expect(ops.gravarDadosDoEdital).toHaveBeenCalledWith('a1', {
            convocante: 'Alpa Construtora', qualificacao: 'síndico(a) do condomínio',
            entrega: '28/11/2026, pelo Portal do Cliente', contato: '(11) 4000-0000 · adm@alpa.com',
        }, 3);
        const ordemGravar = (ops.gravarDadosDoEdital as ReturnType<typeof vi.fn>).mock.invocationCallOrder[0];
        const ordemEmitir = (ops.emitirEdital as ReturnType<typeof vi.fn>).mock.invocationCallOrder[0];
        expect(ordemGravar).toBeLessThan(ordemEmitir);
        await waitFor(() => expect(screen.getByRole('button', { name: 'Convocar' })).toBeEnabled());
    });

    it('erro ao emitir aparece no card (e não só no console)', async () => {
        const ed = edital({ estado: 'RASCUNHO', documentoId: 'd1', versao: 1,
            campos: CAMPOS.map(c => ({ ...c, texto: c.sugestao || 'síndico(a)', sugestao: '' })) });
        const ops = opsFalso(assembleia(), ed, {
            emitirEdital: vi.fn(async () => { throw new Error('Este modelo exige aprovação antes da emissão.'); }),
        });
        const erroNoConsole = vi.spyOn(console, 'error').mockImplementation(() => {});
        montar(ops);
        const c = await caixa();
        fireEvent.click(within(c).getByRole('button', { name: 'Emitir edital' }));
        fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Emitir edital' }));
        const alerta = await screen.findByRole('alert');
        expect(alerta).toHaveTextContent('Este modelo exige aprovação antes da emissão.');
        // E o aviso da tela (toast) com a mesma frase.
        expect(screen.getAllByText('Este modelo exige aprovação antes da emissão.').length).toBeGreaterThanOrEqual(2);
        // Relê o edital (o número pode ter saído antes da falha).
        await waitFor(() => expect(ops.edital).toHaveBeenCalledTimes(2));
        erroNoConsole.mockRestore();
    });

    it('gravar sem mudança fica desligado e diz que está gravado; com mudança grava com a versão lida', async () => {
        const ed = edital({ estado: 'RASCUNHO', documentoId: 'd1', versao: 5,
            campos: CAMPOS.map(c => ({ ...c, texto: c.sugestao || 'síndico(a)', sugestao: '' })) });
        const ops = opsFalso(assembleia(), ed);
        montar(ops);
        const c = await caixa();
        expect(within(c).getByRole('button', { name: 'Dados do edital gravados' })).toBeDisabled();
        fireEvent.change(within(c).getByLabelText('Telefone e e-mail'), { target: { value: 'adm@alpa.com' } });
        fireEvent.click(within(c).getByRole('button', { name: 'Gravar dados do edital' }));
        await waitFor(() => expect(ops.gravarDadosDoEdital).toHaveBeenCalledWith('a1', expect.objectContaining({ contato: 'adm@alpa.com' }), 5));
    });

    it('edital APROVADO: gravar avisa que volta a rascunho antes de gravar', async () => {
        const ed = edital({ estado: 'APROVADO', documentoId: 'd1', versao: 2, exigeAprovacao: true,
            campos: CAMPOS.map(c => ({ ...c, texto: c.sugestao || 'síndico(a)', sugestao: '' })) });
        const ops = opsFalso(assembleia(), ed);
        montar(ops);
        const c = await caixa();
        fireEvent.change(within(c).getByLabelText('Convocante (nome de quem convoca)'), { target: { value: 'Maria' } });
        fireEvent.click(within(c).getByRole('button', { name: 'Gravar dados do edital' }));
        expect(await screen.findByText(/devolve o edital a rascunho/)).toBeInTheDocument();
        expect(ops.gravarDadosDoEdital).not.toHaveBeenCalled();
        fireEvent.click(screen.getByRole('button', { name: 'Gravar e voltar a rascunho' }));
        await waitFor(() => expect(ops.gravarDadosDoEdital).toHaveBeenCalled());
    });

    it('modelo que exige aprovação: "Enviar para aprovação" e Emitir desligado com o motivo', async () => {
        const ed = edital({ estado: 'RASCUNHO', documentoId: 'd1', versao: 1, exigeAprovacao: true,
            campos: CAMPOS.map(c => ({ ...c, texto: c.sugestao || 'síndico(a)', sugestao: '' })) });
        const ops = opsFalso(assembleia(), ed);
        montar(ops);
        const c = await caixa();
        expect(within(c).getByRole('button', { name: 'Emitir edital' })).toBeDisabled();
        expect(within(c).getByText('Emitir: O modelo exige aprovação antes da emissão: envie o edital para aprovação.')).toBeInTheDocument();
        fireEvent.click(within(c).getByRole('button', { name: 'Enviar para aprovação' }));
        await waitFor(() => expect(ops.enviarEditalParaAprovacao).toHaveBeenCalledWith('a1'));
    });

    it('em aprovação: campos travados, motivo à vista e "Retirar da aprovação"', async () => {
        const ed = edital({ estado: 'EM_APROVACAO', documentoId: 'd1', versao: 1, exigeAprovacao: true,
            campos: CAMPOS.map(c => ({ ...c, texto: c.sugestao || 'síndico(a)', sugestao: '' })) });
        const ops = opsFalso(assembleia(), ed);
        montar(ops);
        const c = await caixa();
        expect(within(c).getByLabelText('Convocante (nome de quem convoca)')).toBeDisabled();
        expect(within(c).getByText(/Em aprovação: os dados não mudam até a decisão/)).toBeInTheDocument();
        expect(within(c).queryByRole('button', { name: 'Emitir edital' })).not.toBeInTheDocument();
        fireEvent.click(within(c).getByRole('button', { name: 'Retirar da aprovação' }));
        await waitFor(() => expect(ops.retirarEditalDaAprovacao).toHaveBeenCalledWith('a1'));
    });

    it('pendência do texto (obrigatória do modelo) aparece e desliga Emitir', async () => {
        const ed = edital({ estado: 'RASCUNHO', documentoId: 'd1', versao: 1,
            campos: CAMPOS.map(c => ({ ...c, texto: c.sugestao || 'síndico(a)', sugestao: '' })),
            pendencias: [{ chave: 'assembleia.primeira_convocacao', rotulo: '1ª convocação', severidade: 'bloqueante',
                mensagem: '1ª convocação não está preenchido — campo obrigatório do modelo.', variavel: true }] });
        montar(opsFalso(assembleia({ primeiraConvocacaoEm: null }), ed));
        const c = await caixa();
        expect(within(c).getByText('Emitir: 1ª convocação não está preenchido — campo obrigatório do modelo.')).toBeInTheDocument();
        expect(within(c).getByRole('button', { name: 'Emitir edital' })).toBeDisabled();
    });
});

describe('sem modelo de edital', () => {
    it('diz o que falta e o atalho abre o modelo do edital', async () => {
        const abrir = vi.fn();
        montar(opsFalso(assembleia(), edital({ estado: 'SEM_MODELO', modelo: null, campos: [] })), { onAbrirModeloDoEdital: abrir });
        expect(await screen.findByText(/Sem modelo de edital ativo na organização que opera o condomínio/)).toBeInTheDocument();
        expect(screen.queryByRole('region', { name: 'Dados do edital' })).not.toBeInTheDocument();
        fireEvent.click(screen.getByRole('button', { name: 'Abrir o modelo do edital' }));
        expect(abrir).toHaveBeenCalled();
    });
});

describe('cancelar o edital emitido (para mudar a assembleia)', () => {
    it('pede confirmação e chama ops.cancelarEdital', async () => {
        const ops = opsFalso(assembleia({ editalDocumentoId: 'doc-ed' }), EMITIDO);
        montar(ops);
        fireEvent.click(await screen.findByRole('button', { name: 'Cancelar edital' }));
        expect(await screen.findByText(/O número continua usado/)).toBeInTheDocument();
        const dialogo = screen.getByRole('dialog');
        fireEvent.click(within(dialogo).getByRole('button', { name: 'Cancelar edital' }));
        await waitFor(() => expect(ops.cancelarEdital).toHaveBeenCalledWith('a1', expect.any(String)));
    });
});

describe('revisão E4 r1', () => {
    const preenchido = (over: Partial<EditalDaAssembleia> = {}) => edital({ estado: 'RASCUNHO', documentoId: 'd1', versao: 6,
        campos: CAMPOS.map(c => ({ ...c, texto: c.sugestao || 'síndico(a)', sugestao: '' })), ...over });

    it('emitir sem mudar a caixa manda a versão que a tela mostrou', async () => {
        const ops = opsFalso(assembleia(), preenchido());
        montar(ops);
        const c = await caixa();
        fireEvent.click(within(c).getByRole('button', { name: 'Emitir edital' }));
        fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Emitir edital' }));
        await waitFor(() => expect(ops.emitirEdital).toHaveBeenCalledWith('a1', 6));
        expect(ops.gravarDadosDoEdital).not.toHaveBeenCalled();
    });

    it('erro do PostgREST (objeto simples, não Error) mostra a frase do banco, não o texto padrão', async () => {
        const ops = opsFalso(assembleia(), preenchido(), {
            emitirEdital: vi.fn(async () => { throw { code: '42501', message: 'new row violates row-level security policy' }; }),
        });
        montar(ops);
        const c = await caixa();
        fireEvent.click(within(c).getByRole('button', { name: 'Emitir edital' }));
        fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Emitir edital' }));
        expect(await screen.findByRole('alert')).toHaveTextContent('new row violates row-level security policy');
    });

    it('"Excluir rascunho do edital" pede confirmação (sem window.confirm) e chama ops', async () => {
        const nativo = vi.spyOn(window, 'confirm');
        const ops = opsFalso(assembleia(), preenchido());
        montar(ops);
        const c = await caixa();
        fireEvent.click(within(c).getByRole('button', { name: 'Excluir rascunho do edital' }));
        const dialogo = await screen.findByRole('dialog');
        expect(within(dialogo).getByText(/O rascunho \(sem número\)/)).toBeInTheDocument();
        fireEvent.click(within(dialogo).getByRole('button', { name: 'Excluir rascunho' }));
        await waitFor(() => expect(ops.excluirRascunhoDoEdital).toHaveBeenCalledWith('a1'));
        expect(nativo).not.toHaveBeenCalled();
        nativo.mockRestore();
    });

    it('excluir que falha mostra o erro no card', async () => {
        const ops = opsFalso(assembleia(), preenchido(), {
            excluirRascunhoDoEdital: vi.fn(async () => { throw new Error('Só rascunho pode ser excluído.'); }),
        });
        montar(ops);
        const c = await caixa();
        fireEvent.click(within(c).getByRole('button', { name: 'Excluir rascunho do edital' }));
        fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Excluir rascunho' }));
        expect(await screen.findByRole('alert')).toHaveTextContent('Só rascunho pode ser excluído.');
    });

    it('sem rascunho gravado (A_CRIAR) não oferece excluir', async () => {
        montar(opsFalso(assembleia(), edital()));
        const c = await caixa();
        expect(within(c).queryByRole('button', { name: 'Excluir rascunho do edital' })).not.toBeInTheDocument();
    });
});
