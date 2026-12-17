import React from 'react';
import { ArrowLeft } from 'lucide-react';
import './predioQueGira.css';
import {
    plantaDaUnidade, rotuloDaSituacao, sobreDaUnidade, textoDosQuartos, tituloDaUnidade,
    type PlantaDaPagina, type UnidadeDaPagina,
} from '../../utils/paginaDeVenda/fachadaQueAcende';
import {
    FILTRO_VAZIO, filtroAtivo, foraDoFiltro, opcoesDoFiltro, ORDEM_DAS_SITUACOES, passaNoFiltro, PLURAL_DA_SITUACAO,
    resumoDoGiro, unidadesNaOrdemDaLista, type FiltroDoGiro,
} from '../../utils/paginaDeVenda/predioQueGira';

const m2 = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

/** O que o palco (o prédio que gira, em qualquer variante) recebe da casca. */
export interface PalcoDoGiroProps {
    unidades: readonly UnidadeDaPagina[];
    selecionada: string | null;
    /** Esmaecidas pelo filtro; continuam tocáveis. */
    foraDoFiltro: ReadonlySet<string>;
    onSelecionar: (id: string | null) => void;
}

const FichaDaUnidade: React.FC<{ unidade: UnidadeDaPagina; planta: string | null; onVoltar: () => void }> = ({ unidade: u, planta, onVoltar }) => {
    const quartos = textoDosQuartos(u);
    const sobre = sobreDaUnidade(u);
    return (
        <div className="pg-ficha" data-testid={`ficha-${u.id}`}>
            <button type="button" className="pg-voltar" onClick={onVoltar} autoFocus>
                <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                Todas as unidades
            </button>
            <div className="pg-ficha-topo">
                <p>{sobre}</p>
                <span className="pg-selo" data-situacao={u.situacao}>{rotuloDaSituacao(u)}</span>
            </div>
            <h3 className="pg-serifa">{tituloDaUnidade(u.nome)}</h3>
            <ul className="pg-fatos">
                {u.area_privativa != null && <li><b>{m2(u.area_privativa)}</b>m² privativos</li>}
                {u.quartos != null && <li><b>{u.quartos}</b>{quartos}</li>}
                {u.vagas != null && u.vagas > 0 && <li><b>{u.vagas}</b>{u.vagas === 1 ? 'vaga' : 'vagas'}</li>}
            </ul>
            {planta && (
                <figure><img src={planta} alt={`Planta humanizada${u.tipologia ? ` do ${u.tipologia}` : ''}`} loading="lazy" decoding="async" /></figure>
            )}
            {u.situacao === 'disponivel' && (
                <p className="pg-valor">Valor<span>{u.preco != null ? reais(u.preco) : 'sob consulta'}</span></p>
            )}
        </div>
    );
};

/**
 * PÁGINA DE VENDA — "Prédio que gira" (docs/planos/2026-12-17-predio-que-gira.md, P0): a casca comum às três
 * variantes. À esquerda o painel (resumo, filtros, lista; escolhida uma unidade, a ficha); à direita o palco, que
 * gira (vistas, vídeo 360° ou 3D). Lista e palco ligados nos dois sentidos. No celular, o palco em cima e o painel
 * embaixo. Não lê banco: recebe as unidades e as plantas já resolvidas pelo servidor (situação e preço pela regra dos
 * links).
 */
