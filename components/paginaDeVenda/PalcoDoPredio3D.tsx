import React, { Suspense } from 'react';
import type { CenaDoEspelho } from '../../utils/espelhoDeVendas3d';
import { cenaPelaSituacao, PALETA_DA_PAGINA } from '../../utils/paginaDeVenda/giro3d';
import { webglDisponivel } from '../espelho3d/webglDisponivel';
import { LUZES_DO_DIA } from '../../utils/espelhoDeVendas3dLuz';
import type { PalcoDoGiroProps } from './PredioQueGira';

const Cena = React.lazy(() => import('../espelho3d/Espelho3DCena'));

/** O desenho falhou depois de montado (WebGL perdido): o aviso assume, a lista do painel continua servindo. */
class SeFalhar extends React.Component<{ onFalha: () => void; children: React.ReactNode }, { falhou: boolean }> {
    state = { falhou: false };
    static getDerivedStateFromError() { return { falhou: true }; }
    componentDidCatch() { this.props.onFalha(); }
    render() { return this.state.falhou ? null : this.props.children; }
}

/**
 * Palco 3D do "Prédio que gira" (docs/planos/2026-12-17-predio-que-gira.md, P0): o prédio do Espelho de Vendas,
 * pintado pela situação da página, à noite (combina com a página escura), girando sozinho até o primeiro toque. Sem WebGL, um aviso — a lista do painel
 * continua sendo o caminho.
 */
export const PalcoDoPredio3D: React.FC<PalcoDoGiroProps & { cena: CenaDoEspelho }> = ({ cena, unidades, selecionada, foraDoFiltro, onSelecionar }) => {
    const [desenha, setDesenha] = React.useState(webglDisponivel);
    const pintada = React.useMemo(() => cenaPelaSituacao(cena, unidades), [cena, unidades]);
    if (!desenha) {
        return <p className="pg-palco-aviso" role="status">Este aparelho não desenha o prédio em 3D. Escolha a unidade na lista.</p>;
    }
    return (
        <>
            <SeFalhar onFalha={() => setDesenha(false)}>
                <Suspense fallback={<p className="pg-palco-aviso">Carregando o prédio…</p>}>
                    <Cena cena={pintada} paleta={PALETA_DA_PAGINA} destaque={null} selecionada={selecionada}
                        onSelecionar={onSelecionar} foraDoFiltro={foraDoFiltro} girarSozinho luz={LUZES_DO_DIA.noite} />
                </Suspense>
            </SeFalhar>
            <p className="pg-dica" aria-hidden="true">Arraste para girar · toque numa unidade</p>
        </>
    );
};

export default PalcoDoPredio3D;
