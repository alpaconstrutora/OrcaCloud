import React from 'react';
import { CheckCircle2 } from 'lucide-react';
import { MOTIVO_AGUARDANDO_RETIDO } from '../../lib/recebimento';

/**
 * "Receber" do cabeçalho do detalhe do pedido (computador). Quem decide se ele aparece é a tela
 * (`podeReceber`, comprador); aqui só o caso do retido: sem saldo e com material retido sem decisão
 * (`aguardandoDecisaoDoRetido`, a mesma regra do celular), fica desligado e diz o motivo no
 * invólucro — botão desligado não dispara `title` em todo navegador.
 */
const BotaoReceberPedido: React.FC<{ aguardaRetido: boolean; onReceber: () => void }> = ({ aguardaRetido, onReceber }) => (
    <span className="inline-flex" title={aguardaRetido ? MOTIVO_AGUARDANDO_RETIDO : undefined}>
        <button
            type="button"
            onClick={onReceber}
            disabled={aguardaRetido}
            className="flex items-center gap-1.5 h-9 px-3.5 bg-emerald-600 text-white rounded-[6px] text-[13px] font-medium enabled:hover:bg-emerald-700 transition-all enabled:active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed"
        >
            <CheckCircle2 className="w-[15px] h-[15px]" />
            Receber
        </button>
    </span>
);

export default BotaoReceberPedido;
