import React from 'react';
import {
  Download,
  Pencil,
  History,
  Trash2,
  Eye,
  Share2,
  QrCode,
  CornerDownRight,
  Copy,
  Settings,
  Highlighter,
  Lock,
  Unlock,
  Mail,
  CalendarClock,
  Send,
} from 'lucide-react';

export type ActionKind =
  | 'download'
  | 'edit'
  | 'settings'
  | 'history'
  | 'delete'
  | 'view'
  | 'share'
  | 'qrcode'
  | 'move'
  | 'duplicate'
  | 'annotate'
  | 'lock'
  | 'unlock'
  | 'mail'
  | 'reschedule'
  | 'send';

type Tone = 'neutral' | 'attention' | 'danger';
type Size = 'md' | 'sm';

const KIND_DEFAULTS: Record<ActionKind, { Icon: React.ComponentType<{ className?: string }>; title: string; tone: Tone }> = {
  download:  { Icon: Download,         title: 'Download',      tone: 'neutral' },
  edit:      { Icon: Pencil,           title: 'Editar',        tone: 'neutral' },
  settings:  { Icon: Settings,         title: 'Editar',        tone: 'neutral' },
  history:   { Icon: History,          title: 'Histórico',     tone: 'neutral' },
  delete:    { Icon: Trash2,           title: 'Excluir',       tone: 'danger' },
  view:      { Icon: Eye,              title: 'Ver detalhes',  tone: 'neutral' },
  share:     { Icon: Share2,           title: 'Compartilhar',  tone: 'attention' },
  qrcode:    { Icon: QrCode,           title: 'Etiqueta QR Code', tone: 'neutral' },
  move:      { Icon: CornerDownRight,  title: 'Mover',         tone: 'neutral' },
  duplicate: { Icon: Copy,             title: 'Duplicar',      tone: 'neutral' },
  // `Pencil` é EXCLUSIVO de `edit` (2026-09-01): em Documentos, "Editar" e
  // "Anotar" aparecem na mesma linha e ficavam com o mesmo ícone. Anotar é
  // marcação sobre o PDF — marca-texto descreve melhor e libera o lápis.
  annotate:  { Icon: Highlighter,      title: 'Anotar',        tone: 'neutral' },
  lock:      { Icon: Lock,             title: 'Bloquear para edição', tone: 'attention' },
  unlock:    { Icon: Unlock,           title: 'Desbloquear',   tone: 'neutral' },
  // Enviar/reenviar e-mail (convite do Portal do Parceiro, 03/10/2026).
  mail:      { Icon: Mail,             title: 'Enviar e-mail', tone: 'attention' },
  // Alterar a data de vencimento (Contrato › Financeiro › Parcelas, 24/10/2026) —
  // ao lado do lápis de "Alterar valor", que precisa de ícone próprio.
  reschedule: { Icon: CalendarClock,   title: 'Alterar vencimento', tone: 'neutral' },
  // Enviar para outro módulo (Painel do mercado → estudo de viabilidade, 14/12/2026).
  send:      { Icon: Send,             title: 'Enviar',        tone: 'neutral' },
};

const TONE_CLASSES: Record<Tone, string> = {
  neutral:   'border-gray-200 text-gray-500 hover:text-blue-600 hover:border-blue-200',
  attention: 'border-gray-200 text-gray-500 hover:text-orange-600 hover:border-orange-200',
  danger:    'border-red-100 text-red-500 hover:bg-red-50',
};

// `md` é o canônico (§9.2). `sm` existe só para células de tabela já
// deliberadamente compactas (ex: BankReconciliation modo "compacto") —
// não usar por padrão, só quando a linha já era menor que o normal.
// `pointer-coarse:` (dedo — tablet/celular, 04/12/2026): o botão cresce para 34/32 px; com o
// mouse fica 30/24 px, como sempre. A medição em 768 px achou 71 de 113 alvos < 32 px numa
// tela, quase todos estes ícones de linha (guia §9.2, §15.1).
const SIZE_CLASSES: Record<Size, { button: string; icon: string }> = {
  md: { button: 'p-1.5 pointer-coarse:p-2', icon: 'w-4 h-4' },
  sm: { button: 'p-1 pointer-coarse:p-2', icon: 'w-3.5 h-3.5' },
};

const BASE = 'bg-white border rounded-[6px] shadow-sm transition-all active:scale-95 disabled:opacity-50 disabled:pointer-events-none disabled:active:scale-100';

export interface ActionIconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  kind: ActionKind;
  title?: string;
  icon?: React.ReactNode;
  tone?: Tone;
  size?: Size;
}

const ActionIconButton = React.forwardRef<HTMLButtonElement, ActionIconButtonProps>(
  ({ kind, title, icon, tone, size = 'md', className = '', ...props }, ref) => {
    const defaults = KIND_DEFAULTS[kind];
    const resolvedTone = tone || defaults.tone;
    const sizeClasses = SIZE_CLASSES[size];
    return (
      <button
        ref={ref}
        type="button"
        title={title ?? defaults.title}
        // Botão só de ícone: o nome acessível vem do aria-label (o title é o último recurso
        // da especificação e alguns leitores não o anunciam). Quem passar aria-label manda.
        aria-label={props['aria-label'] ?? title ?? defaults.title}
        className={`${BASE} ${sizeClasses.button} ${TONE_CLASSES[resolvedTone]} ${className}`}
        {...props}
      >
        {icon ?? <defaults.Icon className={sizeClasses.icon} />}
      </button>
    );
  }
);

ActionIconButton.displayName = 'ActionIconButton';

export default ActionIconButton;
