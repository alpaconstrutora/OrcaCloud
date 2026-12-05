import React from 'react';
import { X } from 'lucide-react';
import { ROTULO_DA_SITUACAO, rotuloDoAndar, type UnidadeDaFachada } from '../../utils/landingFachada';

const m2 = (v: number) => `${v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} m²`;
const reais = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/**
 * LANDING E3 — o cartão da unidade (D10): tipologia, área privativa, andar, situação de hoje e preço de tabela. O
 * preço só de disponível (o servidor já só o manda com "Exibir preço" ligado). Nunca comprador.
 */
const CartaoDaUnidade: React.FC<{ unidade: UnidadeDaFachada; onFechar: () => void }> = ({ unidade, onFechar }) => {
    const detalhes = [
        unidade.tipologia,
        unidade.area_privativa != null ? `${m2(unidade.area_privativa)} privativos` : null,
        unidade.andar != null ? rotuloDoAndar(unidade.andar) : null,
    ].filter(Boolean) as string[];
    const preco = unidade.situacao === 'disponivel' && unidade.preco != null ? unidade.preco : null;
    return (
        <div role="dialog" aria-label={`Unidade ${unidade.nome}`}
            className="relative mt-4 border border-[color:var(--landing-linha)] bg-[color:var(--landing-fundo-2)]/95 p-6 pr-12 sm:absolute sm:bottom-5 sm:left-5 sm:mt-0 sm:max-w-sm sm:backdrop-blur">
            <h3 className="landing-serifa text-2xl">Unidade {unidade.nome}</h3>
            {detalhes.length > 0 && (
                <p className="mt-3 leading-relaxed text-[color:var(--landing-texto-2)]">{detalhes.join(' · ')}</p>
            )}
            <p className="mt-3 text-sm">
                <span data-situacao={unidade.situacao} className="landing-situacao">{ROTULO_DA_SITUACAO[unidade.situacao]}</span>
                {preco != null && <span className="landing-numero ml-3 text-[color:var(--landing-ouro)]">{reais(preco)}</span>}
            </p>
            <button type="button" onClick={onFechar} aria-label="Fechar"
                className="absolute right-2 top-2 flex h-11 w-11 items-center justify-center text-[color:var(--landing-texto-2)] hover:text-[color:var(--landing-texto)]">
                <X className="h-4 w-4" aria-hidden="true" />
            </button>
        </div>
    );
};

export default CartaoDaUnidade;
