/**
 * GAVETA "GERAR ESCADA" — F3 do plano `docs/planos/2026-12-16-gerador-de-escadas.md` (16/12/2026).
 *
 * Recebe a caixa livre (dois cantos no canvas, ou o ambiente retangular do duplo clique) e mostra as escadas que cabem
 * nela, na ordem do gerador (`gerarEscadas`: conforme primeiro). Cada uma: a prévia em planta — a caixa tracejada, o
 * contorno, os degraus e o PONTO DE PARTIDA, que é o que distingue as variantes de mesma forma — e uma linha de
 * medidas. Aplicar entrega UM lote ao editor: o `AddEscada` do candidato, os corrimãos dos lances e o guarda-corpo
 * do furo nos lados abertos do pavimento de cima (`protecoesDaEscada`, F4a), para um Ctrl+Z desfazer tudo.
 *
 * O gerador leva ~1 s numa caixa de prédio: roda DEPOIS de a gaveta abrir ("Procurando…"), nunca no clique.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { applyCommand, degrausDaEscada, medirEscada, PROTECOES_DE_ESCADA, type BlueprintModel, type Command, type ObjectId, type Point, type ProtecaoDaEscada } from '../../utils/blueprintKernel';
import { gerarEscadas, type AreaDaEscada, type CandidatoDeEscada, type ResultadoDoGerador } from '../../utils/blueprintGeradorDeEscada';
import { HIPOTESES_DE_GUARDA_CORPO_PADRAO, protecoesDaEscada, type HipotesesDeGuardaCorpo } from '../../utils/blueprintGuardaCorpo';
import { fraseDoResultado, type Regra } from '../../utils/blueprintRegras';
import { ROTULO_DA_PROTECAO } from '../../utils/blueprintSaidasIncendio';
import { Sheet, SheetHeader, SheetPanel, SheetTitle } from '../ui/sheet';

interface Props {
  model: BlueprintModel;
  levelId: ObjectId;
  area: AreaDaEscada;
  /** A caixa é um ambiente: piso livre na partida e na chegada, dentro dela (`PedidoDeEscada.comAcesso`). */
  comAcesso?: boolean;
  /** "Caixa 2,40 × 3,57 m" ou o nome do ambiente. */
  titulo: string;
  /** Semente + regras da organização (as da tela Legislação). Ausente = só a semente. */
  regras?: readonly Regra[];
  hipotesesDeGuardaCorpo?: HipotesesDeGuardaCorpo;
  onAplicar: (comandos: Command[]) => void;
  onFechar: () => void;
}

const metros = (mm: number) => (mm / 1000).toFixed(2).replace('.', ',');
const cm = (mm: number) => (Math.round(mm) / 10).toFixed(1).replace('.', ',').replace(',0', '');

/** Os 4 cantos da caixa no desenho. */
function cantosDaArea(a: AreaDaEscada): Point[] {
  const r = (a.anguloGraus * Math.PI) / 180;
  const ux = { x: Math.cos(r), y: Math.sin(r) };
  const uy = { x: -Math.sin(r), y: Math.cos(r) };
  return [
    [0, 0],
    [a.comprimentoMm, 0],
    [a.comprimentoMm, a.larguraMm],
    [0, a.larguraMm],
  ].map(([X, Y]) => ({ x: a.origem.x + X * ux.x + Y * uy.x, y: a.origem.y + X * ux.y + Y * uy.y }));
}

/** A planta do candidato: com y para cima, como o canvas. */
function PlantaDoCandidato({ model, area, candidato, nome }: { model: BlueprintModel; area: AreaDaEscada; candidato: CandidatoDeEscada; nome: string }) {
  const desenho = useMemo(() => {
    try {
      const m = applyCommand(model, candidato.comando).model;
      const e = m.stairs[m.stairs.length - 1];
      return { contorno: medirEscada(m, e).contorno, degraus: degrausDaEscada(m, e), partida: e.pontos[0] };
    } catch {
      return null;
    }
  }, [model, candidato]);
  const caixa = cantosDaArea(area);
  const xs = caixa.map((p) => p.x);
  const ys = caixa.map((p) => -p.y);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const w = Math.max(...xs) - x0;
  const h = Math.max(...ys) - y0;
  const folga = Math.max(w, h) * 0.06;
  const traco = Math.max(w, h) / 250;
  const pts = (ps: Point[]) => ps.map((p) => `${p.x},${-p.y}`).join(' ');
  return (
    <svg role="img" aria-label={`Planta de ${nome}`} viewBox={`${x0 - folga} ${y0 - folga} ${w + 2 * folga} ${h + 2 * folga}`} className="h-24 w-24 shrink-0">
      <polygon points={pts(caixa)} fill="none" stroke="#94a3b8" strokeWidth={traco} strokeDasharray={`${traco * 4} ${traco * 3}`} />
      {desenho && (
        <>
          <polygon points={pts(desenho.contorno)} fill="#ffffff" stroke="#0f172a" strokeWidth={traco * 1.5} />
          {desenho.degraus.map((d) => (
            <line key={d.indice} x1={d.a.x} y1={-d.a.y} x2={d.b.x} y2={-d.b.y} stroke="#0f172a" strokeWidth={traco * 0.8} />
          ))}
          <circle cx={desenho.partida.x} cy={-desenho.partida.y} r={traco * 5} fill="#2563eb" />
        </>
      )}
    </svg>
  );
}

