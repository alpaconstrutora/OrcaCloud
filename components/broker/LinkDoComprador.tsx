import React from 'react';
import QRCode from 'qrcode';
import { Copy, Link2, MessageCircle, QrCode, X } from 'lucide-react';
import Button from '../ui/Button';
import { Modal } from '../ui/modal';
import { espelhoPublicoService, urlDoEspelhoPublico, type LinkDoEspelho } from '../../services/espelhoPublicoService';

/**
 * "LINK PARA O CLIENTE" no Estoque em 3D do Portal do Corretor (E2 de
 * docs/planos/2026-12-02-espelho-publico-do-comprador.md). O corretor gera o link DELE para o empreendimento escolhido,
 * copia, manda pelo WhatsApp ou mostra o QR; desativar faz o endereço parar de abrir. O cliente abre `/espelho/<token>`
 * sem login e vê o 3D com preço e condição.
 *
 * Só pelo link do portal (token): dentro do app não há corretor dono do link — o botão fica desligado e diz por quê.
 */

const SEM_TOKEN = 'O link para o cliente é gerado no portal do corretor, aberto pelo link de acesso dele.';

export const LinkDoComprador: React.FC<{ portalToken: string | null | undefined; buildingId: string; buildingName: string }> = ({ portalToken, buildingId, buildingName }) => {
    const [link, setLink] = React.useState<LinkDoEspelho | null>(null);
    const [carregando, setCarregando] = React.useState(!!portalToken);
    const [ocupado, setOcupado] = React.useState(false);
    const [erro, setErro] = React.useState('');
    const [aviso, setAviso] = React.useState('');
    const [confirmarDesativar, setConfirmarDesativar] = React.useState(false);
    const [qr, setQr] = React.useState<string | null>(null);
    const [mostrarQr, setMostrarQr] = React.useState(false);

    React.useEffect(() => {
        setLink(null);
        setErro('');
        setAviso('');
        setConfirmarDesativar(false);
        if (!portalToken) return;
        let vivo = true;
        setCarregando(true);
        espelhoPublicoService.meusLinks(portalToken)
            .then((links) => { if (vivo) setLink(links.find((l) => l.building_id === buildingId) ?? null); })
            .catch((e: unknown) => { if (vivo) setErro((e as Error).message || 'Não foi possível ler o seu link.'); })
            .finally(() => { if (vivo) setCarregando(false); });
        return () => { vivo = false; };
    }, [portalToken, buildingId]);

    const url = link ? urlDoEspelhoPublico(link.token) : null;

    React.useEffect(() => {
        setQr(null);
        if (!mostrarQr || !url) return;
        let vivo = true;
        QRCode.toDataURL(url, { errorCorrectionLevel: 'M', margin: 1, width: 480 })
            .then((d) => { if (vivo) setQr(d); })
            .catch((e: unknown) => { if (vivo) setErro(`Não foi possível gerar o QR code: ${(e as Error).message}`); });
        return () => { vivo = false; };
    }, [mostrarQr, url]);

    const gerar = async () => {
        if (!portalToken) return;
        setOcupado(true);
        setErro('');
        try {
            setLink(await espelhoPublicoService.gerarLink(portalToken, buildingId));
        } catch (e) {
            setErro((e as Error).message || 'Não foi possível gerar o link.');
        } finally {
            setOcupado(false);
        }
    };

    const desativar = async () => {
        if (!portalToken || !link) return;
        setOcupado(true);
        setErro('');
        try {
            await espelhoPublicoService.revogarLink(portalToken, link.token);
            setLink(null);
            setConfirmarDesativar(false);
            setAviso('Link desativado. Quem tiver o endereço não abre mais.');
        } catch (e) {
            setErro((e as Error).message || 'Não foi possível desativar o link.');
        } finally {
            setOcupado(false);
        }
    };

    const copiar = async () => {
        if (!url) return;
        try {
            await navigator.clipboard.writeText(url);
            setAviso('Link copiado.');
        } catch {
            setErro('O navegador não deixou copiar. Selecione o endereço e copie à mão.');
        }
    };

    const whatsapp = url
        ? `https://wa.me/?text=${encodeURIComponent(`Veja o ${buildingName} em 3D, com as unidades disponíveis, os valores e a condição de pagamento: ${url}`)}`
        : null;

    return (
        <section aria-label="Link para o cliente" className="bg-white rounded-[10px] border border-gray-100 shadow-sm p-4" data-testid="link-do-comprador">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                    <p className="text-sm font-semibold text-gray-900">Link para o cliente</p>
                    <p className="text-[13px] text-gray-500">O cliente abre no celular, sem login, e vê o {buildingName} em 3D com preço e condição.</p>
                </div>
                {!link && (
                    <span title={!portalToken ? SEM_TOKEN : undefined} className="inline-block">
                        <Button type="button" onClick={gerar} disabled={!portalToken || carregando || ocupado}>
                            <Link2 className="w-[15px] h-[15px]" />
                            Gerar link
                        </Button>
                    </span>
                )}
            </div>
            {!portalToken && <p className="mt-2 text-xs text-gray-500">{SEM_TOKEN}</p>}

            {link && url && (
                <div className="mt-3 space-y-2">
                    <input
                        type="text"
                        readOnly
                        value={url}
                        aria-label="Endereço do link para o cliente"
                        onFocus={(e) => e.currentTarget.select()}
                        className="w-full h-9 px-3 rounded-[6px] bg-white border border-gray-300 text-sm text-gray-900"
                    />
                    <div className="flex flex-wrap gap-2">
                        <Button type="button" variant="secondary" onClick={copiar}>
                            <Copy className="w-[15px] h-[15px]" />
                            Copiar
                        </Button>
                        <a
                            href={whatsapp!}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-[6px] font-medium text-[13px] bg-white border border-gray-200 text-gray-800 hover:border-gray-400"
                        >
                            <MessageCircle className="w-[15px] h-[15px]" />
                            Enviar no WhatsApp
                        </a>
                        <Button type="button" variant="secondary" onClick={() => setMostrarQr(true)}>
                            <QrCode className="w-[15px] h-[15px]" />
                            QR code
                        </Button>
                        {!confirmarDesativar && (
                            <Button type="button" variant="secondary" onClick={() => setConfirmarDesativar(true)} disabled={ocupado}>
                                Desativar
                            </Button>
                        )}
                    </div>
                    {confirmarDesativar && (
                        <div role="alertdialog" aria-label="Desativar o link" className="flex flex-wrap items-center gap-2 rounded-[6px] border border-amber-200 bg-amber-50 p-3">
                            <p className="text-sm text-gray-900 flex-1 min-w-[200px]">Desativar este link? Quem já recebeu não consegue mais abrir. Depois você pode gerar outro.</p>
                            <Button type="button" variant="danger" onClick={desativar} disabled={ocupado}>Desativar</Button>
                            <Button type="button" variant="secondary" onClick={() => setConfirmarDesativar(false)} disabled={ocupado}>Cancelar</Button>
                        </div>
                    )}
                </div>
            )}

            {(erro || aviso) && (
                <p role={erro ? 'alert' : 'status'} className={`mt-2 text-[13px] ${erro ? 'text-red-700' : 'text-gray-700'}`}>{erro || aviso}</p>
            )}

            {mostrarQr && url && (
                <Modal open onClose={() => setMostrarQr(false)} size="sm" className="!rounded-[10px]">
                    <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-gray-100">
                        <p className="text-sm font-semibold text-gray-900 truncate">QR code · {buildingName}</p>
                        <button
                            type="button"
                            onClick={() => setMostrarQr(false)}
                            aria-label="Fechar o QR code"
                            title="Fechar o QR code"
                            className="shrink-0 w-8 h-8 inline-flex items-center justify-center rounded-[6px] text-gray-500 hover:bg-gray-100 hover:text-gray-900"
                        >
                            <X className="w-4 h-4" />
                        </button>
                    </div>
                    <div className="p-4 bg-white text-center">
                        {qr ? <img src={qr} alt={`QR code do link do ${buildingName}`} className="mx-auto w-64 h-64" /> : <p className="text-sm text-gray-500">Gerando…</p>}
                        <p className="mt-2 text-[13px] text-gray-600">O cliente aponta a câmera do celular e abre o empreendimento.</p>
                    </div>
                </Modal>
            )}
        </section>
    );
};

export default LinkDoComprador;
