import React, { useEffect, useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Sheet, SheetHeader, SheetTitle, SheetDescription, SheetPanel, SheetFooter } from './ui/sheet';
import Button from './ui/Button';
import { useToast } from '../hooks/useToast';
import { useMercadoDoEstudo } from '../hooks/useMercadoDoEstudo';
import { usePersistedState } from './ui/TableUtils';
import { opuraMarketService } from '../services/opuraMarketService';
import { imovibService } from '../services/imovibService';
import type { ImovibStudy } from '../types';
import type { ImovibComparable } from '../utils/imovibMercado';
import { calcularPainel, tipoDoPainel, areaDo, m2Do, TODOS } from '../utils/opuraMarketPainel';
import { posicaoDoEstudo } from '../utils/opuraMarketLeituras';
import {
    comparavelDoConcorrente, comparavelDoAnuncio, anuncioJaEhComparavel, jaEhComparavel, nomeDoAnuncio, nomeDaFonte,
    type ConcorrenteMonitorado, type Ponto,
} from '../utils/marketConcorrentes';

/**
 * "Importar do Market": o que o Ópura Market já coletou vira comparável do estudo.
 * - Anúncios (F3 do plano docs/planos/2026-12-14-imovib-mercado-do-painel.md):
 *   os anúncios ativos da praça e do bairro do estudo, do tipo escolhido e, de
 *   início, só os da mesma faixa da régua da praça que o preço do estudo. Cada
 *   um guarda o vínculo (`market_listing_id`): o mesmo anúncio não entra duas
 *   vezes, venha daqui ou de Market › "Enviar como comparável".
 * - Concorrentes (Fase 7.7 do plano 2026-11-21-imovib-oportunidades-consolidacao):
 *   os monitorados no estudo de terreno de onde este estudo nasceu.
 * O que o Market não sabe (vendidas, lançamento) fica em branco para preencher.
 */
interface Props {
    study: ImovibStudy;
    /** Praça e bairro escolhidos no estudo (vale sem Empreendimento; ver useMercadoDoEstudo). */
    marketCityId: string | null;
    marketNeighborhoodId: string | null;
    /** Preço/m² privativo do estudo (motor): ordena os anúncios e define a faixa da régua. */
    precoDoEstudo: number | null;
    existentes: ImovibComparable[];
    hoje: string;
    onClose: () => void;
    onImportados: (novos: ImovibComparable[]) => void;
}

type Origem = 'anuncios' | 'concorrentes';

interface Candidato {
    id: string;
    rotulo: string;
    detalhe: string;
    preco: number | null;
    m2: number | null;
    ja: boolean;
    montar: (ordem: number) => Omit<ImovibComparable, 'id' | 'created_at'>;
}

const CAMPO = 'h-9 px-3 bg-white border border-gray-300 enabled:hover:border-gray-400 rounded-[6px] text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500';
const brl = (v: number | null) => (v == null ? '—' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }));
const pct = (f: number) => `${f > 0 ? '+' : ''}${(f * 100).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}%`;

