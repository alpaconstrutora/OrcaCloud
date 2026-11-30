/**
 * Link do Portal do Cliente LEMBRADO no aparelho — para o portal instalado na tela
 * inicial abrir direto no cliente (plano 2026-11-30-portal-cliente-link-whatsapp-qr-instalar,
 * parte 3; decisão do usuário em 30/11/2026: "Lembrar o link no aparelho").
 *
 * ⚠️ Contraria DE PROPÓSITO o cuidado de 18/11 (`lib/cacheDeNavegacao.ts`: token
 * de portal não fica guardado no navegador). Por isso só se grava quando o
 * próprio cliente instala o portal — botão "Instalar no celular" ou o evento
 * `appinstalled` do navegador — e nunca pelo gestor, na prévia ou no login por senha.
 * Sai quando:
 * - o cliente toca "Esquecer este aparelho";
 * - o banco responde que o token não vale mais (revogado ou link novo gerado) —
 *   só nessa resposta, nunca em falha de rede;
 * - qualquer "Sair" do app no mesmo navegador (`store/useStore.ts` apaga o prefixo `orca_`).
 *
 * Nada daqui vai para log nem para o servidor.
 */

export const CHAVE_ACESSO_LEMBRADO = 'orca_portal_cliente_acesso';

/** Token tem cara de UUID — o que não tiver é lixo e não é usado. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function armazenamento(): Storage | null {
    try {
        return typeof localStorage === 'undefined' ? null : localStorage;
    } catch {
        return null; // navegação privada com storage bloqueado
    }
}

export function acessoLembrado(): string | null {
    try {
        const t = armazenamento()?.getItem(CHAVE_ACESSO_LEMBRADO) ?? null;
        return t && UUID.test(t) ? t : null;
    } catch {
        return null;
    }
}

export function lembrarAcesso(token: string): void {
    if (!UUID.test(token)) return;
    try { armazenamento()?.setItem(CHAVE_ACESSO_LEMBRADO, token); } catch { /* cheio ou bloqueado: segue sem lembrar */ }
}

export function esquecerAcesso(): void {
    try { armazenamento()?.removeItem(CHAVE_ACESSO_LEMBRADO); } catch { /* idem */ }
}

/**
 * O banco RECUSOU este token (revogado, ou link novo gerado). Se era o lembrado,
 * apaga e devolve `true` (a porta mostra "Este acesso expirou"). Falha de rede não
 * chega aqui — sem resposta do banco, o lembrado fica.
 */
export function esquecerSeLembrado(token: string): boolean {
    if (acessoLembrado() !== token) return false;
    esquecerAcesso();
    return true;
}

/**
 * Qual token abre `/portal-cliente`: o do endereço manda; sem ele, o lembrado;
 * sem os dois, nenhum (a rota abre o login por e-mail e senha). Um link novo
 * aberto no aparelho substitui o lembrado — só se já havia um lembrado.
 */
export function tokenDaEntradaDoPortal(pathname: string, search: string): string | null {
    if (pathname !== '/portal-cliente') return null;
    const doEndereco = new URLSearchParams(search).get('token');
    const lembrado = acessoLembrado();
    if (doEndereco) {
        if (lembrado && lembrado !== doEndereco) lembrarAcesso(doEndereco);
        return doEndereco;
    }
    return lembrado;
}
