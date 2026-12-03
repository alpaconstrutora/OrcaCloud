import React, { useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import Button from './ui/Button';
import { bundleNovoNoAr, recarregarNaVersaoNova } from '../lib/versaoNoAr';
import { criarChecagemEspacada } from '../lib/checagemEspacada';

/** Quando perguntar ao servidor: logo depois de abrir, de tempos em tempos e ao voltar para a aba. */
const PRIMEIRA_CHECAGEM_MS = 15 * 1000;
const INTERVALO_MS = 10 * 60 * 1000;
const INTERVALO_MINIMO_MS = 5 * 60 * 1000;
const DISPENSADO_KEY = 'orca_versao_nova_dispensada';

/**
 * Aviso "nova versão no ar — recarregar" (ver `lib/versaoNoAr.ts`).
 *
 * Não recarrega sozinho: a pessoa pode estar no meio de uma planta, de um
 * formulário. "Depois" vale só para AQUELA versão — a próxima avisa de novo.
 */
export const AvisoVersaoNova: React.FC = () => {
  const [novo, setNovo] = useState<string | null>(null);
  const [recarregando, setRecarregando] = useState(false);

  useEffect(() => {
    let vivo = true;
    // Aba escondida não pergunta; trocar de aba não pergunta de novo antes de
    // INTERVALO_MINIMO_MS (ver lib/checagemEspacada.ts).
    const checar = criarChecagemEspacada(async () => {
      const b = await bundleNovoNoAr();
      if (vivo && b && sessionStorage.getItem(DISPENSADO_KEY) !== b) setNovo(b);
    }, INTERVALO_MINIMO_MS);
    const primeira = window.setTimeout(checar, PRIMEIRA_CHECAGEM_MS);
    const periodica = window.setInterval(checar, INTERVALO_MS);
    document.addEventListener('visibilitychange', checar);
    return () => {
      vivo = false;
      window.clearTimeout(primeira);
      window.clearInterval(periodica);
      document.removeEventListener('visibilitychange', checar);
    };
  }, []);

  if (!novo) return null;

  const depois = () => {
    sessionStorage.setItem(DISPENSADO_KEY, novo);
    setNovo(null);
  };

  return (
    <div
      role="status"
      data-testid="aviso-versao-nova"
      className="fixed bottom-4 left-4 right-4 z-[9998] flex items-start gap-3 rounded-lg border border-blue-200 bg-white p-4 shadow-lg md:left-auto md:w-96"
    >
      <RefreshCw className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold text-slate-900">Nova versão do Opura no ar</p>
        <p className="mt-0.5 text-xs text-slate-600">
          Esta aba ainda usa a versão anterior. Salve o que estiver editando e recarregue para usar as correções novas.
        </p>
        <div className="mt-3 flex gap-2">
          <Button
            size="sm"
            disabled={recarregando}
            title={recarregando ? 'Recarregando…' : undefined}
            onClick={() => {
              setRecarregando(true);
              void recarregarNaVersaoNova();
            }}
          >
            Recarregar
          </Button>
          <Button size="sm" variant="ghost" onClick={depois}>
            Depois
          </Button>
        </div>
      </div>
      <button
        type="button"
        onClick={depois}
        aria-label="Dispensar aviso de nova versão"
        className="shrink-0 rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
};

export default AvisoVersaoNova;
