/**
 * O PONTO DE ORIGEM NAS IMPORTAÇÕES (L3, 14/12/2026) — o que DXF/DWG, IFC e Collada têm em comum na "Posição".
 *
 * Pedido do usuário: *"implementar uma forma de inserir um ponto de origem ou um ponto que o usuário escolher para que
 * uma importação caia na mesma coordenada que a outra"*. Com a origem do projeto gravada, a posição nasce "Ponto de
 * origem do projeto" e o arquivo do mesmo sistema cai em cima do anterior. Sem origem, a primeira importação a define
 * (caixinha marcada): o ponto do arquivo que foi para (0, 0) vira a origem.
 *
 * Cada painel continua com o seu `<select>` (estilos e opções próprios); daqui vêm o estado, a opção nova e a caixinha.
 * Plano: `docs/planos/2026-12-14-lote-topografia-e-origem.md` (fase L3).
 */
import React, { useRef, useState } from 'react';
import { Crosshair } from 'lucide-react';
import type { BlueprintModel, Command } from '../../utils/blueprintKernel';
import { ancoragemPadrao, comandoDeDefinirOrigem, type AncoragemIfc, type ParDePontos } from '../../utils/ancoragemImportacao';

export function useOrigemDaImportacao(model: BlueprintModel, semOrigem: AncoragemIfc) {
  const origem = model.origemDoProjeto?.noArquivo ?? null;
  const [ancoragem, setAncoragem] = useState<AncoragemIfc>(() => ancoragemPadrao(model, semOrigem));
  const [definirOrigem, setDefinirOrigem] = useState(true);
  return {
    ancoragem,
    setAncoragem,
    /** Em m, no sistema do arquivo; `null` = o projeto ainda não tem. */
    origem: origem ? { xM: origem.xM, yM: origem.yM } : null,
    definirOrigem: !origem && definirOrigem,
    setDefinirOrigem,
    /** O comando a acrescentar ao lote da importação, quando ela define a origem; senão nenhum. */
    comandosDaOrigem(desloc: { dx: number; dy: number }, definidaPor: string): Command[] {
      return !origem && definirOrigem ? [comandoDeDefinirOrigem(model, desloc, definidaPor)] : [];
    },
  };
}

/** A opção do `<select>` da Posição. Sem origem gravada, desligada dizendo por quê. */
export function OpcaoPontoDeOrigem({ temOrigem }: { temOrigem: boolean }) {
  return (
    <option value="PONTO_DE_ORIGEM" disabled={!temOrigem}>
      Ponto de origem do projeto{temOrigem ? '' : ' (ainda não definido)'}
    </option>
  );
}

/**
 * Abaixo do `<select>`: sem origem, a caixinha "Esta importação define o ponto de origem do projeto"; com origem e a
 * posição nela, qual ponto do arquivo vai para o zero.
 */
export function DefinirOrigemDoProjeto({ o }: { o: ReturnType<typeof useOrigemDaImportacao> }) {
  if (o.origem) {
    if (o.ancoragem !== 'PONTO_DE_ORIGEM') return null;
    const m = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
    return (
      <p className="mt-0.5 text-[10px] text-slate-600" data-testid="origem-do-projeto-na-importacao">
        O ponto ({m(o.origem.xM)}; {m(o.origem.yM)}) m do arquivo vai para o zero do desenho.
      </p>
    );
  }
  return (
    <label className="mt-1 flex items-start gap-1.5 text-[11px] text-slate-700" data-testid="definir-origem-do-projeto">
      <input type="checkbox" checked={o.definirOrigem} onChange={(e) => o.setDefinirOrigem(e.target.checked)} className="mt-0.5 h-3.5 w-3.5" />
      <span>
        Esta importação define o ponto de origem do projeto — as próximas, do mesmo sistema de coordenadas, caem na mesma
        posição
      </span>
    </label>
  );
}

/** A opção "Por um ponto" do `<select>` da Posição (L3b) — só no DXF, que tem a prévia para apontar. */
export function OpcaoPorUmPonto() {
  return <option value="POR_UM_PONTO">Por um ponto (um canto do arquivo sobre um do desenho)</option>;
}

const emM = (mm: number) => (mm / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 3 });

/**
 * "POR UM PONTO" (L3b, 14/12/2026): para arquivos de sistemas diferentes (o DWG do arquiteto × a UTM do topógrafo), que
 * a origem do projeto não alinha. Um canto do arquivo — apontado na prévia, que fica encostada na origem enquanto falta
 * um dos pontos — e o canto do desenho onde ele deve cair, apontado com o ímã. Ou os dois digitados, em metros.
 */
