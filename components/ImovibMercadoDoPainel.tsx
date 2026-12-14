import React from 'react';
import { LineChart, Loader2, Ruler, MapPin, Users, Clock } from 'lucide-react';
import type { ImovibStudy, ImovibLeituraDoMercado, OpuraMarketCity } from '../types';
import { opuraMarketService } from '../services/opuraMarketService';
import { empreendimentoService } from '../services/empreendimentoService';
import { imovibService } from '../services/imovibService';
import { useImovibEdicao } from '../hooks/useImovibEdicao';
import { useImovibMath } from '../hooks/useImovibMath';
import { useToast } from '../hooks/useToast';
import { useStore } from '../store/useStore';
import { useDadosDoMercado } from '../hooks/useDadosDoMercado';
import { usePersistedState } from './ui/TableUtils';
import { KpiCard } from './ui/KpiCard';
import { InlineDisclosureMenu } from './ui/inline-disclosure-menu';
import { SecaoRecolhivel } from './reconciliation/SecaoRecolhivel';
import TabelaDaLeitura from './market/TabelaDaLeitura';
import ImovibImportarDoPainelSheet from './ImovibImportarDoPainelSheet';
import { lugarDoMercado, type EnderecoDoEmpreendimento } from '../utils/imovibLugarDoMercado';
import { tipoDoPainel, TODOS, LIMIAR_DIAS_NO_AR, AMOSTRA_MINIMA } from '../utils/opuraMarketPainel';
import { posicaoDoEstudo, leituraDaPosicao, descreverRecorte, type LeituraMontada, type RecorteDaLeitura } from '../utils/opuraMarketLeituras';

/**
 * Premissas › Mercado: a conexão com o Painel do mercado do Ópura Market (plano
 * docs/planos/2026-12-14-imovib-mercado-do-painel.md, F1).
 * - "Leitura do bairro": ao vivo, onde o preço/m² do estudo fica no mercado do
 *   bairro e da cidade, e a concorrência na mesma faixa da régua da praça.
 * - "Leituras do Painel do mercado": tabelas congeladas com data, que vão ao relatório.
 *
 * Praça e bairro: do endereço do Empreendimento vinculado (editado lá); sem
 * vínculo ou sem casar com o Market, escolhidos aqui e gravados com "Salvar Premissas".
 */
interface Props {
    study: ImovibStudy;
    /** Escolha do estudo no formulário de Premissas (vale sem Empreendimento, ou quando o nome não casa). */
    marketCityId: string | null;
    marketNeighborhoodId: string | null;
    onEscolherLugar: (cityId: string | null, neighborhoodId: string | null) => void;
}

