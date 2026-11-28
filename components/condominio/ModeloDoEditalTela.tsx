// components/condominio/ModeloDoEditalTela.tsx
// "Modelo do edital" (E3 de docs/planos/2026-11-27-edital-assembleia-modelo.md): o ÚNICO
// lugar onde se cria, edita, ativa e exclui o modelo do edital de convocação da
// assembleia (guia §18.1 — Ofícios › Modelos não lista editais). Abre do botão
// "Modelo do edital" da aba Assembleias; é TELA (o CondominioDetail faz o early
// return), como a assembleia e o rateio.
//
// O editor é o MESMO dos ofícios (`ModeloEditorTela`), com `tipo='EDITAL_ASSEMBLEIA'`.
//
// REGRA #5: a organização NÃO é a do topo — é a da operação do condomínio
// (`orgDoCondominio`, espelho de `fn_org_do_condominio`), a mesma em que o banco cria
// o edital (E1). O modelo nasce nela sem perguntar e sem replicar (`orgFixa`).

import React from 'react';
import { AlertCircle, CheckCircle2, LayoutTemplate } from 'lucide-react';
import Breadcrumb from '../ui/Breadcrumb';
import ModelosList from '../oficios/ModelosList';
import ModeloEditorTela from '../oficios/ModeloEditorTela';
import { docGenModeloService } from '../../services/docGenModeloService';
import { NOME_OUTRO_MODELO_PADRAO_EDITAL, modeloAtivoDoEdital, modeloPadraoDoEdital } from '../../services/docGen/modeloPadraoEdital';
import { dataHoraBrasilia } from '../../utils/assembleiaTextos';
import { useDepartamentosDaOrg } from '../../hooks/useDepartamentosDaOrg';
import { useToast } from '../../hooks/useToast';
import { useStore } from '../../store/useStore';
import { identidadeDoCondominio } from '../../utils/condominioIdentidade';
import { orgDoCondominio } from '../../utils/orgDoCondominio';
import type { DocGenModelo } from '../../types/docGen';
import type { Empreendimento } from '../../types/empreendimento';
import { BOTAO_PRIMARIO, BOTAO_SECUNDARIO } from './assembleia/comum';

interface Props {
    empreendimento: Empreendimento;
    /** Volta para a aba Assembleias do condomínio. */
    onVoltar: () => void;
    /** Volta para a lista de condomínios — o primeiro salto da migalha. */
    onVoltarParaLista?: () => void;
}

const porNome = (a: DocGenModelo, b: DocGenModelo) => a.nome.localeCompare(b.nome);

/** Erro do Supabase não é `Error` (é `{ code, message }`): lê o código dos dois jeitos. */
const codigoDoErro = (err: unknown): string | undefined => (err as { code?: string } | null)?.code;
const mensagemDoErro = (err: unknown, padrao: string): string => {
    if (err instanceof Error) return err.message;
    const m = (err as { message?: unknown } | null)?.message;
    return typeof m === 'string' && m ? m : padrao;
};