export const PredioQueGira: React.FC<{
    nomeDoEmpreendimento: string;
    titulo?: string | null;
    unidades: readonly UnidadeDaPagina[];
    plantas: readonly PlantaDaPagina[];
    palco: (p: PalcoDoGiroProps) => React.ReactNode;
}> = ({ nomeDoEmpreendimento, titulo, unidades, plantas, palco }) => {
    const [filtro, setFiltro] = React.useState<FiltroDoGiro>(FILTRO_VAZIO);
    const [selecionada, setSelecionada] = React.useState<string | null>(null);
    const opcoes = React.useMemo(() => opcoesDoFiltro(unidades), [unidades]);
    const ordenadas = React.useMemo(() => unidadesNaOrdemDaLista(unidades), [unidades]);
    const visiveis = React.useMemo(() => ordenadas.filter(u => passaNoFiltro(u, filtro)), [ordenadas, filtro]);
    const fora = React.useMemo(() => foraDoFiltro(unidades, filtro), [unidades, filtro]);
    const porId = React.useMemo(() => new Map(unidades.map(u => [u.id, u])), [unidades]);
    const escolhida = selecionada ? porId.get(selecionada) ?? null : null;
    const situacoes = ORDEM_DAS_SITUACOES.filter(s => opcoes.contagem[s] > 0);

    React.useEffect(() => {
        if (!escolhida) return;
        const fechar = (e: KeyboardEvent) => { if (e.key === 'Escape') setSelecionada(null); };
        window.addEventListener('keydown', fechar);
        return () => window.removeEventListener('keydown', fechar);
    }, [escolhida]);

    const mudar = (f: Partial<FiltroDoGiro>) => setFiltro(atual => ({ ...atual, ...f }));

    // No celular o painel fica embaixo do prédio: o toque no prédio leva a página até a ficha, senão nada parece mudar.
    const painel = React.useRef<HTMLElement>(null);
    const levarAteAFicha = React.useRef(false);
    const escolherNoPalco = (id: string | null) => {
        levarAteAFicha.current = !!id && window.matchMedia('(max-width: 899px)').matches;
        setSelecionada(id);
    };
    React.useEffect(() => {
        if (!levarAteAFicha.current) return;
        levarAteAFicha.current = false;
        const reduz = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        // Depois do fim do toque: no meio do gesto sobre o desenho (touch-action: none) o navegador ignora a rolagem.
        const t = window.setTimeout(() => painel.current?.scrollIntoView({ behavior: reduz ? 'auto' : 'smooth', block: 'start' }), 120);
        return () => window.clearTimeout(t);
    }, [selecionada]);

    return (
        <section className="pg-giro" aria-label={`${nomeDoEmpreendimento}: unidades`}>
            <aside ref={painel} className="pg-painel" aria-label="Unidades">
                <header className="pg-cabeca">
                    <h2 className="pg-serifa">{titulo || nomeDoEmpreendimento}</h2>
                    <p data-testid="giro-resumo">{resumoDoGiro(unidades)}</p>
                </header>

                {escolhida ? (
                    <FichaDaUnidade unidade={escolhida} planta={plantaDaUnidade(escolhida, plantas)} onVoltar={() => setSelecionada(null)} />
                ) : (
                    <>
                        <div className="pg-filtros">
                            {situacoes.length > 1 && (
                                <div role="radiogroup" aria-label="Situação" className="pg-chips">
                                    <button type="button" role="radio" aria-checked={filtro.situacao === null} className="pg-chip" onClick={() => mudar({ situacao: null })}>
                                        Todas · {unidades.length}
                                    </button>
                                    {situacoes.map(s => (
                                        <button key={s} type="button" role="radio" aria-checked={filtro.situacao === s} className="pg-chip" onClick={() => mudar({ situacao: s })}>
                                            <i style={{ background: `var(--pg-${s})` }} aria-hidden="true" />
                                            {PLURAL_DA_SITUACAO[s]} · {opcoes.contagem[s]}
                                        </button>
                                    ))}
                                </div>
                            )}
                            {(opcoes.tipologias.length > 0 || opcoes.quartos.length > 0) && (
                                <div className="pg-selects">
                                    {opcoes.tipologias.length > 0 && (
                                        <label>
                                            Tipologia
                                            <select value={filtro.tipologia ?? ''} onChange={e => mudar({ tipologia: e.target.value || null })}>
                                                <option value="">Todas</option>
                                                {opcoes.tipologias.map(t => <option key={t} value={t}>{t}</option>)}
                                            </select>
                                        </label>
                                    )}
                                    {opcoes.quartos.length > 0 && (
                                        <label>
                                            Quartos
                                            <select value={filtro.quartos ?? ''} onChange={e => mudar({ quartos: e.target.value === '' ? null : Number(e.target.value) })}>
                                                <option value="">Todos</option>
                                                {opcoes.quartos.map(q => <option key={q} value={q}>{q}</option>)}
                                            </select>
                                        </label>
                                    )}
                                </div>
                            )}
                            {filtroAtivo(filtro) && (
                                <button type="button" className="pg-limpar" onClick={() => setFiltro(FILTRO_VAZIO)}>Limpar filtros</button>
                            )}
                        </div>
                        {visiveis.length === 0 ? (
                            <p className="pg-vazio">Nenhuma unidade com estes filtros.</p>
                        ) : (
                            <ul className="pg-lista" aria-label="Lista de unidades">
                                {visiveis.map(u => (
                                    <li key={u.id}>
                                        <button type="button" className="pg-item" onClick={() => setSelecionada(u.id)}>
                                            <b>{tituloDaUnidade(u.nome)}</b>
                                            <span className="pg-selo" data-situacao={u.situacao}>{rotuloDaSituacao(u)}</span>
                                            <small>{[sobreDaUnidade(u), u.area_privativa != null ? `${m2(u.area_privativa)} m²` : null].filter(Boolean).join(' · ')}</small>
                                            {u.situacao === 'disponivel' && u.preco != null && <span className="pg-preco">{reais(u.preco)}</span>}
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </>
                )}
            </aside>

            <div className="pg-palco">
                {palco({ unidades, selecionada, foraDoFiltro: fora, onSelecionar: escolherNoPalco })}
            </div>
        </section>
    );
};

export default PredioQueGira;
