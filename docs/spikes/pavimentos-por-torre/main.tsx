/**
 * Harness do painel Pavimentos agrupado por torre (14/12/2026) — docs/planos/2026-12-14-painel-pavimentos-por-torre.md.
 * Monta o `PainelPavimentos` REAL, na largura do painel lateral (307 px), com dados sintéticos: duas torres de três
 * pavimentos ligadas aos andares, uma garagem das duas e um pavimento de teste sem ligação. À esquerda a planta
 * (com o bloco de ambientes do ativo), à direita as vistas (caixas). Serve para o print — jsdom não mostra layout.
 */
import '../../../index.css';
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AlertTriangle, LayoutGrid } from 'lucide-react';
import PainelPavimentos from '../../../components/blueprint/PainelPavimentos';
import { ConfirmProvider } from '../../../components/ui/confirm';
import { emptyModel, type BlueprintModel, type Level } from '../../../utils/blueprintKernel';
import { situacaoDoPavimento, situacoesDosPavimentos, type TorreDosVinculos } from '../../../utils/blueprintAndaresNaPlanta';

const nivel = (id: string, name: string, elevationMm: number, defaultHeightMm = 3000): Level =>
  ({ id, uid: `uid-${id}`, name, elevationMm, defaultHeightMm }) as Level;
const NIVEIS = [
  nivel('A3', 'Torre A · Pavimento 3', 8700), nivel('B3', 'Torre B · Pavimento 3', 8700),
  nivel('A2', 'Torre A · Pavimento 2', 5700), nivel('B2', 'Torre B · Pavimento 2', 5700),
  nivel('X', 'Pavimento 1', 5600, 2800),
  nivel('A1', 'Torre A · Pavimento 1', 2700), nivel('B1', 'Torre B · Pavimento 1', 2700),
  nivel('G', 'Garagem', 0, 2700),
];
const modelo: BlueprintModel = { ...emptyModel(), levels: NIVEIS };
const ANDARES = [0, 1, 2, 3].map((n) => ({ numero: n, nome: n === 0 ? 'Garagem' : `Pavimento ${n}` }));
const TORRES: TorreDosVinculos[] = [
  { torreId: 'A', nome: 'Torre A', andaresDoCadastro: ANDARES, vinculos: new Map([[0, 'uid-G'], [1, 'uid-A1'], [2, 'uid-A2'], [3, 'uid-A3']]), ambientes: new Set() },
  { torreId: 'B', nome: 'Torre B', andaresDoCadastro: ANDARES, vinculos: new Map([[0, 'uid-G'], [1, 'uid-B1'], [2, 'uid-B2'], [3, 'uid-B3']]), ambientes: new Set() },
];
const situacoes = situacoesDosPavimentos(TORRES);
const CONTAGEM: Record<string, number> = { A1: 12, A2: 12, A3: 12, B1: 11, B2: 11, B3: 11, G: 4, X: 0 };

/** O bloco do ativo como o editor o monta: aviso âmbar, resumo e o botão da tela. */
const doAtivo = (
  <div className="space-y-1.5">
    <div className="rounded-md border border-amber-200 bg-amber-50 px-2 py-2">
      <p className="text-xs text-amber-800"><strong>3 ponta(s) solta(s).</strong> Enquanto houver ponta sem encontro, o contorno não fecha e o ambiente não aparece.</p>
      <button type="button" className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-amber-400 bg-white px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100">
        <AlertTriangle className="h-3.5 w-3.5" /> Conectar automaticamente
      </button>
    </div>
    <div className="py-0.5 text-xs text-slate-600">12 ambiente(s) · <strong className="font-medium text-slate-700">412,35 m²</strong> úteis · <strong className="font-medium text-slate-700">468,90 m²</strong> construídos</div>
    <div className="pb-0.5">
      <button type="button" className="inline-flex h-9 items-center gap-1.5 rounded-[6px] border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-50">
        <LayoutGrid className="h-4 w-4" aria-hidden="true" /> Abrir tela Ambientes
      </button>
    </div>
  </div>
);

function Painel({ modoVista }: { modoVista: boolean }) {
  const [ativo, setAtivo] = useState('A1');
  const [visiveis, setVisiveis] = useState(NIVEIS.map((l) => l.id));
  return (
    <div style={{ width: 307 }} className="rounded-lg border border-slate-200 bg-white py-2" data-painel={modoVista ? 'vista' : 'planta'}>
      <p className="px-3 pb-1 text-sm font-semibold text-slate-800">Pavimentos <span className="text-xs font-normal text-slate-500">{NIVEIS.length}</span></p>
      <PainelPavimentos
        model={modelo}
        modoVista={modoVista}
        nivelAtivoId={ativo}
        onEscolherAtivo={setAtivo}
        niveisVisiveis={visiveis}
        onNiveisVisiveis={setVisiveis}
        run={() => []}
        adicionando={false}
        onAdicionando={() => {}}
        torres={{ situacaoDe: (uid) => situacaoDoPavimento(situacoes, uid), onLigar: () => {}, motivoSemLigar: null }}
        ambientes={{ contagemDe: (id) => CONTAGEM[id] ?? 0, doAtivo, avisosDoAtivo: 3, onAbrir: setAtivo }}
      />
    </div>
  );
}

createRoot(document.getElementById('raiz')!).render(
  <ConfirmProvider>
    <div className="flex items-start gap-6 p-4">
      <Painel modoVista={false} />
      <Painel modoVista />
    </div>
  </ConfirmProvider>,
);