const NOME_DA_FORMA: Record<CandidatoDeEscada['forma'], string> = { RETA: 'Reta', L: 'Em L', U: 'Em U' };

function LinhaDoCandidato({ model, area, candidato, indice, onAplicar }: { model: BlueprintModel; area: AreaDaEscada; candidato: CandidatoDeEscada; indice: number; onAplicar: () => void }) {
  const c = candidato;
  const nome = `${NOME_DA_FORMA[c.forma]} ${indice + 1}`;
  const lances = c.lances.length > 1 ? `${c.lances.length} lances (${c.lances.join(' + ')})` : '1 lance';
  const patamares = c.patamares === 0 ? '' : ` · ${c.patamares} patamar${c.patamares > 1 ? 'es' : ''}`;
  return (
    <li className="flex items-center gap-3 rounded-md border border-gray-200 bg-white p-2">
      <PlantaDoCandidato model={model} area={area} candidato={c} nome={nome} />
      <div className="min-w-0 flex-1 text-sm">
        <div className="font-medium text-gray-900">
          {NOME_DA_FORMA[c.forma]} · {lances}
          {patamares}
        </div>
        <div className="text-gray-700">
          {c.espelhos} espelhos de {cm(c.espelhoMm)} cm · piso {cm(c.pisoMm)} cm · 2E+P {cm(c.blondelMm)} cm · largura {metros(c.larguraMm)} m · ocupa {metros(c.ocupacao.comprimentoMm)} × {metros(c.ocupacao.larguraMm)} m
        </div>
        {c.conforme ? (
          <div className="text-emerald-700">Atende às regras</div>
        ) : (
          c.avisos.map((a) => (
            <div key={a.regra.id} className="text-amber-700">
              Aviso: {fraseDoResultado(a)}
            </div>
          ))
        )}
      </div>
      <button type="button" onClick={onAplicar} className="h-9 shrink-0 rounded-md bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700">
        Aplicar
      </button>
    </li>
  );
}

export default function GeradorDeEscada({ model, levelId, area, comAcesso = false, titulo, regras, hipotesesDeGuardaCorpo = HIPOTESES_DE_GUARDA_CORPO_PADRAO, onAplicar, onFechar }: Props) {
  const [protecao, setProtecao] = useState<ProtecaoDaEscada | ''>('');
  const [resultado, setResultado] = useState<ResultadoDoGerador | null>(null);

  useEffect(() => {
    setResultado(null);
    // Depois de pintar a gaveta: o gerador é síncrono e leva ~1 s numa caixa de prédio.
    const t = setTimeout(() => setResultado(gerarEscadas(model, { levelId, area, comAcesso, ...(protecao ? { protecao } : {}), ...(regras ? { regras } : {}) })), 0);
    return () => clearTimeout(t);
  }, [model, levelId, area, comAcesso, protecao, regras]);

  function aplicar(c: CandidatoDeEscada) {
    // As proteções saem da escada JÁ no modelo (os lances e patamares do kernel, o furo no pavimento de cima): a mesma
    // função da casa automática e do prédio (`protecoesDaEscada`, F4a).
    const m = applyCommand(model, c.comando).model;
    const nova = m.stairs[m.stairs.length - 1];
    onAplicar([c.comando, ...protecoesDaEscada(m, nova.id, hipotesesDeGuardaCorpo)]);
  }

  return (
    <Sheet open onClose={onFechar} size="lg">
      <SheetHeader onClose={onFechar}>
        <SheetTitle>Gerar escada · {titulo}</SheetTitle>
      </SheetHeader>
      <SheetPanel className="space-y-3 px-6 py-4">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label className="flex items-center gap-2">
            <span className="text-gray-700">Proteção</span>
            <select value={protecao} onChange={(e) => setProtecao(e.target.value as ProtecaoDaEscada | '')} className="h-9 rounded-md border border-gray-300 bg-white px-2 text-sm text-gray-900">
              <option value="">Escada comum</option>
              {PROTECOES_DE_ESCADA.map((p) => (
                <option key={p} value={p}>
                  {ROTULO_DA_PROTECAO[p]}
                </option>
              ))}
            </select>
          </label>
          {resultado && resultado.alturaMm > 0 && <span className="text-gray-700">Altura entre pisos acabados {metros(resultado.alturaMm)} m</span>}
        </div>
        {!resultado ? (
          <p className="text-sm text-gray-700">Procurando escadas que caibam…</p>
        ) : resultado.candidatos.length === 0 ? (
          <p className="text-sm text-amber-700">{resultado.faltando}</p>
        ) : (
          <ul className="space-y-2">
            {resultado.candidatos.map((c, i) => (
              <LinhaDoCandidato key={i} model={model} area={area} candidato={c} indice={i} onAplicar={() => aplicar(c)} />
            ))}
          </ul>
        )}
      </SheetPanel>
    </Sheet>
  );
}
