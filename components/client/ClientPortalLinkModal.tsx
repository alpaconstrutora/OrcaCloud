import React from 'react';
import { Link2, Copy, Check, RefreshCw, X, Loader2, MessageCircle, QrCode, Download } from 'lucide-react';
import QRCode from 'qrcode';
import { Client } from '../../types';
import { clientPortalService, ClientPortalToken } from '../../services/clientPortalService';
import { useOrgContext, useOrgWriteTarget, targetOrgIds } from '../../hooks/useOrgContext';
import { useConfirm } from '../ui/confirm';
import { useToast } from '../../hooks/useToast';
import ActionIconButton from '../ui/ActionIconButton';
import ConvitePortalBloco from '../portal/ConvitePortalBloco';
import { MSG_LINK_PORTAL_SO_GESTOR } from '../../utils/portalLinkPermissao';
import { linkWhatsApp, numeroDoWhatsApp } from '../../utils/linkWhatsApp';
import { sanitizeFileName } from '../../utils/storageUtils';
import { situacaoDoLinkDoPortal } from '../../utils/linkDoPortal';

/** Texto do "Enviar por WhatsApp": apelido (ou primeiro nome) e o link. Puro. */
export function mensagemDoLinkDoPortal(cliente: Pick<Client, 'name' | 'nickname'>, link: string): string {
    const nome = cliente.nickname?.trim() || cliente.name?.trim().split(/\s+/)[0] || '';
    return `Olá${nome ? `, ${nome}` : ''}! Este é o seu acesso ao Portal do Cliente: ${link}`;
}

interface ClientPortalLinkModalProps {
    client: Client;
    /** Organização vinda da tela (prop do AppRouter). `null`/ausente = "Todas". */
    organizationId?: string | null;
    onClose: () => void;
}

/**
 * Modal "Link de Acesso" do Portal do Cliente — gerar, copiar, regenerar e
 * revogar o link público (sem login) de UM cliente.
 *
 * Vivia dentro de `ClientList.tsx` (estado + 3 handlers + JSX). Saiu de lá
 * quando o painel do cliente (`ClientArea`, visão do cliente pelo gestor)
 * ganhou o botão "Link de Acesso" no topo, espelhando o Portal do Fornecedor
 * (`SupplierPortalManager`): duas telas, um modal — nunca duas cópias.
 *
 * O componente é dono do próprio estado (token, carregando, copiado) e carrega
 * o token ao montar; quem o usa só decide QUANDO ele existe (`{cliente && <… />}`).
 */
