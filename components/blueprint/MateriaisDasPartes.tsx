/**
 * BLOCO "MATERIAIS" DOS EDITORES DE MODELO DE MÓVEL, LOUÇA E ESCADA (frente 3c, entrega 2, 11/12/2026).
 *
 * Um `SeletorDeMaterial` por parte do tipo de base. Uma operação, um lugar: o material da parte só se escolhe aqui, no
 * modelo — a peça recebe uma cópia ao aplicar o modelo (ou ao atualizar as peças).
 */
import React from 'react';
import SeletorDeMaterial from './SeletorDeMaterial';
import type { Material } from '../../utils/blueprintMateriais';

interface Props<P extends string> {
  partes: readonly { parte: P; rotulo: string }[];
  atuais: Partial<Record<string, string>> | undefined;
  materiais: readonly Material[];
  onMudar: (proximos: Partial<Record<string, string>>) => void;
  /** O que o orçamento faz com o material (uma linha por parte ou só a aparência). */
  nota: string;
}

export default function MateriaisDasPartes<P extends string>({ partes, atuais, materiais, onMudar, nota }: Props<P>) {
  const mudar = (p: P, codigo: string) => {
    const proximos = { ...(atuais ?? {}) };
    if (codigo) proximos[p] = codigo;
    else delete proximos[p];
    onMudar(proximos);
  };
  return (
    <div className="col-span-2 border-t border-slate-100 pt-3" data-testid="materiais-das-partes">
      <h4 className="text-xs font-semibold text-slate-700">Materiais</h4>
      <ul className="mt-2 flex flex-col gap-1.5">
        {partes.map(({ parte, rotulo }) => (
          <li key={parte} className="flex items-center justify-between gap-2 text-xs text-slate-600">
            <span>{rotulo}</span>
            <SeletorDeMaterial
              materiais={materiais}
              atual={atuais?.[parte] ?? ''}
              onEscolher={(m) => mudar(parte, m.codigo)}
              onLimpar={() => mudar(parte, '')}
              ariaLabel={`Material de ${rotulo}`}
            />
          </li>
        ))}
      </ul>
      <p className="mt-1.5 text-[11px] text-slate-500">{nota}</p>
    </div>
  );
}
