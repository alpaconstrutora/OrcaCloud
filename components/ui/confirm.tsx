import React from 'react';
import { AlertTriangle, Trash2, Info } from 'lucide-react';
import { Modal, ModalBody, ModalFooter } from './modal';

type ConfirmVariant = 'danger' | 'warning' | 'default';

export interface ConfirmOptions {
  title: string;
  message?: React.ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: ConfirmVariant;
  /** Só o botão de confirmar: aviso que a tela mostra no lugar de `window.alert`
   *  (que trava o navegador e a automação). Resolve `true` ao fechar no botão. */
  hideCancel?: boolean;
}

type ConfirmFn = (opts: ConfirmOptions) => Promise<boolean>;

/** Uma saída da pergunta de várias saídas (`useEscolha`). */
export interface OpcaoDaEscolha<V extends string> {
  valor: V;
  rotulo: string;
  descricao?: React.ReactNode;
  /** Opção que não se aplica: fica visível, desligada, e o motivo aparece no título e no texto (botão desligado diz por quê). */
  desligadaPor?: string;
}

export interface EscolhaOptions<V extends string> {
  title: string;
  message?: React.ReactNode;
  opcoes: readonly OpcaoDaEscolha<V>[];
  cancelLabel?: string;
}

type EscolhaFn = <V extends string>(opts: EscolhaOptions<V>) => Promise<V | null>;

const ConfirmContext = React.createContext<ConfirmFn | null>(null);
const EscolhaContext = React.createContext<EscolhaFn | null>(null);

/**
 * Substitui window.confirm. Promise-based: resolve true/false.
 * Requer <ConfirmProvider> montado (já está no root, ver index.tsx).
 *
 *   const confirm = useConfirm();
 *   if (!await confirm({ title: 'Excluir?', variant: 'danger' })) return;
 */
export function useConfirm(): ConfirmFn {
  const ctx = React.useContext(ConfirmContext);
  if (!ctx) throw new Error('useConfirm deve ser usado dentro de <ConfirmProvider>');
  return ctx;
}

/**
 * A pergunta com MAIS DE DUAS saídas (07/12/2026; guia §14) — o mesmo provedor do `useConfirm`, nunca um modal local.
 * Resolve o `valor` da opção escolhida, ou `null` no Cancelar/Esc. O foco entra no Cancelar.
 *
 *   const escolher = useEscolha();
 *   const r = await escolher({ title: 'Excluir o vão VL4', opcoes: [{ valor: 'PAREDE', rotulo: 'Fechar com parede' }, …] });
 */
export function useEscolha(): EscolhaFn {
  const ctx = React.useContext(EscolhaContext);
  if (!ctx) throw new Error('useEscolha deve ser usado dentro de <ConfirmProvider>');
  return ctx;
}

/** Como useEscolha, mas null sem <ConfirmProvider> (tela montada sozinha em teste): quem usa decide o que fazer. */
export function useEscolhaOuNulo(): EscolhaFn | null {
  return React.useContext(EscolhaContext);
}

/** Como useConfirm, mas null sem <ConfirmProvider> (tela montada sozinha em teste): quem usa decide o que fazer. */
export function useConfirmOuNulo(): ConfirmFn | null {
  return React.useContext(ConfirmContext);
}

const variantStyles: Record<ConfirmVariant, { icon: React.ReactNode; ring: string; button: string }> = {
  danger: {
    icon: <Trash2 className="w-5 h-5" />,
    ring: 'bg-red-100 text-red-600',
    button: 'bg-red-600 hover:bg-red-700',
  },
  warning: {
    icon: <AlertTriangle className="w-5 h-5" />,
    ring: 'bg-amber-100 text-amber-600',
    button: 'bg-amber-600 hover:bg-amber-700',
  },
  default: {
    icon: <Info className="w-5 h-5" />,
    ring: 'bg-blue-100 text-blue-600',
    button: 'bg-blue-600 hover:bg-blue-700',
  },
};

