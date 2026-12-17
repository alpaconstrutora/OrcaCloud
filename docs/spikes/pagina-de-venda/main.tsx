/**
 * Harness da página de venda (ver vite.prova.config.ts).
 * - `?dados=<url do JSON>`: a página no formato do JSON ("Fachada que acende" ou "Prédio que gira — vistas"), montada
 *   como os links públicos montam (leitura tolerante antes).
 * - `?giro3d=<url do JSON>`: "Prédio que gira", variante 3D (docs/planos/2026-12-17-predio-que-gira.md, P0). O JSON
 *   tem o formato do link do comprador ({ empreendimento, imoveis, torres, plantas }); fica fora do repo.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import CenaDaPaginaDeVenda from '../../../components/paginaDeVenda/CenaDaPaginaDeVenda';
import PredioQueGira from '../../../components/paginaDeVenda/PredioQueGira';
import PalcoDoPredio3D from '../../../components/paginaDeVenda/PalcoDoPredio3D';
import { montarEspelhoPublico } from '../../../utils/espelhoPublico';
import type { EspelhoPublico } from '../../../services/espelhoPublicoService';
import type { SituacaoDaUnidade } from '../../../utils/landingFachada';
import type { PlantaDaPagina, UnidadeDaPagina } from '../../../utils/paginaDeVenda/fachadaQueAcende';
import { lerPaginaDeVenda } from '../../../utils/paginaDeVenda/pagina';

interface Dados { nome: string; pagina: unknown; unidades: UnidadeDaPagina[]; plantas: PlantaDaPagina[] }

const SITUACAO: Record<string, SituacaoDaUnidade> = { AVAILABLE: 'disponivel', RESERVED: 'reservada', SOLD: 'vendida' };

/** O link do comprador → o que a casca recebe (na P3 quem faz isto é o servidor). */
const ProvaDoGiro3D: React.FC<{ url: string }> = ({ url }) => {
    const [dados, setDados] = React.useState<EspelhoPublico | null>(null);
    React.useEffect(() => { fetch(url).then(r => r.json()).then(d => setDados({ decorado: [], condicao: null, corretor: { nome: null, creci: null, tem_telefone: false }, ...d })); }, [url]);
    const espelho = React.useMemo(() => (dados ? montarEspelhoPublico(dados) : null), [dados]);
    if (!dados || !espelho) return null;
    const unidades: UnidadeDaPagina[] = dados.imoveis.map(i => {
        const situacao = SITUACAO[i.status] ?? 'indisponivel';
        return {
            id: i.id, nome: i.name, tipologia: i.typology ?? null, area_privativa: i.private_area ?? null, andar: i.floor ?? null,
            quartos: i.bedrooms || null, suites: null, vagas: i.parking_spaces ?? null, situacao,
            preco: situacao === 'disponivel' ? (i as { price?: number | null }).price ?? null : null,
        };
    });
    const plantas: PlantaDaPagina[] = (dados.plantas as unknown as { tipologia_chave: string; imagem_url: string }[])
        .filter(p => p.tipologia_chave && p.imagem_url).map(p => ({ tipologia_chave: p.tipologia_chave, imagem_url: p.imagem_url }));
    return (
        <PredioQueGira nomeDoEmpreendimento={dados.empreendimento.nome} unidades={unidades} plantas={plantas}
            palco={p => <PalcoDoPredio3D {...p} cena={espelho.cena} />} />
    );
};

const Prova: React.FC = () => {
    const giro3d = new URLSearchParams(location.search).get('giro3d');
    if (giro3d) return <ProvaDoGiro3D url={giro3d} />;
    return <ProvaDaFachada />;
};

const ProvaDaFachada: React.FC = () => {
    const [dados, setDados] = React.useState<Dados | null>(null);
    const [erro, setErro] = React.useState<string | null>(null);
    React.useEffect(() => {
        const url = new URLSearchParams(location.search).get('dados');
        if (!url) { setErro('Falta ?dados=<url do JSON>.'); return; }
        fetch(url).then(r => r.json()).then(setDados).catch(e => setErro(String(e)));
    }, []);
    if (erro) return <p style={{ color: '#fff', padding: 24 }}>{erro}</p>;
    if (!dados) return null;
    const pagina = lerPaginaDeVenda(dados.pagina);
    if (!pagina) return <p style={{ color: '#fff', padding: 24 }}>O formato da página do JSON é desconhecido.</p>;
    return (
        <>
            <CenaDaPaginaDeVenda pagina={pagina} unidades={dados.unidades} plantas={dados.plantas} nomeDoEmpreendimento={dados.nome} />
            <section style={{ minHeight: '60vh', display: 'grid', placeItems: 'center', color: '#f5efe4', fontFamily: 'Georgia, serif', fontSize: '2rem' }}>
                Depois da cena
            </section>
        </>
    );
};

createRoot(document.getElementById('raiz')!).render(<Prova />);
