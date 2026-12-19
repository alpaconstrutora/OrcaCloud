/**
 * CATÁLOGO DA FERRAMENTA (18/12/2026, REGRA #5): os modelos e demais cadastros da Planta Inteligente são um cadastro só, para todas as
 * organizações. Todos usam; só o acesso total cria, edita e apaga — o banco recusa os demais, e aqui a tela diz por quê.
 */
import { temAcessoTotal } from '../lib/acessoTotal';
import { useStore } from '../store/useStore';

export const MOTIVO_SEM_EDITAR_CATALOGO = 'Vale para todas as organizações: só o acesso total cria, edita ou apaga';

/** null = pode editar; senão, o motivo a mostrar no botão desligado. */
export function useMotivoSemEditarCatalogo(): string | null {
  const email = useStore((s) => s.session?.user?.email);
  return temAcessoTotal(email) ? null : MOTIVO_SEM_EDITAR_CATALOGO;
}