export const ConfirmProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = React.useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);

  const confirm = React.useCallback<ConfirmFn>(
    (opts) => new Promise<boolean>((resolve) => setState({ ...opts, resolve })),
    [],
  );

  const settle = (value: boolean) => {
    setState((prev) => {
      prev?.resolve(value);
      return null;
    });
  };

  const [escolha, setEscolha] = React.useState<(EscolhaOptions<string> & { resolve: (v: string | null) => void }) | null>(null);
  const escolher = React.useCallback(
    (opts: EscolhaOptions<string>) => new Promise<string | null>((resolve) => setEscolha({ ...opts, resolve })),
    [],
  ) as EscolhaFn;
  const responder = (valor: string | null) => {
    setEscolha((prev) => {
      prev?.resolve(valor);
      return null;
    });
  };
  const idDaEscolha = React.useId();

  const v = variantStyles[state?.variant ?? 'default'];

  return (
    <ConfirmContext.Provider value={confirm}>
     <EscolhaContext.Provider value={escolher}>
      {children}
      <Modal open={!!state} onClose={() => settle(false)} size="sm" zIndex={200}>
        <ModalBody className="text-center">
          <div className={`mx-auto w-12 h-12 rounded-full flex items-center justify-center ${v.ring}`}>
            {v.icon}
          </div>
          <h3 className="mt-4 text-lg font-black text-gray-900">{state?.title}</h3>
          {state?.message && (
            <div className="mt-2 text-sm text-gray-500 whitespace-pre-line">{state.message}</div>
          )}
        </ModalBody>
        <ModalFooter className="justify-center">
          {!state?.hideCancel && (
            <button
              onClick={() => settle(false)}
              // O foco entra na pergunta (teclado/leitor de tela), no botão SEGURO — Enter não
              // confirma uma exclusão por engano. Até 14/11/2026 o foco ficava atrás do modal.
              autoFocus
              className="px-4 py-2 text-gray-600 font-bold hover:bg-gray-200 rounded-lg text-sm transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              {state?.cancelLabel ?? 'Cancelar'}
            </button>
          )}
          <button
            onClick={() => settle(true)}
            autoFocus={!!state?.hideCancel}
            className={`px-6 py-2 text-white font-bold rounded-lg text-sm transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-500 ${v.button}`}
          >
            {state?.confirmLabel ?? 'Confirmar'}
          </button>
        </ModalFooter>
      </Modal>
      <Modal open={!!escolha} onClose={() => responder(null)} size="md" zIndex={200} labelledBy={idDaEscolha}>
        <ModalBody>
          <h3 id={idDaEscolha} className="text-lg font-black text-gray-900">
            {escolha?.title}
          </h3>
          {escolha?.message && <div className="mt-1 text-sm text-gray-500 whitespace-pre-line">{escolha.message}</div>}
          <div className="mt-4 space-y-2">
            {escolha?.opcoes.map((o) => (
              <span key={o.valor} title={o.desligadaPor} className="block">
                <button
                  type="button"
                  onClick={() => responder(o.valor)}
                  disabled={!!o.desligadaPor}
                  className="w-full rounded-lg border border-gray-300 bg-white px-4 py-3 text-left transition-all hover:border-blue-400 hover:bg-blue-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed disabled:hover:border-gray-300 disabled:hover:bg-white"
                >
                  <span className={`block text-sm font-bold ${o.desligadaPor ? 'text-gray-500' : 'text-gray-900'}`}>{o.rotulo}</span>
                  {o.descricao && <span className="mt-0.5 block text-xs text-gray-600">{o.descricao}</span>}
                  {o.desligadaPor && <span className="mt-0.5 block text-xs text-amber-700">{o.desligadaPor}</span>}
                </button>
              </span>
            ))}
          </div>
        </ModalBody>
        <ModalFooter className="justify-end">
          <button
            type="button"
            onClick={() => responder(null)}
            autoFocus
            className="px-4 py-2 text-gray-600 font-bold hover:bg-gray-200 rounded-lg text-sm transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            {escolha?.cancelLabel ?? 'Cancelar'}
          </button>
        </ModalFooter>
      </Modal>
     </EscolhaContext.Provider>
    </ConfirmContext.Provider>
  );
};