const ModeloDoEditalTela: React.FC<Props> = ({ empreendimento: e, onVoltar, onVoltarParaLista }) => {
    const org = orgDoCondominio(e);
    const { showToast } = useToast();
    const identidade = React.useMemo(() => identidadeDoCondominio(e.name, e.code), [e.name, e.code]);
    const nomeDaOrg = useStore(s => s.organizations.find(o => o.id === org)?.name ?? null);
    const { nomePorId } = useDepartamentosDaOrg(org);

    const [modelos, setModelos] = React.useState<DocGenModelo[]>([]);
    const [loading, setLoading] = React.useState(true);
    const [erro, setErro] = React.useState<string | null>(null);
    const [criando, setCriando] = React.useState(false);
    const [editor, setEditor] = React.useState<{ aberto: boolean; modelo: DocGenModelo | null }>({ aberto: false, modelo: null });

    const carregar = React.useCallback(async () => {
        setLoading(true);
        setErro(null);
        try {
            setModelos(await docGenModeloService.list(org, { tipo: 'EDITAL_ASSEMBLEIA' }));
        } catch (err: unknown) {
            setErro(mensagemDoErro(err, 'Não foi possível carregar os modelos do edital.'));
        } finally {
            setLoading(false);
        }
    }, [org]);

    React.useEffect(() => { void carregar(); }, [carregar]);

    const ativo = React.useMemo(() => modeloAtivoDoEdital(modelos), [modelos]);
    const quantosAtivos = modelos.filter(m => m.status === 'ativo').length;

    // §22 — costura local.
    const costurar = (m: DocGenModelo) =>
        setModelos(prev => (prev.some(x => x.id === m.id) ? prev.map(x => (x.id === m.id ? m : x)) : [...prev, m].sort(porNome)));

    /**
     * Grava o texto aprovado do edital como modelo da org do condomínio e abre o editor nele.
     * Sem modelo ativo, nasce ATIVO (o edital já pode ser emitido); com um ativo, nasce em
     * rascunho, chamado "Edital de assembleia (padrão)" — senão tomaria o lugar do que está
     * em uso (vale o ativo alterado por último). O "há ativo?" é RELIDO do banco aqui: a lista
     * na tela pode estar velha (outra aba ou outra pessoa ativou um modelo).
     */
    const criarDoPadrao = async () => {
        setCriando(true);
        try {
            const ativosAgora = await docGenModeloService.list(org, { tipo: 'EDITAL_ASSEMBLEIA', status: 'ativo' });
            const jaTemAtivo = !!modeloAtivoDoEdital(ativosAgora);
            const criado = await docGenModeloService.create({
                organization_id: org,
                ...(jaTemAtivo ? modeloPadraoDoEdital('rascunho', NOME_OUTRO_MODELO_PADRAO_EDITAL) : modeloPadraoDoEdital('ativo')),
            });
            setModelos(prev => {
                const semVelhos = prev.filter(x => x.id !== criado.id && !ativosAgora.some(a => a.id === x.id));
                return [...semVelhos, ...ativosAgora, criado].sort(porNome);
            });
            showToast(jaTemAtivo
                ? 'Modelo criado em rascunho a partir do padrão. Ative-o para usá-lo no lugar do atual.'
                : 'Modelo do edital criado a partir do padrão e ativo.', 'success');
            setEditor({ aberto: true, modelo: criado });
        } catch (err: unknown) {
            // 42501 = a policy de doc_gen_modelos recusou: quem cria não é membro da org do condomínio.
            showToast(codigoDoErro(err) === '42501'
                ? `Você não é membro da organização do condomínio${nomeDaOrg ? ` (${nomeDaOrg})` : ''}: só quem é membro dela pode criar o modelo do edital. Peça para ser incluído em Minha Organização › Usuários.`
                : mensagemDoErro(err, 'Falha ao criar o modelo do edital.'), 'error');
        } finally {
            setCriando(false);
        }
    };

    const duplicar = async (m: DocGenModelo) => {
        try {
            costurar(await docGenModeloService.duplicate(m));
            showToast('Modelo duplicado.', 'success');
        } catch (err: unknown) {
            showToast(mensagemDoErro(err, 'Falha ao duplicar.'), 'error');
        }
    };

    const alternarStatus = async (m: DocGenModelo) => {
        try {
            costurar(await docGenModeloService.setStatus(m.id, m.status === 'ativo' ? 'inativo' : 'ativo'));
        } catch (err: unknown) {
            showToast(mensagemDoErro(err, 'Falha ao alterar o status.'), 'error');
        }
    };

    // A confirmação é a do próprio menu da linha (InlineDisclosureMenu: "Excluir" → "Confirmar").
    const excluir = async (m: DocGenModelo) => {
        try {
            await docGenModeloService.remove(m.id);
            setModelos(prev => prev.filter(x => x.id !== m.id));
            showToast('Modelo excluído.', 'success');
        } catch (err: unknown) {
            // O banco recusa (FK RESTRICT) apagar modelo com edital: explica em vez do erro cru.
            showToast(codigoDoErro(err) === '23503'
                ? `"${m.nome}" já foi usado por um edital e não pode ser excluído. Inative o modelo para tirá-lo de uso.`
                : mensagemDoErro(err, 'Falha ao excluir.'), 'error');
        }
    };

    if (editor.aberto) {
        return (
            <ModeloEditorTela
                key={editor.modelo?.id ?? 'novo'}
                modelo={editor.modelo}
                organizationId={org}
                orgFixa={org}
                tipo="EDITAL_ASSEMBLEIA"
                onClose={() => setEditor({ aberto: false, modelo: null })}
                onSaved={salvo => { if (salvo) costurar(salvo); else void carregar(); }}
            />
        );
    }

    return (
        <div className="space-y-6">
            <div>
                <Breadcrumb
                    className="mb-1.5"
                    items={[
                        { label: 'Condomínios', onClick: onVoltarParaLista ?? onVoltar },
                        { label: identidade, onClick: onVoltar },
                        { label: 'Modelo do edital' },
                    ]}
                />
                <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                        <h1 className="text-3xl font-black text-gray-900 tracking-tight">Modelo do edital</h1>
                        <p className="text-gray-500 text-sm mt-1.5 font-medium">
                            {identidade}
                            {' · '}o texto do edital de convocação das assembleias
                            {nomeDaOrg ? `, da organização ${nomeDaOrg}` : ''}
                        </p>
                    </div>
                    {/* §17 — sem modelo ativo, é a ação da tela (o único azul sólido); com um em uso,
                        criar outro é raro e vira secundário. */}
                    <button type="button" onClick={() => void criarDoPadrao()} disabled={criando || loading}
                        className={ativo ? BOTAO_SECUNDARIO : BOTAO_PRIMARIO}
                        title="Grava o texto aprovado do edital, com as variáveis da assembleia e do condomínio, como um modelo novo">
                        <LayoutTemplate className="w-[15px] h-[15px]" />
                        {criando ? 'Criando…' : loading ? 'Carregando…' : ativo ? 'Criar outro a partir do padrão' : 'Criar a partir do padrão'}
                    </button>
                </div>
            </div>

            {erro && (
                <div className="bg-red-50 border border-red-200 text-red-700 rounded-[10px] px-4 py-3 text-sm">{erro}</div>
            )}

            {/* Situação ACIMA da tabela (§6.14): qual modelo o edital usa. */}
            {!loading && !erro && (
                ativo ? (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[10px] border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
                        <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                        <span>
                            Em uso no edital: <strong className="font-semibold">{ativo.nome}</strong>
                            {` · versão ${ativo.versao} · alterado em ${dataHoraBrasilia(ativo.updated_at)}`}
                        </span>
                        <button type="button" onClick={() => setEditor({ aberto: true, modelo: ativo })}
                            className="text-blue-600 hover:text-blue-800 font-medium">
                            Abrir o modelo em uso
                        </button>
                        {quantosAtivos > 1 && (
                            <span className="w-full text-xs text-emerald-800">
                                Há {quantosAtivos} modelos ativos: o edital usa o alterado por último. Inative os outros para não haver dúvida.
                            </span>
                        )}
                    </div>
                ) : (
                    <div className="flex items-start gap-3 rounded-[10px] border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                        <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-amber-600" />
                        <span>
                            Nenhum modelo de edital ativo: o edital das assembleias não pode ser emitido.
                            {' '}Use "Criar a partir do padrão" (o texto aprovado do edital) ou ative um modelo da lista.
                        </span>
                    </div>
                )
            )}

            <ModelosList
                tipo="EDITAL_ASSEMBLEIA"
                modelos={modelos}
                loading={loading}
                nomeDepartamento={id => (id ? nomePorId[id] ?? '' : '')}
                onAbrir={m => setEditor({ aberto: true, modelo: m })}
                onDuplicar={m => void duplicar(m)}
                onAlternarStatus={m => void alternarStatus(m)}
                onExcluir={m => void excluir(m)}
            />
        </div>
    );
};

export default ModeloDoEditalTela;