export function AlinharPorUmPonto({
  par,
  onPar,
  pontoArmado = null,
  onArmarPonto,
  aviso = null,
}: {
  par: ParDePontos;
  onPar: (par: ParDePontos) => void;
  pontoArmado?: 'ARQUIVO' | 'DESENHO' | null;
  onArmarPonto?: (qual: 'ARQUIVO' | 'DESENHO') => void;
  aviso?: string | null;
}) {
  return (
    <div className="mt-1.5 space-y-1.5 rounded-md border border-slate-200 bg-slate-50 p-2" data-testid="por-um-ponto">
      <PontoDoPar
        rotulo="Ponto do arquivo"
        valor={par.noArquivo}
        onMudar={(p) => onPar({ ...par, noArquivo: p })}
        armado={pontoArmado === 'ARQUIVO'}
        onArmar={onArmarPonto ? () => onArmarPonto('ARQUIVO') : undefined}
        textoDoBotao="Apontar na prévia"
        textoArmado="Clique num canto da prévia…"
      />
      <PontoDoPar
        rotulo="Ponto no desenho"
        valor={par.noDesenho}
        onMudar={(p) => onPar({ ...par, noDesenho: p })}
        armado={pontoArmado === 'DESENHO'}
        onArmar={onArmarPonto ? () => onArmarPonto('DESENHO') : undefined}
        textoDoBotao="Apontar no desenho"
        textoArmado="Clique no canto do desenho…"
      />
      {aviso && (
        <p className="text-[10px] text-amber-700" data-testid="aviso-por-um-ponto">
          {aviso}
        </p>
      )}
      <p className="text-[10px] text-slate-600" data-testid="resumo-por-um-ponto">
        {par.noArquivo && par.noDesenho
          ? `O ponto (${emM(par.noArquivo.x)}; ${emM(par.noArquivo.y)}) m do arquivo cai em (${emM(par.noDesenho.x)}; ${emM(par.noDesenho.y)}) m do desenho.`
          : 'Aponte um canto na prévia e o canto do desenho onde ele deve cair — ou digite os dois, em metros. O Importar espera os dois.'}
      </p>
    </div>
  );
}

/**
 * Um ponto do par: X e Y em metros, e o botão que arma o clique. Os campos só gravam com os DOIS preenchidos (ao sair
 * do campo): meio ponto não alinha nada, e gravar o X sozinho apagaria o campo enquanto se digita o Y.
 */
function PontoDoPar({
  rotulo,
  valor,
  onMudar,
  armado,
  onArmar,
  textoDoBotao,
  textoArmado,
}: {
  rotulo: string;
  valor: { x: number; y: number } | null;
  onMudar: (p: { x: number; y: number } | null) => void;
  armado: boolean;
  onArmar?: () => void;
  textoDoBotao: string;
  textoArmado: string;
}) {
  const xRef = useRef<HTMLInputElement>(null);
  const yRef = useRef<HTMLInputElement>(null);
  const gravar = () => {
    const tx = xRef.current?.value.trim() ?? '';
    const ty = yRef.current?.value.trim() ?? '';
    if (tx === '' && ty === '') {
      if (valor) onMudar(null);
      return;
    }
    const x = Number(tx);
    const y = Number(ty);
    if (tx === '' || ty === '' || !Number.isFinite(x) || !Number.isFinite(y)) return;
    const p = { x: Math.round(x * 1000), y: Math.round(y * 1000) };
    if (!valor || valor.x !== p.x || valor.y !== p.y) onMudar(p);
  };
  const campo = 'w-24 rounded-md border border-gray-300 bg-white px-2 py-1 text-right text-xs text-slate-800 enabled:hover:border-gray-400';
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-700">
      <span className="w-28 shrink-0 font-medium">{rotulo}</span>
      {/* O clique novo troca a `key`: os campos renascem com o ponto apontado. */}
      <span key={valor ? `${valor.x};${valor.y}` : '-'} className="flex items-center gap-1">
        <input ref={xRef} type="number" step="any" defaultValue={valor ? valor.x / 1000 : ''} onBlur={gravar} aria-label={`${rotulo}: X (m)`} placeholder="X" className={campo} />
        <input ref={yRef} type="number" step="any" defaultValue={valor ? valor.y / 1000 : ''} onBlur={gravar} aria-label={`${rotulo}: Y (m)`} placeholder="Y" className={campo} />
        <span className="text-slate-500">m</span>
      </span>
      {onArmar && (
        <button
          type="button"
          onClick={onArmar}
          aria-pressed={armado}
          className="inline-flex h-7 items-center gap-1 rounded-[6px] border border-gray-300 bg-white px-2 text-[12px] font-medium text-slate-700 transition-colors hover:bg-slate-50 aria-pressed:border-blue-500 aria-pressed:text-blue-700"
        >
          <Crosshair className="h-3.5 w-3.5" />
          {armado ? textoArmado : textoDoBotao}
        </button>
      )}
    </div>
  );
}