const ClientPortalLinkModal: React.FC<ClientPortalLinkModalProps> = ({ client, organizationId, onClose }) => {
    const confirm = useConfirm();
    const { showToast } = useToast();
    // REGRA #5: o seletor do topo manda; sem topo, a organização do próprio
    // cliente (entidade-pai); sem as duas, o hook pergunta (modo 'single' — o
    // link tem UMA organização dona). Nunca `organizations[0]`.
    const { orgId: orgDoTopo } = useOrgContext();
    const { resolveWriteOrg, orgTargetModal } = useOrgWriteTarget();

    const [token, setToken] = React.useState<ClientPortalToken | null>(null);
    const [loading, setLoading] = React.useState(true);
    const [copied, setCopied] = React.useState(false);
    // QR do link (parte 2 do plano 2026-11-30): para o cliente apontar a câmera no
    // atendimento presencial. Desenhado só quando pedido, e redesenhado quando o
    // link muda (gerar novo); some quando não há link ativo.
    const [mostrarQr, setMostrarQr] = React.useState(false);
    const [qr, setQr] = React.useState<string | null>(null);
    const [erroQr, setErroQr] = React.useState('');
    const situacaoDoLink = situacaoDoLinkDoPortal(token);
    const linkAtivo = situacaoDoLink === 'ativo' && token ? clientPortalService.buildPortalUrl(token.token) : null;

    React.useEffect(() => {
        setQr(null);
        setErroQr('');
        if (!mostrarQr || !linkAtivo) return;
        let vivo = true;
        QRCode.toDataURL(linkAtivo, { errorCorrectionLevel: 'M', margin: 1, width: 480 })
            .then(url => { if (vivo) setQr(url); })
            .catch((e: unknown) => { if (vivo) setErroQr(`Não foi possível gerar o QR code: ${(e as Error).message}`); });
        return () => { vivo = false; };
    }, [mostrarQr, linkAtivo]);
    // Quantas unidades de condomínio este cliente ocupa. Serve só para AVISAR
    // quem gera o link — sem isso, ninguém descobre que o mesmo link abre a aba
    // Condomínio, e o portal do condômino continua sendo emitido à toa.
    const [unidadesDoCliente, setUnidadesDoCliente] = React.useState<number | null>(null);

    React.useEffect(() => {
        let vivo = true;
        setLoading(true);
        setUnidadesDoCliente(null);
        clientPortalService.getTokenForClient(client.id)
            .then((tok) => { if (vivo) setToken(tok); })
            .catch((e) => console.error(e))
            .finally(() => { if (vivo) setLoading(false); });
        // Depois e à parte: é informativo, e falhar aqui não pode impedir de
        // copiar o link.
        clientPortalService.getCondominioForClient(client.id)
            .then((c) => { if (vivo) setUnidadesDoCliente(c.unidades.length); })
            .catch(() => { if (vivo) setUnidadesDoCliente(null); });
        return () => { vivo = false; };
    }, [client.id]);

    const handleGenerateToken = async () => {
        let orgId: string | null = organizationId || orgDoTopo || client.organization_id || null;
        if (!orgId) {
            const alvo = await resolveWriteOrg('single');
            if (!alvo) return; // cancelou, ou não pertence a organização nenhuma
            orgId = targetOrgIds(alvo)[0] ?? null;
        }
        if (!orgId) {
            showToast('Selecione uma organização específica no seletor do topo para gerar o link de acesso.', 'error');
            return;
        }
        setLoading(true);
        try {
            await clientPortalService.generateToken(client.id, orgId);
            setToken(await clientPortalService.getTokenForClient(client.id));
            showToast('Link gerado com sucesso!', 'success');
        } catch (e) {
            console.error('[ClientPortal] Erro ao gerar token:', e);
            showToast(e instanceof Error && e.message === MSG_LINK_PORTAL_SO_GESTOR ? e.message : 'Erro ao gerar link.', 'error');
        } finally {
            setLoading(false);
        }
    };

    const handleCopyLink = async () => {
        if (!token) return;
        await navigator.clipboard.writeText(clientPortalService.buildPortalUrl(token.token));
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const handleRevokeToken = async () => {
        const ok = await confirm({
            title: 'Revogar acesso ao portal?',
            message: 'O cliente perderá o acesso ao portal através deste link.',
            variant: 'warning',
            confirmLabel: 'Revogar',
        });
        if (!ok) return;
        setLoading(true);
        try {
            await clientPortalService.revokeToken(client.id);
            setToken(null);
            showToast('Acesso revogado.', 'success');
        } catch (e) {
            showToast(e instanceof Error && e.message === MSG_LINK_PORTAL_SO_GESTOR ? e.message : 'Erro ao revogar.', 'error');
        } finally {
            setLoading(false);
        }
    };

    return (
        <>
        {/* Fora do overlay: o clique dentro da pergunta de organização não pode
            borbulhar até o `onClick={onClose}` do fundo. E z-[200] < 210 do
            `orgTargetModal`, para a pergunta ficar POR CIMA deste modal. */}
        {orgTargetModal}
        <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm" onClick={onClose}>
            <div className="bg-white rounded-[10px] shadow-2xl w-full max-w-md p-8 space-y-6" onClick={e => e.stopPropagation()}>
                <div className="flex items-center justify-between">
                    <div>
                        <h3 className="text-lg font-black text-gray-900">Link de Acesso</h3>
                        <p className="text-sm text-gray-400 font-medium mt-0.5">{client.name}</p>
                    </div>
                    <button onClick={onClose} className="p-2 text-gray-400 hover:text-gray-600 rounded-[6px] hover:bg-gray-100 transition-colors">
                        <X className="w-5 h-5" />
                    </button>
                </div>

                {/* Convite por e-mail (16/10/2026): a pessoa cria a senha e entra em
                    /portal-cliente — o login por e-mail abre a mesma casca do link. */}
                <ConvitePortalBloco
                    portal="cliente"
                    id={client.id}
                    email={client.email}
                    invitedAt={client.portal_invited_at}
                    onResultado={(r) => showToast(r.mensagem, r.ok ? 'success' : 'error')}
                />

                <p className="text-xs font-semibold text-slate-500">Link de acesso sem senha</p>
                {loading ? (
                    <div className="flex justify-center py-8">
                        <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
                    </div>
                ) : token && situacaoDoLink === 'ativo' ? (
                    <div className="space-y-4">
                        <div className="bg-emerald-50 border border-emerald-100 rounded-[10px] p-4">
                            <p className="text-xs font-semibold text-emerald-600 mb-2">Link ativo</p>
                            <p className="text-xs text-gray-700 break-all leading-relaxed">
                                {clientPortalService.buildPortalUrl(token.token)}
                            </p>
                            <p className="text-xs text-gray-400 mt-2">
                                Expira em: {new Date(token.expires_at).toLocaleDateString('pt-BR')}
                                {token.last_used_at && ` · Último acesso: ${new Date(token.last_used_at).toLocaleDateString('pt-BR')}`}
                            </p>
                            {/* O mesmo link abre o condomínio — a razão de existir da
                                aba. Sem dizer aqui, quem gera continua mandando dois. */}
                            {!!unidadesDoCliente && (
                                <p className="text-xs text-emerald-700 mt-2 pt-2 border-t border-emerald-100">
                                    Este cliente ocupa {unidadesDoCliente === 1 ? '1 unidade' : `${unidadesDoCliente} unidades`} de condomínio.
                                    Habilite a aba <strong>Condomínio</strong> no portal e este mesmo link mostra
                                    unidades, avisos e documentos do prédio.
                                </p>
                            )}
                        </div>
                        <div className="flex gap-2">
                            <button
                                onClick={handleCopyLink}
                                className="flex-1 flex items-center justify-center gap-1.5 h-9 px-3.5 bg-emerald-600 text-white rounded-[6px] hover:bg-emerald-700 font-medium text-[13px] transition-all active:scale-95"
                            >
                                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                                {copied ? 'Copiado!' : 'Copiar Link'}
                            </button>
                            <ActionIconButton
                                kind="history"
                                title="Gerar novo link (invalida o anterior)"
                                icon={<RefreshCw className="w-4 h-4" />}
                                onClick={handleGenerateToken}
                            />
                            <ActionIconButton kind="delete" title="Revogar acesso" onClick={handleRevokeToken} />
                        </div>
                        {/* O mesmo link abre a versão de celular — o WhatsApp é por onde
                            ele chega ao cliente. Sem telefone no cadastro, o WhatsApp abre
                            pedindo o contato (`wa.me/?text=`), em vez de travar o botão. */}
                        <div className="flex gap-2">
                            <a
                                href={linkWhatsApp(client.phone, mensagemDoLinkDoPortal(client, clientPortalService.buildPortalUrl(token.token)))}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex-1 flex items-center justify-center gap-1.5 h-9 px-3.5 bg-white text-emerald-700 border border-emerald-200 rounded-[6px] hover:bg-emerald-50 font-medium text-[13px] transition-all active:scale-95"
                            >
                                <MessageCircle className="w-4 h-4" />
                                Enviar por WhatsApp
                            </a>
                            <button
                                type="button"
                                onClick={() => setMostrarQr(v => !v)}
                                aria-expanded={mostrarQr}
                                className="flex items-center justify-center gap-1.5 h-9 px-3.5 bg-white text-gray-700 border border-gray-200 rounded-[6px] hover:bg-gray-50 font-medium text-[13px] transition-all active:scale-95"
                            >
                                <QrCode className="w-4 h-4" />
                                QR code
                            </button>
                        </div>
                        {!numeroDoWhatsApp(client.phone) && (
                            <p className="text-xs text-gray-500 -mt-2">
                                Cliente sem telefone no cadastro: escolha o contato no WhatsApp.
                            </p>
                        )}
                        {mostrarQr && (
                            <div className="flex flex-col items-center gap-3 border border-dashed border-gray-300 rounded-[10px] p-4">
                                {qr ? (
                                    <img src={qr} alt="QR code do link do portal" className="w-48 h-48" />
                                ) : erroQr ? (
                                    <p className="text-xs text-red-600 text-center">{erroQr}</p>
                                ) : (
                                    <Loader2 className="w-6 h-6 animate-spin text-emerald-600 my-20" />
                                )}
                                <p className="text-xs text-gray-500 text-center">O cliente aponta a câmera do celular e o portal abre.</p>
                                {qr && (
                                    <a
                                        href={qr}
                                        download={`portal-${sanitizeFileName(client.name || 'cliente')}.png`}
                                        className="flex items-center justify-center gap-1.5 h-9 px-3.5 bg-white text-gray-700 border border-gray-200 rounded-[6px] hover:bg-gray-50 font-medium text-[13px] transition-all active:scale-95"
                                    >
                                        <Download className="w-4 h-4" />
                                        Baixar imagem
                                    </a>
                                )}
                            </div>
                        )}
                    </div>
                ) : (
                    <div className="space-y-4">
                        <div className="bg-gray-50 border border-gray-100 rounded-[10px] p-6 text-center">
                            <Link2 className="w-10 h-10 text-gray-300 mx-auto mb-3" />
                            {situacaoDoLink === 'vencido' && token ? (
                                <>
                                    <p className="text-sm font-bold text-amber-700">
                                        Link expirado em {new Date(token.expires_at).toLocaleDateString('pt-BR')}
                                    </p>
                                    <p className="text-xs text-gray-500 mt-1">O cliente vê "Link inválido ou expirado". Gere um novo link e envie a ele.</p>
                                </>
                            ) : (
                                <>
                                    <p className="text-sm font-bold text-gray-700">Nenhum link ativo</p>
                                    <p className="text-xs text-gray-400 mt-1">Gere um link para que o cliente acesse o portal sem precisar de cadastro.</p>
                                </>
                            )}
                        </div>
                        <button
                            onClick={handleGenerateToken}
                            className="w-full flex items-center justify-center gap-1.5 h-9 px-3.5 bg-emerald-600 text-white rounded-[6px] hover:bg-emerald-700 font-medium text-[13px] transition-all active:scale-95"
                        >
                            <Link2 className="w-4 h-4" />
                            {situacaoDoLink === 'vencido' ? 'Gerar novo link' : 'Gerar Link de Acesso'}
                        </button>
                    </div>
                )}
            </div>
        </div>
        </>
    );
};

export default ClientPortalLinkModal;
