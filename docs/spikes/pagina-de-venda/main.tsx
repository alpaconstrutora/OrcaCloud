/**
 * Harness da página de venda "Fachada que acende" (ver vite.prova.config.ts). Lê `?dados=<url do JSON>` e monta a cena
 * do app exatamente como os links públicos vão montar: a página passa pela leitura tolerante antes de chegar à cena.
 */
import React from 'react';
import { createRoot } from 'react-dom/client';
import FachadaQueAcende from '../../../components/paginaDeVenda/FachadaQueAcende';
import {
    paginaDeVendaDoEmpreendimento, type PlantaDaPagina, type UnidadeDaPagina,
} from '../../../utils/paginaDeVenda/fachadaQueAcende';

interface Dados { nome: string; pagina: unknown; unidades: UnidadeDaPagina[]; plantas: PlantaDaPagina[] }

const Prova: React.FC = () => {
    const [dados, setDados] = React.useState<Dados | null>(null);
    const [erro, setErro] = React.useState<string | null>(null);
    React.useEffect(() => {
        const url = new URLSearchParams(location.search).get('dados');
        if (!url) { setErro('Falta ?dados=<url do JSON>.'); return; }
        fetch(url).then(r => r.json()).then(setDados).catch(e => setErro(String(e)));
    }, []);
    if (erro) return <p style={{ color: '#fff', padding: 24 }}>{erro}</p>;
    if (!dados) return null;
    const pagina = paginaDeVendaDoEmpreendimento(dados.pagina);
    if (!pagina) return <p style={{ color: '#fff', padding: 24 }}>A página do JSON não é do formato FACHADA_QUE_ACENDE.</p>;
    return (
        <>
            <FachadaQueAcende pagina={pagina} unidades={dados.unidades} plantas={dados.plantas} nomeDoEmpreendimento={dados.nome} />
            <section style={{ minHeight: '60vh', display: 'grid', placeItems: 'center', color: '#f5efe4', fontFamily: 'Georgia, serif', fontSize: '2rem' }}>
                Depois da cena
            </section>
        </>
    );
};

createRoot(document.getElementById('raiz')!).render(<Prova />);
