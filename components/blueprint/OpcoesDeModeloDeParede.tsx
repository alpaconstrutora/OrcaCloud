import React from 'react';
import type { TipoDeElemento } from '../../services/blueprintElementTypeService';
import { somaDasCamadas } from '../../utils/blueprintKernel';
import { camadasDoModelo } from '../../utils/blueprintModelosDeComposicao';

/** O nome do grupo de um modelo (variações), ou null. */
function grupoDoModelo(t: TipoDeElemento): string | null {
  const g = 'grupo' in t.propriedades ? t.propriedades.grupo : undefined;
  return typeof g === 'string' && g.trim() ? g.trim() : null;
}

/** As opções de modelo de parede com a espessura, agrupadas pelas variações — para dentro de um `<select>`. */
export default function OpcoesDeModeloDeParede({ modelos }: { modelos: readonly TipoDeElemento[] }) {
  const grupos = new Map<string, TipoDeElemento[]>();
  const soltos: TipoDeElemento[] = [];
  for (const t of modelos) {
    const g = grupoDoModelo(t);
    if (g) grupos.set(g, [...(grupos.get(g) ?? []), t]);
    else soltos.push(t);
  }
  const opcao = (t: TipoDeElemento) => (
    <option key={t.id} value={t.nome}>
      {t.nome} ({somaDasCamadas(camadasDoModelo(t.propriedades))} mm)
    </option>
  );
  return (
    <>
      {soltos.map(opcao)}
      {[...grupos].map(([g, lista]) => (
        <optgroup key={g} label={g}>
          {lista.map(opcao)}
        </optgroup>
      ))}
    </>
  );
}