const CAMPO = 'h-9 px-3 bg-white border border-gray-300 enabled:hover:border-gray-400 rounded-[6px] text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500';
const BOTAO = 'h-9 px-3.5 bg-white border border-gray-200 text-gray-700 rounded-[6px] enabled:hover:bg-gray-50 font-medium text-[13px] disabled:opacity-50 disabled:cursor-not-allowed inline-flex items-center gap-1.5';
const brl = (v: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(v);
const pct = (f: number) => `${(f * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
const dataBR = (iso: string) => new Date(iso).toLocaleDateString('pt-BR');

const ImovibMercadoDoPainel: React.FC<Props> = ({ study, marketCityId, marketNeighborhoodId, onEscolherLugar }) => {
    const { pode, motivo } = useImovibEdicao();
    const { showToast } = useToast();
    const email = useStore(s => s.session?.user?.email ?? null);
    const precoDoEstudo = useImovibMath(study).produto.vgvPorM2Privativo;

    // ── Praça e bairro ──
    const [cidades, setCidades] = React.useState<OpuraMarketCity[] | null>(null);
    const empreendimentoId = study.estrutura?.origem === 'empreendimento' ? study.estrutura.empreendimento_id ?? null : null;
    const [empreendimento, setEmpreendimento] = React.useState<EnderecoDoEmpreendimento | null | undefined>(empreendimentoId ? undefined : null);
    const [erroDoLugar, setErroDoLugar] = React.useState<string | null>(null);
    React.useEffect(() => {
        let vivo = true;
        opuraMarketService.listCities()
            .then(cs => { if (vivo) setCidades(cs); })
            .catch(e => { if (vivo) { setCidades([]); setErroDoLugar((e as Error).message); } });
        return () => { vivo = false; };
    }, []);
    React.useEffect(() => {
        if (!empreendimentoId) { setEmpreendimento(null); return; }
        let vivo = true;
        setEmpreendimento(undefined);
        empreendimentoService.getById(empreendimentoId)
            .then(e => { if (vivo) setEmpreendimento(e ? { nome: e.name, ...e } : null); })
            .catch(e => { if (vivo) { setEmpreendimento(null); setErroDoLugar((e as Error).message); } });
        return () => { vivo = false; };
    }, [empreendimentoId]);

    const escolha = { market_city_id: marketCityId, market_neighborhood_id: marketNeighborhoodId };
    const lendoLugar = cidades == null || empreendimento === undefined;
    const lugarDaCidade = lendoLugar ? null : lugarDoMercado(empreendimento ?? null, escolha, cidades!, null);
    const cidade = cidades?.find(c => c.id === lugarDaCidade?.cidadeId) ?? null;
    const { estado, erro, dados, bairros, tentarDeNovo } = useDadosDoMercado(cidade?.id ?? null, cidade?.state ?? null, study.organization_id ?? null);
    const lugar = lendoLugar ? null : lugarDoMercado(empreendimento ?? null, escolha, cidades!, estado === 'pronto' ? bairros : null);
    const bairro = lugar?.bairroId ? bairros.find(b => b.id === lugar.bairroId) ?? null : null;

    // ── Tipo comparado (escolha de visão, por estudo) ──
    const [tipo, setTipo] = usePersistedState<string>(`imovib:mercado:tipo:${study.id}`, 'Apartamento');
    const tipos = React.useMemo(
        () => [...new Set([...(dados?.listings ?? []).map(tipoDoPainel), tipo])].filter(t => t !== TODOS && t !== 'Sem tipo').sort((a, b) => a.localeCompare(b, 'pt-BR')),
        [dados, tipo],
    );

    const posicao = React.useMemo(
        () => (dados && precoDoEstudo ? posicaoDoEstudo(dados, tipo, bairro?.id ?? null, precoDoEstudo) : null),
        [dados, tipo, bairro?.id, precoDoEstudo],
    );
    const recorteBase: RecorteDaLeitura | null = cidade
        ? { praca: { id: cidade.id, nome: cidade.name }, bairro: bairro ? { id: bairro.id, nome: bairro.name } : null, tipo, padrao: TODOS }
        : null;

    // ── Leituras gravadas ──
    const [leituras, setLeituras] = React.useState<ImovibLeituraDoMercado[]>([]);
    const [erroDasLeituras, setErroDasLeituras] = React.useState<string | null>(null);
    React.useEffect(() => {
        let vivo = true;
        imovibService.listarLeituras(study.id)
            .then(l => { if (vivo) { setLeituras(l); setErroDasLeituras(null); } })
            .catch(e => { if (vivo) setErroDasLeituras((e as Error).message); });
        return () => { vivo = false; };
    }, [study.id]);

    const [gravando, setGravando] = React.useState(false);
    const [importando, setImportando] = React.useState(false);
    const gravar = async (novas: LeituraMontada[]) => {
        setGravando(true);
        try {
            const salvas = await imovibService.salvarLeituras(study.id, novas.map(l => ({
                leitura: l.leitura, titulo: l.titulo, recorte: l.recorte as unknown as Record<string, unknown>, tabela: l.tabela, nota: l.nota, n_anuncios: l.nAnuncios,
            })), email);
            setLeituras(prev => [...prev, ...salvas]);
            showToast(salvas.length === 1 ? 'Leitura gravada no estudo.' : `${salvas.length} leituras gravadas no estudo.`, 'success');
            return true;
        } catch (e) {
            showToast((e as Error).message, 'error');
            return false;
        } finally {
            setGravando(false);
        }
    };
    const remover = async (l: ImovibLeituraDoMercado) => {
        try {
            await imovibService.removerLeitura(l.id);
            setLeituras(prev => prev.filter(x => x.id !== l.id));
        } catch (e) {
            showToast((e as Error).message, 'error');
        }
    };

    const semDados = estado === 'carregando' ? 'Lendo o Market…' : estado !== 'pronto' ? 'Escolha a praça do estudo.' : undefined;
    const motivoRegistrar = !pode ? motivo : gravando ? 'Gravando…' : semDados ?? (!precoDoEstudo ? 'O estudo ainda não tem preço por m² (aba Receitas).' : !posicao ? 'Sem leitura para registrar.' : undefined);
    const motivoImportar = !pode ? motivo : semDados;

    const cidadeTravada = !!lugar?.cidadeDoEmpreendimento;
    const bairroTravado = !!lugar?.bairroDoEmpreendimento;
    const bairrosDaPraca = [...bairros].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));

    const naFaixa = posicao?.concorrencia;
    return (
        <>
            <section className="bg-white rounded-[10px] p-6 border border-slate-100 shadow-sm space-y-4" aria-labelledby="imovib-leitura-bairro-titulo">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                        <h2 id="imovib-leitura-bairro-titulo" className="text-lg font-semibold text-slate-900 flex items-center gap-2">
                            <LineChart className="w-5 h-5 text-indigo-500" />
                            Leitura do bairro (Ópura Market)
                        </h2>
                        <p className="text-slate-500 text-sm mt-1">
                            Onde o preço por m² do estudo fica no mercado de hoje, com as mesmas contas do Painel do mercado: medianas, régua da praça e concorrência na mesma faixa.
                        </p>
                    </div>
                    <div className="flex items-center gap-2">
                        <span className="inline-flex" title={motivoRegistrar ?? 'Grava a posição de hoje no estudo, com a data. Vai ao relatório.'}>
                            <button type="button" className={BOTAO} disabled={!!motivoRegistrar}
                                onClick={() => posicao && recorteBase && void gravar([leituraDaPosicao(posicao, recorteBase, study.name)])}>
                                Registrar leitura
                            </button>
                        </span>
                        <span className="inline-flex" title={motivoImportar ?? 'Escolha cards do Painel do mercado (inclusive cruzamentos) para gravar no estudo.'}>
                            <button type="button" className="h-9 px-3.5 bg-blue-600 text-white rounded-[6px] enabled:hover:bg-blue-700 font-medium text-[13px] disabled:opacity-50 disabled:cursor-not-allowed"
                                disabled={!!motivoImportar} onClick={() => setImportando(true)}>
                                Importar do Painel do mercado
                            </button>
                        </span>
                    </div>
                </div>

                {/* Lugar e tipo */}
                <div className="flex flex-wrap items-center gap-3">
                    {lendoLugar ? (
                        <span className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="w-4 h-4 animate-spin" /> Lendo o lugar do estudo…</span>
                    ) : (
                        <>
                            {cidadeTravada ? (
                                <span className="text-sm text-slate-700" title="Vem do endereço do Empreendimento; edite lá.">Praça: <span className="font-medium">{cidade?.name}</span></span>
                            ) : (
                                <select aria-label="Praça do Market" value={lugar?.cidadeId ?? ''} disabled={!pode} title={!pode ? motivo : undefined}
                                    onChange={e => onEscolherLugar(e.target.value || null, null)} className={CAMPO}>
                                    <option value="">Escolha a praça…</option>
                                    {(cidades ?? []).map(c => <option key={c.id} value={c.id}>{c.name} - {c.state}</option>)}
                                </select>
                            )}
                            {cidade && (bairroTravado ? (
                                <span className="text-sm text-slate-700" title="Vem do endereço do Empreendimento; edite lá.">Bairro: <span className="font-medium">{bairro?.name}</span></span>
                            ) : (
                                <select aria-label="Bairro do Market" value={lugar?.bairroId ?? ''} disabled={!pode || estado !== 'pronto'} title={!pode ? motivo : undefined}
                                    onChange={e => onEscolherLugar(cidade.id, e.target.value || null)} className={CAMPO}>
                                    <option value="">Cidade toda (sem bairro)</option>
                                    {bairrosDaPraca.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
                                </select>
                            ))}
                            <select aria-label="Tipo de imóvel comparado" value={tipo} onChange={e => setTipo(e.target.value)} className={CAMPO}
                                title="O tipo de imóvel do mercado comparado com o estudo. Casa e apartamento têm régua de padrão; os outros não.">
                                {tipos.map(t => <option key={t} value={t}>{t}</option>)}
                            </select>
                            {empreendimento && (cidadeTravada || bairroTravado) && (
                                <span className="text-xs text-slate-500">Praça{bairroTravado ? ' e bairro' : ''} do Empreendimento “{empreendimento.nome}”.</span>
                            )}
                        </>
                    )}
                </div>
                {lugar?.aviso && <p className="text-xs text-amber-700">{lugar.aviso}{!cidadeTravada || !bairroTravado ? ' A escolha grava com "Salvar Premissas".' : ''}</p>}
                {erroDoLugar && <p className="text-sm text-red-700">{erroDoLugar}</p>}

                {/* Números */}
                {estado === 'sem_praca' ? null : estado === 'carregando' ? (
                    <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="w-4 h-4 animate-spin" /> Lendo os anúncios da praça…</p>
                ) : estado === 'erro' ? (
                    <p className="text-sm text-red-700">
                        Não foi possível ler o Market: {erro}{' '}
                        <button type="button" onClick={tentarDeNovo} className="font-medium text-blue-600 hover:text-blue-800">Tentar de novo</button>
                    </p>
                ) : dados && dados.listings.length === 0 ? (
                    <p className="text-sm text-slate-600">Nenhum anúncio ativo visível nesta praça. Os anúncios do Market só aparecem para quem é membro da organização que os coletou.</p>
                ) : !precoDoEstudo ? (
                    <p className="text-sm text-slate-600">O estudo ainda não tem preço por m² (aba Receitas): sem ele não há posição a medir. Os cards do Painel podem ser importados mesmo assim.</p>
                ) : posicao && (
                    <>
                        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
                            <KpiCard label="Preço do estudo" icon={<Ruler />} color="indigo"
                                value={`${brl(posicao.precoM2)}/m²`}
                                sub={posicao.padrao ? `faixa ${posicao.padrao} (${posicao.faixa}) na régua ${posicao.regua?.origem === 'praca' ? 'da praça' : 'padrão'}` : `${tipo} não tem régua de padrão`} />
                            {bairro && posicao.bairro && (
                                <KpiCard label={`Mediana em ${bairro.name}`} icon={<MapPin />} color="gray"
                                    value={posicao.bairro.m2Mediano != null ? brl(posicao.bairro.m2Mediano) : '—'}
                                    sub={posicao.bairro.m2Mediano != null
                                        ? `metade entre ${brl(posicao.bairro.p25!)} e ${brl(posicao.bairro.p75!)} · ${posicao.bairro.comM2} com R$/m²${posicao.diferencaContra === 'bairro' && posicao.diferenca != null ? ` · estudo ${posicao.diferenca > 0 ? '+' : ''}${pct(posicao.diferenca)}` : ''}`
                                        : `amostra pequena (${posicao.bairro.comM2}): a mediana precisa de ${AMOSTRA_MINIMA}`} />
                            )}
                            <KpiCard label={`Mediana em ${cidade?.name ?? 'na praça'}`} icon={<MapPin />} color="gray"
                                value={posicao.cidade.m2Mediano != null ? brl(posicao.cidade.m2Mediano) : '—'}
                                sub={posicao.cidade.m2Mediano != null
                                    ? `metade entre ${brl(posicao.cidade.p25!)} e ${brl(posicao.cidade.p75!)} · ${posicao.cidade.comM2} com R$/m²${posicao.diferencaContra === 'cidade' && posicao.diferenca != null ? ` · estudo ${posicao.diferenca > 0 ? '+' : ''}${pct(posicao.diferenca)}` : ''}`
                                    : `amostra pequena (${posicao.cidade.comM2})`} />
                            {naFaixa && (
                                <KpiCard label={`Concorrência em ${posicao.padrao}`} icon={<Users />} color="gray"
                                    value={naFaixa.noBairro != null ? `${naFaixa.noBairro} no bairro` : `${naFaixa.naCidade} na cidade`}
                                    sub={`${naFaixa.noBairro != null ? `${naFaixa.naCidade} na cidade · ` : ''}${naFaixa.comData > 0 ? `${pct(naFaixa.acimaDoLimiar / naFaixa.comData)} com mais de ${LIMIAR_DIAS_NO_AR} dias no ar` : 'sem data de publicação nas fontes'}`} />
                            )}
                        </div>
                        {(posicao.bairro?.percentil ?? posicao.cidade.percentil) != null && (
                            <p className="text-sm text-slate-700 flex items-center gap-2">
                                <Clock className="w-4 h-4 text-slate-400 shrink-0" />
                                {pct((posicao.bairro?.percentil ?? posicao.cidade.percentil)!)} dos anúncios de {tipo.toLowerCase()} {posicao.bairro?.percentil != null ? `em ${bairro?.name}` : `em ${cidade?.name}`} pedem até o R$/m² do estudo.
                            </p>
                        )}
                        {naFaixa && naFaixa.produto.length > 0 && (
                            <div className="space-y-1">
                                <p className="text-xs font-medium text-slate-600">Produto típico em {posicao.padrao} {naFaixa.produtoDe === 'bairro' ? `em ${bairro?.name}` : `em ${cidade?.name}`} (medianas)</p>
                                <TabelaDaLeitura rotulo={`Produto típico em ${posicao.padrao}`} tabela={{
                                    colunas: ['Dormitórios', 'Anúncios', 'Área', 'Preço', 'R$/m²'],
                                    linhas: naFaixa.produto.map(l => [l.rotulo, String(l.n),
                                        l.areaMediana != null ? `${l.areaMediana.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} m²` : '—',
                                        l.precoMediano != null ? brl(l.precoMediano) : '—', l.m2Mediano != null ? brl(l.m2Mediano) : '—']),
                                }} />
                            </div>
                        )}
                    </>
                )}
            </section>

            {erroDasLeituras && <p className="text-sm text-red-700">{erroDasLeituras}</p>}
            {leituras.length > 0 && (
                <SecaoRecolhivel chave={`imovib-leituras-${study.id}`} icone={<LineChart className="w-4 h-4 text-indigo-500 shrink-0" />}
                    titulo="Leituras do Painel do mercado"
                    resumo={`${leituras.length === 1 ? '1 leitura gravada' : `${leituras.length} leituras gravadas`} · a mais recente de ${dataBR(leituras.reduce((a, l) => (l.lida_em > a ? l.lida_em : a), leituras[0].lida_em))} · vão ao relatório`}>
                    <ul className="divide-y divide-gray-100">
                        {leituras.map(l => (
                            <li key={l.id} className="px-4 py-3 space-y-2">
                                <div className="flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <p className="text-sm font-medium text-gray-900">{l.titulo}</p>
                                        <p className="text-xs text-gray-500">
                                            {descreverRecorte(l.recorte as unknown as RecorteDaLeitura)} · lida em {dataBR(l.lida_em)} · {l.n_anuncios === 1 ? '1 anúncio' : `${l.n_anuncios} anúncios`}
                                        </p>
                                    </div>
                                    {pode && <InlineDisclosureMenu showDelete onDelete={() => void remover(l)} />}
                                </div>
                                <TabelaDaLeitura tabela={l.tabela} rotulo={l.titulo} />
                                {l.nota && <p className="text-xs text-gray-500">{l.nota}</p>}
                            </li>
                        ))}
                    </ul>
                </SecaoRecolhivel>
            )}

            {importando && dados && recorteBase && (
                <ImovibImportarDoPainelSheet
                    dados={dados}
                    praca={recorteBase.praca}
                    bairroDoEstudo={recorteBase.bairro}
                    bairros={bairros}
                    tipoInicial={tipo}
                    onClose={() => setImportando(false)}
                    onImportar={async ls => { if (await gravar(ls)) setImportando(false); }}
                />
            )}
        </>
    );
};

export default ImovibMercadoDoPainel;
