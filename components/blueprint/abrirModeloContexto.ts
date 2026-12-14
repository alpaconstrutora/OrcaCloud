/**
 * "EDITAR MODELO" (14/12/2026, `docs/planos/2026-12-14-aba-gerenciar-e-editar-modelo.md`) — o "Editar tipo" do Revit.
 *
 * Um abridor só, fornecido pelo editor da planta: abre Gerenciar › Modelos na família do modelo, com o editor dele
 * aberto. Os painéis que têm seletor de modelo (parede, piso, forro, revestimento, estrutura, cobertura, escada,
 * guarda-corpo, muro, vaga, móvel) o consomem por contexto em vez de cada um receber uma prop a mais. Editar continua
 * num lugar só (a tela Modelos, §18.1 do guia); o botão é atalho. Sem provedor (painel fora do editor), o botão não
 * aparece.
 */
import { createContext, useContext } from 'react';
import type { FamiliaDeTipo } from '../../utils/blueprintTipos';

export type AbrirModelo = (familia: FamiliaDeTipo, nome: string) => void;

export const AbrirModeloContexto = createContext<AbrirModelo | null>(null);

export function useAbrirModelo(): AbrirModelo | null {
  return useContext(AbrirModeloContexto);
}
