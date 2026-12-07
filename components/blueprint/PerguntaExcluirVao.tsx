/**
 * EXCLUIR VÃO LIVRE (07/12/2026) — *"ao excluir um vão o app deve perguntar ao usuário se gera parede ou não"*.
 *
 * Três saídas, e por isso não é o `useConfirm` (que só tem duas): fechar com parede, deixar aberto, cancelar. O foco
 * entra no Cancelar, como no `confirm` do app — Enter não exclui por engano. O lote vem de
 * `comandosDeExcluirAberturas` (utils/blueprintExcluirVao.ts).
 */
import React, { useCallback, useId, useState } from 'react';
import { DoorOpen } from 'lucide-react';
import { Modal, ModalBody, ModalFooter } from '../ui/modal';

export type EscolhaDoVao = 'PAREDE' | 'ABERTO';

export function usePerguntaDoVao(): {
  perguntar: (rotulos: string[]) => Promise<EscolhaDoVao | null>;
  dialogo: React.ReactNode;
} {
  const idDoTitulo = useId();
  const [pedido, setPedido] = useState<{ rotulos: string[]; responder: (e: EscolhaDoVao | null) => void } | null>(null);
  const perguntar = useCallback(
    (rotulos: string[]) => new Promise<EscolhaDoVao | null>((responder) => setPedido({ rotulos, responder })),
    [],
  );
  const responder = (e: EscolhaDoVao | null) => {
    pedido?.responder(e);
    setPedido(null);
  };
  const rotulos = pedido?.rotulos ?? [];
  const titulo = rotulos.length === 1 ? `Excluir o vão ${rotulos[0]}` : `Excluir ${rotulos.length} vãos (${rotulos.join(', ')})`;
  const dialogo = (
    <Modal open={pedido != null} onClose={() => responder(null)} size="sm" zIndex={200} labelledBy={idDoTitulo}>
      <ModalBody className="text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-600">
          <DoorOpen className="h-5 w-5" aria-hidden="true" />
        </div>
        <h3 id={idDoTitulo} className="mt-4 text-lg font-black text-gray-900">
          {titulo}
        </h3>
        <div className="mt-2 space-y-1 text-left text-sm text-gray-600">
          <p>O que fica no lugar?</p>
          <p>
            <span className="font-semibold text-gray-800">Fechar com parede</span>: a parede continua por baixo do vão.
          </p>
          <p>
            <span className="font-semibold text-gray-800">Deixar aberto</span>: o trecho de parede sai junto e os ambientes dos dois lados viram um só.
          </p>
          <p className="text-gray-500">Ctrl+Z desfaz.</p>
        </div>
      </ModalBody>
      <ModalFooter className="justify-center">
        <button
          type="button"
          onClick={() => responder(null)}
          autoFocus
          className="rounded-lg px-4 py-2 text-sm font-bold text-gray-600 transition-all hover:bg-gray-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          Cancelar
        </button>
        <button
          type="button"
          onClick={() => responder('ABERTO')}
          className="rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm font-bold text-gray-700 transition-all hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
        >
          Deixar aberto
        </button>
        <button
          type="button"
          onClick={() => responder('PAREDE')}
          className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-bold text-white transition-all hover:bg-blue-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
        >
          Fechar com parede
        </button>
      </ModalFooter>
    </Modal>
  );
  return { perguntar, dialogo };
}