export default function ImovibImportarDoMarketSheet({ study, marketCityId, marketNeighborhoodId, precoDoEstudo, existentes, hoje, onClose, onImportados }: Props) {
    const { showToast } = useToast();
    const terrainStudyId = study.opura_terrain_study_id ?? null;
    const [origem, setOrigem] = useState<Origem>(terrainStudyId ? 'concorrentes' : 'anuncios');
    const [escolhidos, setEscolhidos] = useState<ReadonlySet<string>>(new Set());
    const [gravando, setGravando] = useState(false);

    // ── Concorrentes do estudo de terreno ──
    const [concorrentes, setConcorrentes] = useState<ConcorrenteMonitorado[] | null>(null);
    const [centro, setCentro] = useState<Ponto | null>(null);
    const [erroConcorrentes, setErroConcorrentes] = useState<string | null>(null);
    useEffect(() => {
        if (!terrainStudyId) return;
        let vivo = true;
        Promise.all([opuraMarketService.listarConcorrentes(terrainStudyId), opuraMarketService.centroDoEstudoDeTerreno(terrainStudyId)])
            .then(([l, c]) => {
                if (!vivo) return;
                setConcorrentes(l);
                setCentro(c ? { latitude: c.latitude, longitude: c.longitude } : null);
            })
            .catch(e => { if (vivo) setErroConcorrentes((e as Error).message); });
        return () => { vivo = false; };
    }, [terrainStudyId]);

    // ── Anúncios do Market (praça e bairro do estudo) ──
    const { lendoLugar, cidade, bairro, estado, erro: erroDoMercado, dados, tentarDeNovo } = useMercadoDoEstudo(study, marketCityId, marketNeighborhoodId);
    // Mesma chave do card "Leitura do bairro": o tipo escolhido lá vale aqui.
    const [tipo, setTipo] = usePersistedState<string>(`imovib:mercado:tipo:${study.id}`, 'Apartamento');
    const [soNoBairro, setSoNoBairro] = useState(true);
    const [soNaFaixa, setSoNaFaixa] = useState(true);
    const tipos = useMemo(
        () => [...new Set([...(dados?.listings ?? []).map(tipoDoPainel), tipo])].filter(t => t !== TODOS && t !== 'Sem tipo').sort((a, b) => a.localeCompare(b, 'pt-BR')),
        [dados, tipo],
    );
    const padraoDoEstudo = useMemo(
        () => (dados && precoDoEstudo ? posicaoDoEstudo(dados, tipo, bairro?.id ?? null, precoDoEstudo) : null),
        [dados, tipo, bairro?.id, precoDoEstudo],
    );
    const padraoDaFaixa = padraoDoEstudo?.padrao ?? null;
    const faixa = padraoDaFaixa ? { padrao: padraoDaFaixa, rotulo: `${padraoDaFaixa}, ${padraoDoEstudo!.faixa}` } : null;
    const anuncios = useMemo(() => {
        if (!dados) return null;
        const calc = calcularPainel(dados, {
            tipo,
            padrao: soNaFaixa && padraoDaFaixa ? padraoDaFaixa : TODOS,
            bairroId: soNoBairro && bairro ? bairro.id : TODOS,
        });
        const distancia = (m2: number | null) => (m2 == null ? Infinity : precoDoEstudo ? Math.abs(m2 - precoDoEstudo) : -m2);
        return [...calc.recorte].sort((a, b) => distancia(m2Do(a)) - distancia(m2Do(b)));
    }, [dados, tipo, soNaFaixa, padraoDaFaixa, soNoBairro, bairro, precoDoEstudo]);

    const candidatos: Candidato[] | null = origem === 'concorrentes'
        ? concorrentes?.map(c => ({
            id: c.id,
            rotulo: c.nome,
            detalhe: c.endereco ?? '',
            preco: c.preco,
            m2: c.precoM2,
            ja: jaEhComparavel(c, existentes) || (!!c.listingId && existentes.some(x => x.market_listing_id === c.listingId)),
            montar: ordem => comparavelDoConcorrente(c, study.id, centro, hoje, ordem),
        })) ?? null
        : anuncios?.map(l => {
            const nomeDoBairro = l.neighborhoodId ? dados?.nomes.get(l.neighborhoodId) ?? null : null;
            const area = areaDo(l);
            return {
                id: l.id,
                rotulo: nomeDoAnuncio(l, nomeDoBairro),
                detalhe: [area ? `${area.toLocaleString('pt-BR', { maximumFractionDigits: 0 })} m²` : null, nomeDaFonte(l.source), l.sourceCode ? `código ${l.sourceCode}` : null, l.address].filter(Boolean).join(' · '),
                preco: l.price > 0 ? l.price : null,
                m2: m2Do(l),
                ja: anuncioJaEhComparavel(l, nomeDoBairro, existentes),
                montar: (ordem: number) => comparavelDoAnuncio(l, study.id, nomeDoBairro, hoje, ordem),
            };
        }) ?? null;

    // Concorrentes: os que faltam já vêm marcados (comportamento da Fase 7.7). Anúncios: nenhum.
    const [preMarcou, setPreMarcou] = useState(false);
    useEffect(() => {
        if (preMarcou || origem !== 'concorrentes' || !concorrentes) return;
        setEscolhidos(new Set(candidatos!.filter(c => !c.ja).map(c => c.id)));
        setPreMarcou(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [concorrentes, origem, preMarcou]);

    const trocarOrigem = (o: Origem) => { setOrigem(o); setEscolhidos(new Set()); setPreMarcou(o !== 'concorrentes'); };
    const alternar = (id: string, marcar: boolean) => setEscolhidos(prev => {
        const novo = new Set(prev);
        if (marcar) novo.add(id); else novo.delete(id);
        return novo;
    });

    const marcados = (candidatos ?? []).filter(c => escolhidos.has(c.id) && !c.ja);
    const importar = async () => {
        setGravando(true);
        try {
            const novos = await imovibService.salvarComparaveis(marcados.map((c, i) => c.montar(existentes.length + i)));
            showToast(origem === 'anuncios'
                ? `${novos.length} anúncio(s) importado(s) como comparáveis. Anúncio é uma unidade à venda: entra no preço médio, não na VSO.`
                : `${novos.length} comparável(is) importado(s) do Market. Preencha vendidas e lançamento para entrar na VSO.`, 'success');
            onImportados(novos);
        } catch (e) {
            showToast((e as Error).message, 'error');
        } finally {
            setGravando(false);
        }
    };

    const motivo = gravando ? 'Importando…' : !marcados.length ? `Escolha ao menos um ${origem === 'anuncios' ? 'anúncio' : 'concorrente'}.` : undefined;

    const avisoDosAnuncios = lendoLugar ? 'Lendo o lugar do estudo…'
        : !cidade ? 'O estudo não tem praça do Market: escolha em Premissas › Mercado › Leitura do bairro (ou no endereço do Empreendimento).'
            : estado === 'carregando' ? 'Lendo os anúncios do Market…'
                : null;

    return (
        <Sheet open onClose={onClose} size="xl">
            <SheetHeader onClose={onClose}>
                <SheetTitle>Importar do Market</SheetTitle>
                <SheetDescription>
                    {origem === 'anuncios'
                        ? 'Anúncios ativos que o Ópura Market coletou na praça do estudo. Cada anúncio vira um comparável com preço, R$/m², área, fonte e link.'
                        : 'Concorrentes monitorados no estudo de terreno de onde este estudo nasceu (Market › Estudos salvos › Concorrentes).'}
                </SheetDescription>
            </SheetHeader>
            <SheetPanel className="p-6 space-y-3">
                <div className="flex flex-wrap items-center gap-3">
                    <select aria-label="Origem dos comparáveis" value={origem} onChange={e => trocarOrigem(e.target.value as Origem)} className={CAMPO}>
                        <option value="anuncios">Anúncios do Market</option>
                        <option value="concorrentes" disabled={!terrainStudyId}>
                            Concorrentes do estudo de terreno{terrainStudyId ? '' : ' (o estudo não nasceu de um)'}
                        </option>
                    </select>
                    {origem === 'anuncios' && cidade && estado === 'pronto' && (
                        <>
                            <select aria-label="Tipo de imóvel" value={tipo} onChange={e => { setTipo(e.target.value); setEscolhidos(new Set()); }} className={CAMPO}>
                                {tipos.map(t => <option key={t} value={t}>{t}</option>)}
                            </select>
                            {bairro && (
                                <label className="flex items-center gap-1.5 text-sm text-slate-700 cursor-pointer">
                                    <input type="checkbox" checked={soNoBairro} onChange={e => setSoNoBairro(e.target.checked)} className="rounded border-gray-300" />
                                    Só no bairro {bairro.name}
                                </label>
                            )}
                            {faixa && (
                                <label className="flex items-center gap-1.5 text-sm text-slate-700 cursor-pointer"
                                    title="A faixa da régua da praça (Regras da Praça) em que cai o preço por m² do estudo.">
                                    <input type="checkbox" checked={soNaFaixa} onChange={e => setSoNaFaixa(e.target.checked)} className="rounded border-gray-300" />
                                    Só a faixa do estudo ({faixa.rotulo})
                                </label>
                            )}
                        </>
                    )}
                </div>

                {origem === 'anuncios' && (
                    <>
                        {avisoDosAnuncios && <p className="text-sm text-slate-600 flex items-center gap-2">{estado === 'carregando' || lendoLugar ? <Loader2 className="w-4 h-4 animate-spin" /> : null}{avisoDosAnuncios}</p>}
                        {estado === 'erro' && (
                            <p className="text-sm text-red-700">
                                Não foi possível ler o Market: {erroDoMercado}{' '}
                                <button type="button" className="font-medium text-blue-600 hover:text-blue-800" onClick={tentarDeNovo}>Tentar de novo</button>
                            </p>
                        )}
                        {cidade && estado === 'pronto' && (
                            <p className="text-xs text-gray-500">
                                {cidade.name}{soNoBairro && bairro ? ` › ${bairro.name}` : ' (cidade toda)'} · {tipo}{soNaFaixa && faixa ? ` · ${faixa.rotulo}` : ''} · {anuncios?.length ?? 0} anúncio(s)
                                {precoDoEstudo ? `, do R$/m² mais perto do estudo (${brl(precoDoEstudo)}) ao mais longe.` : '.'}
                            </p>
                        )}
                        {cidade && estado === 'pronto' && anuncios?.length === 0 && (
                            <p className="text-sm text-slate-600">Nenhum anúncio ativo neste recorte. Desmarque um filtro ou troque o tipo.</p>
                        )}
                    </>
                )}
                {origem === 'concorrentes' && (
                    <>
                        {erroConcorrentes && <p className="text-sm text-red-700">{erroConcorrentes}</p>}
                        {!concorrentes && !erroConcorrentes && <p className="text-sm text-slate-600 flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Lendo os concorrentes…</p>}
                        {concorrentes?.length === 0 && (
                            <p className="text-sm text-slate-600">Nenhum concorrente monitorado neste terreno. Adicione em Market › Estudos & Análise › Estudos salvos › Concorrentes.</p>
                        )}
                    </>
                )}

                {!!candidatos?.length && (
                    <ul className="divide-y divide-gray-100 border border-gray-100 rounded-[10px]">
                        {candidatos.map(c => (
                            <li key={c.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                                <input
                                    type="checkbox"
                                    aria-label={`Importar ${c.rotulo}${c.detalhe ? ` (${c.detalhe})` : ''}`}
                                    checked={c.ja || escolhidos.has(c.id)}
                                    disabled={c.ja}
                                    title={c.ja ? 'Já está nos comparáveis do estudo.' : undefined}
                                    onChange={e => alternar(c.id, e.target.checked)}
                                />
                                <span className="flex-1 min-w-0 text-gray-800">
                                    <span className="block truncate">{c.rotulo}</span>
                                    <span className="block text-xs text-gray-500 truncate">{[c.detalhe, c.ja ? 'já está nos comparáveis' : null].filter(Boolean).join(' · ')}</span>
                                </span>
                                <span className="w-28 text-right text-gray-800 tabular-nums">{brl(c.preco)}</span>
                                <span className="w-32 text-right tabular-nums">
                                    <span className="block text-gray-800">{c.m2 != null ? `${brl(c.m2)}/m²` : '—'}</span>
                                    {origem === 'anuncios' && c.m2 != null && precoDoEstudo ? (
                                        <span className="block text-xs text-gray-500" title="R$/m² do anúncio contra o do estudo.">{pct(c.m2 / precoDoEstudo - 1)} vs. estudo</span>
                                    ) : null}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </SheetPanel>
            <SheetFooter>
                <Button variant="secondary" onClick={onClose}>Cancelar</Button>
                <span className="inline-flex" title={motivo}>
                    <Button onClick={() => void importar()} disabled={!!motivo}>
                        {gravando && <Loader2 className="w-4 h-4 animate-spin" />} Importar {marcados.length || ''}
                    </Button>
                </span>
            </SheetFooter>
        </Sheet>
    );
}
