/**
 * O CABEÇALHO DAS TELAS DA PLANTA INTELIGENTE (Ambientes, Quadro, Elétrica…): voltar, trilha, título — e a AJUDA.
 *
 * 15/12/2026, regra do usuário com print da tela Ambientes: *"Metade da tela ocupada com menus, botões, texto. Isso é
 * um péssimo exemplo de UX, pare com essa prática"* · *"retire o texto de baixo do título e coloque em um menu ajuda"*
 * · *"o usuário que entendeu uma vez não precisa ter que ler o mesmo texto pela vida toda"*. O texto explicativo de
 * cada tela não é mais impresso sob o título: mora no botão Ajuda (?) ao lado dele, e só aparece quando pedido.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ChevronRight, HelpCircle } from 'lucide-react';

export interface CabecalhoDaTelaProps {
  titulo: string;
  /** O texto explicativo da tela — só no popover da Ajuda. */
  ajuda: string;
  icone: React.ElementType;
  /** A seção da Planta na trilha ("Analisar", "Elétrica"…). */
  secao?: string;
  nomeDoEstudo: string;
  /** Voltar ao editor (sem `voltar`). */
  onVoltar: () => void;
  /** Tela aberta a partir de OUTRA tela: a seta e a trilha levam de volta a ela. */
  voltar?: { rotulo: string; onClick: () => void };
}

export default function CabecalhoDaTela({ titulo, ajuda, icone: Icone, secao = 'Elétrica', nomeDoEstudo, onVoltar, voltar }: CabecalhoDaTelaProps) {
  const [ajudaAberta, setAjudaAberta] = useState(false);
  const caixaRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ajudaAberta) return;
    const fora = (e: MouseEvent) => {
      if (caixaRef.current && !caixaRef.current.contains(e.target as Node)) setAjudaAberta(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAjudaAberta(false);
    };
    document.addEventListener('mousedown', fora);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', fora);
      document.removeEventListener('keydown', esc);
    };
  }, [ajudaAberta]);

  return (
    <div className="flex items-center gap-4">
      <button
        type="button"
        onClick={voltar?.onClick ?? onVoltar}
        className="p-2.5 bg-white border border-gray-200 rounded-[6px] text-gray-500 hover:text-blue-600 hover:border-blue-200 transition-all shadow-sm active:scale-95 group"
        title={voltar ? `Voltar a ${voltar.rotulo}` : 'Voltar ao editor'}
        aria-label={voltar ? `Voltar a ${voltar.rotulo}` : 'Voltar ao editor'}
      >
        <ArrowLeft className="w-4 h-4 group-hover:-translate-x-1 transition-transform" />
      </button>
      <div className="min-w-0">
        <div className="flex items-center gap-2 mb-1">
          {voltar ? (
            <nav aria-label="Trilha de navegação" className="flex items-center gap-1.5 text-xs font-medium">
              <button type="button" onClick={voltar.onClick} className="text-blue-600 hover:underline">
                {voltar.rotulo}
              </button>
              <ChevronRight className="w-3.5 h-3.5 text-gray-400" aria-hidden="true" />
              <span className="text-gray-600" aria-current="page">
                {titulo}
              </span>
              <span className="w-1 h-1 bg-gray-300 rounded-full ml-1" aria-hidden="true" />
              <span className="text-gray-500">{nomeDoEstudo} · Planta Inteligente</span>
            </nav>
          ) : (
            <>
              <span className="text-xs font-medium text-blue-600">{nomeDoEstudo}</span>
              <span className="w-1 h-1 bg-gray-300 rounded-full" />
              <span className="text-xs font-medium text-gray-500">Planta Inteligente · {secao}</span>
            </>
          )}
        </div>
        <div ref={caixaRef} className="relative flex items-center gap-2">
          <h1 className="flex items-center gap-2 text-2xl font-black text-gray-900 tracking-tight">
            <Icone className="h-6 w-6 text-blue-700" />
            {titulo}
          </h1>
          <button
            type="button"
            onClick={() => setAjudaAberta((v) => !v)}
            aria-label="Ajuda desta tela"
            aria-expanded={ajudaAberta}
            title="Ajuda desta tela"
            className="flex h-8 w-8 items-center justify-center rounded-[6px] text-gray-500 hover:bg-gray-100 hover:text-blue-600 aria-expanded:bg-gray-100 aria-expanded:text-blue-600"
          >
            <HelpCircle className="h-5 w-5" aria-hidden="true" />
          </button>
          {ajudaAberta && (
            <div role="note" aria-label={`Ajuda: ${titulo}`} className="absolute left-0 top-full z-[70] mt-2 w-[min(36rem,calc(100vw-2rem))] rounded-[10px] border border-gray-200 bg-white p-4 text-sm leading-relaxed text-gray-700 shadow-lg">
              {ajuda}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
