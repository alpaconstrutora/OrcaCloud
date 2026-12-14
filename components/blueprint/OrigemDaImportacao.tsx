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
import React, { useState } from 'react';
import type { BlueprintModel, Command } from '../../utils/blueprintKernel';
import { ancoragemPadrao, comandoDeDefinirOrigem, type AncoragemIfc } from '../../utils/ancoragemImportacao';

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
