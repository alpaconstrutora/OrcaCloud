// components/client/CondominioTab.tsx
// Portal do Cliente › aba "Condomínio".
// Plano: docs/planos/2026-09-01-condominio-no-portal-do-cliente.md
//
// POR QUE ESTA ABA EXISTE: 6 dos 8 clientes de locação também são condôminos, e
// a Defensoria Pública de MG chegou a ter DOIS links — um do portal do cliente,
// outro do portal do condômino. O pedido foi parar de obrigar a mesma pessoa a
// entrar por dois lugares.
//
// O QUE ELA NÃO REPETE: a cota condominial já cai no Financeiro (as duas pontas
// falam `internal_transactions` CREDIT + `party_id`), e os chamados já vivem em
// Manutenção (`client_requests`). Trazer isso para cá seria dois caminhos para a
// mesma informação — é assim que nasce divergência. Aqui ficam só as três
// coisas que não tinham lugar: unidades, avisos e documentos do prédio.
//
// ARQUIVO NOVO, e não mais 400 linhas dentro de `ClientArea.tsx`: aquele
// monolito já tem 4592 linhas e é o único portal que ainda não foi fatiado
// (investidor e fornecedor já vivem em `components/*/portal/*`).
//
// ⚠️ §24 PASSOU a se aplicar aqui. Até 21/09/2026 o vocabulário coral cobria só
// Investidor e Fornecedor e este portal seguia o indigo do app; em 22-23/09 o
// usuário mandou alinhar o Portal do Cliente ao do Fornecedor — casca, menu de
// conta, banners e, agora, as sub-abas desta tela (`PortalTabs` do PortalKit).
// Se for mexer aqui, é o coral que manda, não o indigo.
import React from 'react';
import {
    Building2, Megaphone, FileText, ExternalLink, Check, Users, Scale,
    Wrench, Package, Wallet, CalendarClock, Download, ChevronLeft, ChevronRight,
} from 'lucide-react';
import type {
    PortalCondominio, PortalUnidadeCondominio, PortalAvisoCondominio,
    PortalRateioCondominio, PortalAtivoCondominio, PortalAssembleia,
} from '../../services/clientPortalService';
import type { OpcaoVoto } from '../../services/condominioAssembleiaService';
import { PainelAssembleias } from './AssembleiasCondominio';
import { CRITERIO_LABEL, type CriterioRateio } from '../../services/condominioRateioService';
// O MESMO rótulo do admin. O payload traz a descrição como está no banco, e os
// rateios criados antes de 23/09/2026 guardaram o texto cru do boleto — podar
// aqui é o que faz o condômino ler "ENERGISA SUL-SUDESTE" em vez do nome do
// arquivo. Ver `utils/despesaCondominio.ts`.
import { rotuloDeDespesa, rotuloDeFornecedor } from '../../utils/despesaCondominio';
import { montarRelatorioRateio } from '../../utils/relatorioRateio';
import { baixarRelatorioRateioPdf } from '../../services/relatorioRateioPdf';
import { PortalTabs } from '../portal/PortalKit';
import { Sheet, SheetHeader, SheetTitle, SheetDescription, SheetPanel } from '../ui/sheet';
import { usePersistedState } from '../ui/TableUtils';

/** Papéis do banco em português de gente. */
const PAPEL_LABEL: Record<string, string> = {
    PROPRIETARIO: 'Proprietário',
    INQUILINO: 'Inquilino',
    MORADOR: 'Morador',
    RESPONSAVEL_FINANCEIRO: 'Responsável financeiro',
};
const papel = (p: string) => PAPEL_LABEL[p] ?? p;
/** Rótulo do papel na unidade — também o do Portal do Síndico. */
export const rotuloDoPapel = papel;

/** §8 — status como texto colorido, sem pílula. */
const COR_CATEGORIA: Record<string, string> = {
    URGENTE: 'text-red-600',
    ASSEMBLEIA: 'text-indigo-600',
    MANUTENCAO: 'text-amber-600',
    OBRA: 'text-blue-600',
    AVISO: 'text-gray-500',
};
const CATEGORIA_LABEL: Record<string, string> = {
    URGENTE: 'Urgente', ASSEMBLEIA: 'Assembleia', MANUTENCAO: 'Manutenção',
    OBRA: 'Obra', AVISO: 'Aviso',
};

/** Periodicidade do plano em português de gente: "a cada 6 meses", não "6 MES". */
const UNIDADE_PERIODO: Record<string, [string, string]> = {
    DIA: ['dia', 'dias'], SEMANA: ['semana', 'semanas'],
    MES: ['mês', 'meses'], ANO: ['ano', 'anos'],
};
export function periodicidade(valor: number | null, unidade: string | null): string {
    if (!valor || !unidade) return '—';
    const par = UNIDADE_PERIODO[unidade.toUpperCase()];
    if (!par) return `a cada ${valor} ${unidade.toLowerCase()}`;
    return `a cada ${valor} ${valor === 1 ? par[0] : par[1]}`;
}

/** §8 — texto colorido, sem pílula. */
const COR_SITUACAO_ORDEM: Record<string, string> = {
    CONCLUIDA: 'text-emerald-600', EM_EXECUCAO: 'text-blue-600',
    AGENDADA: 'text-amber-600', ABERTA: 'text-gray-600', CANCELADA: 'text-gray-400',
};
// Os cinco valores de `MaintenanceOrderStatus` (types/condominio.ts) — faltava
// ABERTA, que caía no fallback e aparecia CRU, em caixa alta, no meio de
// rótulos em português. Mesmo caso de INSPECAO logo abaixo.
const LABEL_SITUACAO_ORDEM: Record<string, string> = {
    CONCLUIDA: 'Concluída', EM_EXECUCAO: 'Em execução',
    AGENDADA: 'Agendada', ABERTA: 'Aberta', CANCELADA: 'Cancelada',
};
const LABEL_TIPO_ORDEM: Record<string, string> = {
    PREVENTIVA: 'Preventiva', CORRETIVA: 'Corretiva', INSPECAO: 'Inspeção',
};
// Rótulo de tipo. O de CRITÉRIO vem do service (`CRITERIO_LABEL`), não de uma
// cópia aqui: a minha cópia trazia "IGUALITARIO", que NÃO existe — o
// vocabulário real é FRACAO_IDEAL | IGUAL | AREA_PRIVATIVA | GRUPO | FIXO, e os
// dois últimos ficariam sem rótulo. Uma fonte só.
const LABEL_TIPO_RATEIO: Record<string, string> = {
    ORDINARIO: 'Ordinária', EXTRAORDINARIO: 'Extraordinária',
};

const CATEGORIA_DOC: Record<string, string> = {
    CONVENCAO: 'Convenção', REGULAMENTO: 'Regulamento', ATA: 'Ata',
    MANUAL: 'Manual', LAUDO: 'Laudo', SEGURO: 'Seguro', OUTRO: 'Outro', EDITAL: 'Edital',
};

const data = (iso: string | null) =>
    iso ? new Date(iso + (iso.length === 10 ? 'T12:00:00' : '')).toLocaleDateString('pt-BR') : '—';

const dinheiro = (v: number | null | undefined) =>
    v == null ? '—' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/** `competencia` é DATE ('2026-08-01'). Nunca `new Date(iso)` — o fuso come um
 *  dia e a competência vira o mês anterior. */
export const competencia = (iso: string) => {
    const [ano, mes] = iso.slice(0, 10).split('-');
    return `${mes}/${ano}`;
};

const numero = (v: number | null, sufixo = '') =>
    v == null ? '—' : `${v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}${sufixo}`;

/** Agrupa as unidades por condomínio, preservando a ordem em que a RPC as
 *  devolveu (condomínio → torre → unidade).
 *
 *  Exportada para teste: é a única regra desta tela que erra em silêncio. Com
 *  duas unidades no mesmo prédio, um agrupamento errado renderiza dois cabeçalhos
 *  iguais — e ninguém olha um print procurando cabeçalho repetido. Defensoria e
 *  Reginaldo têm 3 unidades cada, então é o caso comum, não a exceção. */
export function agruparPorCondominio(unidades: PortalUnidadeCondominio[]) {
    const mapa = new Map<string, {
        id: string; nome: string; code: string | null; cnpj: string | null;
        unidades: PortalUnidadeCondominio[];
    }>();
    for (const u of unidades) {
        const atual = mapa.get(u.condominioId);
        if (atual) atual.unidades.push(u);
        else mapa.set(u.condominioId, {
            id: u.condominioId, nome: u.condominioNome, code: u.condominioCode, cnpj: u.condominioCnpj, unidades: [u],
        });
    }
    return [...mapa.values()];
}

/** A fração vem em decimal e é lida em porcentagem. 4 casas porque é o que a
 *  convenção registra — arredondar faria a soma das unidades não fechar 100%.
 *  Exportada junto com o agrupamento: já houve um erro de escala de 100× neste
 *  domínio (frações salvas como 0,0833 em campo de %). */
export function fracaoParaPercentual(v: number | null | undefined): string {
    if (v == null) return '—';
    return `${(v * 100).toLocaleString('pt-BR', { minimumFractionDigits: 4, maximumFractionDigits: 4 })}%`;
}

/** As seções da aba, na ordem pedida pelo usuário em 24/09/2026
 *  ("transforme cada painel em uma aba"). Os rótulos são os que ele escreveu —
 *  não encurtar: o `PortalTabs` rola na horizontal quando não cabe.
 *  "Assembleias" entrou em 26/11/2026 entre Avisos e Documentos (plano
 *  2026-11-25-condominio-assembleias-votacoes, Task A8) — o painel mora em
 *  `./AssembleiasCondominio.tsx`.
 *
 *  `curto` é o rótulo no MENU LATERAL do link público (13/10/2026: assuntos
 *  diferentes viram subitens do grupo "Condomínio", não abas — guia §19). Lá o
 *  cabeçalho do grupo já diz "do condomínio"; repetir o sufixo em cada subitem
 *  seria o sintoma que a mudança veio tirar. */
export const ABAS_CONDOMINIO = [
    { id: 'dados', label: 'Dados Gerais', curto: 'Dados gerais' },
    { id: 'avisos', label: 'Avisos', curto: 'Avisos' },
    { id: 'assembleias', label: 'Assembleias', curto: 'Assembleias' },
    { id: 'documentos', label: 'Documentos do condomínio', curto: 'Documentos' },
    { id: 'financeiro', label: 'Financeiro do condomínio', curto: 'Financeiro' },
    { id: 'manutencao', label: 'Manutenção do prédio', curto: 'Manutenção' },
    { id: 'equipamentos', label: 'Equipamentos do prédio', curto: 'Equipamentos' },
] as const;
const ABAS = ABAS_CONDOMINIO;

export type AbaCondominio = typeof ABAS[number]['id'];

/** Aba salva que não existe mais (id aposentado, lixo de outra versão) cairia
 *  num render SEM painel nenhum e sem aba ativa — tela branca por um valor que
 *  ninguém lembra de ter gravado. Exportada porque erra exatamente do jeito que
 *  este arquivo já decidiu testar: em silêncio. */
export const resolverAba = (salva: string | null | undefined): AbaCondominio =>
    ABAS.some(a => a.id === salva) ? (salva as AbaCondominio) : 'dados';

/** Cabeçalho de seção dentro do card de abas: o rótulo da aba já diz o nome, então
 *  aqui fica só o que ele não carrega — a frase que explica o que a seção mostra. */
const Descricao: React.FC<{ icone: React.ReactNode; children: React.ReactNode }> = ({ icone, children }) => (
    <p className="flex items-center gap-2 text-sm text-gray-500 mb-5">
        <span className="text-[#E1553C]">{icone}</span>
        {children}
    </p>
);

/** Estado vazio §12. Empilhado, era uma linha cinza no meio da pilha; virando
 *  aba, é a tela inteira daquela aba — então ganha o ritmo do §12. */
const Vazio: React.FC<{ icone: React.ReactNode; titulo: string; texto?: string }> = ({ icone, titulo, texto }) => (
    <div className="text-center py-12">
        <span className="inline-block text-gray-300 mb-4">{icone}</span>
        <h3 className="text-lg font-bold text-gray-900 mb-2">{titulo}</h3>
        {texto && <p className="text-sm text-gray-500 max-w-md mx-auto">{texto}</p>}
    </div>
);

type Grupo = ReturnType<typeof agruparPorCondominio>[number];

/* ⚠️ Os seis painéis são declarados AQUI, no escopo do módulo — nunca dentro de
   `CondominioTab`. Componente declarado dentro do pai é um tipo novo a cada
   render: o React desmonta e remonta, e o estado interno some. `PainelDocumentos`
   guarda a mensagem de erro, e o pai re-renderiza toda vez que `onMarcarLido`
   atualiza os avisos lá no `ClientArea`. */

// ── Dados Gerais ─────────────────────────────────────────────────────────────
export const PainelDadosGerais: React.FC<{ grupos: Grupo[] }> = ({ grupos }) => (
    <div className="space-y-6">
        {grupos.map((cond: Grupo) => (
            <div key={cond.id}>
                {/* Sem banner colorido (pedido do usuário em 24/09/2026): a faixa
                    coral repetia, em tamanho de outdoor, o que a linha acima das
                    abas já diz. Fica a identificação em texto — e, com um único
                    condomínio, nem ela: aí a linha de cima basta (§18). */}
                {grupos.length > 1 && (
                    <div data-tour="condominio-dados-grupo" className="flex items-center gap-2 mb-3 pb-2 border-b border-gray-100">
                        <Building2 className="w-4 h-4 text-gray-400" />
                        <h2 className="text-sm font-semibold text-gray-900">{cond.nome}</h2>
                        <span className="text-xs text-gray-400">
                            {cond.unidades.length === 1 ? '1 unidade' : `${cond.unidades.length} unidades`}
                            {cond.cnpj ? ` · CNPJ ${cond.cnpj}` : ''}
                        </span>
                    </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {cond.unidades.map((u: PortalUnidadeCondominio) => (
                        <div key={u.unitId} data-tour="condominio-dados-unidade" className="rounded-[10px] border border-gray-100 bg-gray-50/40 p-5">
                            <div className="flex items-start justify-between gap-3">
                                <div>
                                    <h3 className="text-base font-bold text-gray-900">{u.unidade}</h3>
                                    <p className="text-sm text-gray-500 mt-0.5">
                                        {[u.torre, u.pavimento != null ? `Pavimento ${u.pavimento}` : null, u.tipologia]
                                            .filter(Boolean).join(' · ') || '—'}
                                    </p>
                                </div>
                                <div data-tour="condominio-dados-fracao" className="text-right shrink-0">
                                    <p className="text-xs text-gray-400">Fração ideal</p>
                                    <p className="text-sm font-semibold text-gray-900 flex items-center gap-1 justify-end">
                                        <Scale className="w-3.5 h-3.5 text-gray-400" />
                                        {fracaoParaPercentual(u.fracaoIdeal)}
                                    </p>
                                </div>
                            </div>

                            <div data-tour="condominio-dados-papel" className="grid grid-cols-2 gap-3 mt-4 pt-4 border-t border-gray-100">
                                <div>
                                    <p className="text-xs text-gray-400">Área privativa</p>
                                    <p className="text-sm font-medium text-gray-700">{numero(u.areaPrivativa, ' m²')}</p>
                                </div>
                                <div>
                                    <p className="text-xs text-gray-400">
                                        {u.papeis.length === 1 ? 'Seu papel' : 'Seus papéis'}
                                    </p>
                                    <p className="text-sm font-medium text-gray-700">
                                        {u.papeis.map(papel).join(', ') || '—'}
                                    </p>
                                </div>
                            </div>

                            {/* Quem mais consta. Só papel e nome — o portal não expõe
                                documento nem contato de terceiro. */}
                            {u.ocupacoes.length > 0 && (
                                <div data-tour="condominio-dados-ocupantes" className="mt-4 pt-4 border-t border-gray-100">
                                    <p className="text-xs text-gray-400 flex items-center gap-1.5 mb-2">
                                        <Users className="w-3.5 h-3.5" /> Quem consta na unidade
                                    </p>
                                    <ul className="space-y-1">
                                        {u.ocupacoes.map((o, i) => (
                                            <li key={`${o.papel}-${o.nome}-${i}`} className="text-sm text-gray-600">
                                                <span className="text-gray-400">{papel(o.papel)}:</span> {o.nome}
                                            </li>
                                        ))}
                                    </ul>
                                </div>
                            )}
                        </div>
                    ))}
                </div>
            </div>
        ))}
    </div>
);

// Os seis painéis são exportados desde 20/10/2026: o Portal do Síndico
// (components/sindico/SindicoPortal.tsx) os reusa com o payload dele, que tem o
// mesmo formato. Acréscimo só do síndico entra por prop opcional, com o padrão
// desligado — o morador continua vendo exatamente o que via.

// ── Avisos ───────────────────────────────────────────────────────────────────
export const PainelAvisos: React.FC<{
    avisos: PortalAvisoCondominio[];
    multi: boolean;
    naoLidos: number;
    onMarcarLido?: (avisoId: string) => void;
}> = ({ avisos, multi, naoLidos, onMarcarLido }) => (
    <div>
        <div data-tour="condominio-avisos-contador">
        <Descricao icone={<Megaphone className="w-4 h-4" />}>
            Comunicados da administração do condomínio
            {naoLidos > 0 && (
                <span className="font-semibold text-[#C24428]">
                    · {naoLidos} {naoLidos === 1 ? 'não lido' : 'não lidos'}
                </span>
            )}
        </Descricao>
        </div>
        {avisos.length === 0 ? (
<Vazio
    icone={<Megaphone className="w-12 h-12" />}
    titulo="Nenhum aviso publicado"
    texto="Quando a administração publicar um comunicado, ele aparece aqui."
/>
        ) : (
            <div data-tour="condominio-avisos-lista" className="space-y-3">
                {avisos.map((a: PortalAvisoCondominio) => (
                    <div
                        key={a.id}
                        data-tour="condominio-aviso"
                        onClick={() => { if (!a.lido) onMarcarLido?.(a.id); }}
                        /* Sem `onMarcarLido` (prévia do síndico) o card não é clicável:
                           cursor de mão que não faz nada é promessa falsa. */
                        className={`rounded-[10px] border p-5 transition-all ${
                            a.lido || !onMarcarLido
                                ? 'border-gray-100 bg-white'
                                : 'border-indigo-100 bg-indigo-50/40 cursor-pointer hover:bg-indigo-50/70'
                        }`}
                    >
                        <div className="flex items-start justify-between gap-3">
                            <h3 className="text-base font-bold text-gray-900">{a.titulo}</h3>
                            {a.lido ? (
                                <span className="text-xs text-gray-400 flex items-center gap-1 shrink-0">
                                    <Check className="w-3.5 h-3.5" /> Lido
                                </span>
                            ) : (
                                <span className="text-xs font-semibold text-indigo-600 shrink-0">Não lido</span>
                            )}
                        </div>
                        <p className="text-sm text-gray-600 mt-2 whitespace-pre-line">{a.corpo}</p>
                        <p data-tour="condominio-aviso-categoria" className="text-xs text-gray-400 mt-3">
                            <span className={COR_CATEGORIA[a.categoria] ?? 'text-gray-500'}>
                                {CATEGORIA_LABEL[a.categoria] ?? a.categoria}
                            </span>
                            {' · '}{data(a.publicadoEm)}
                            {multi ? ` · ${a.condominioNome}` : ''}
                        </p>
                    </div>
                ))}
            </div>
        )}
    </div>
);

// ── Documentos do condomínio ─────────────────────────────────────────────────
export const PainelDocumentos: React.FC<{
    documentos: PortalCondominio['documentos'];
    multi: boolean;
    onResolverDocumento?: (documentoId: string) => Promise<string>;
    /** Portal do Síndico: ele vê também os documentos que o morador não vê
     *  (`visivelPortal = false`), e a linha diz isso. */
    marcarInternos?: boolean;
}> = ({ documentos, multi, onResolverDocumento, marcarInternos = false }) => {
    const [erroDocumento, setErroDocumento] = React.useState<string | null>(null);

    /**
     * Documento ENVIADO vem com `url` nula: o arquivo mora em bucket privado e o
     * endereço nasce assinado, na hora. Só link externo abre direto.
     *
     * A aba é aberta JÁ no clique, ainda em branco, porque `window.open` depois
     * de um `await` é bloqueado como pop-up.
     */
    const abrirDocumento = async (d: { id: string; url: string | null }) => {
        setErroDocumento(null);
        if (d.url) { window.open(d.url, '_blank', 'noopener'); return; }
        if (!onResolverDocumento) {
            setErroDocumento('Este documento não pode ser aberto por aqui.');
            return;
        }
        const janela = window.open('', '_blank');
        try {
            const url = await onResolverDocumento(d.id);
            if (janela) janela.location.href = url;
            else window.open(url, '_blank', 'noopener');
        } catch (e: any) {
            janela?.close();
            setErroDocumento(e?.message || 'Não foi possível abrir o documento.');
        }
    };

    return (
        <div>
            <Descricao icone={<FileText className="w-4 h-4" />}>
                Convenção, regulamento interno e atas
            </Descricao>
            {documentos.length === 0 ? (
<Vazio
    icone={<FileText className="w-12 h-12" />}
    titulo="Nenhum documento publicado"
    texto="Convenção, regulamento e atas aparecem aqui quando a administração os publicar."
/>
            ) : (
                <div data-tour="condominio-documentos-lista" className="space-y-2">
                    {documentos.map(d => (
                        /* Botão, e não <a href>: arquivo enviado tem `url`
                           nula, e o React OMITE o atributo — a âncora fica
                           sem href, deixa de ser link, e o clique não faz
                           nada nem reclama. Era esse o defeito. */
                        <button
                            key={d.id}
                            type="button"
                            data-tour="condominio-documento"
                            onClick={() => abrirDocumento(d)}
                            className="w-full text-left flex items-center justify-between gap-3 rounded-[1rem] border border-gray-100 p-4 hover:border-indigo-200 hover:bg-indigo-50/30 transition-all"
                        >
                            <div className="min-w-0">
                                <p className="text-sm font-semibold text-gray-900 truncate">{d.titulo}</p>
                                <p className="text-xs text-gray-400 mt-0.5">
                                    {CATEGORIA_DOC[d.categoria] ?? d.categoria}
                                    {d.descricao ? ` · ${d.descricao}` : ''}
                                    {multi ? ` · ${d.condominioNome}` : ''}
                                    {marcarInternos && (d as { visivelPortal?: boolean }).visivelPortal === false
                                        ? ' · interno (moradores não veem)' : ''}
                                </p>
                            </div>
                            <ExternalLink className="w-4 h-4 text-gray-400 shrink-0" />
                        </button>
                    ))}
                </div>
            )}

            {erroDocumento && (
                <p className="text-sm text-red-600 mt-3">{erroDocumento}</p>
            )}
        </div>
    );
};

// ── Financeiro do condomínio ─────────────────────────────────────────────────
/* O rateio INTEIRO, com a cota de todas as unidades — decisão do usuário em
   23/09/2026 entre "só a minha", "minha + despesas" e "tudo": transparência de
   assembleia. A cota de quem está olhando vem marcada (`minha`). */
/** Os comprovantes de um rateio, já assinados — quem sabe a identidade do
 *  portal (token × cliente logado) é a tela dona. */
type ResolverComprovantes = (rateioId: string) => Promise<{ despesaId: string; url: string; nome: string }[]>;

/** Baixar a competência em PDF. O documento é montado no navegador, a partir
 *  do payload que a aba já recebeu — não há arquivo guardado em bucket que
 *  envelheceria enquanto o rateio é corrigido. A única chamada nova é a dos
 *  comprovantes, e só quando a caixa está marcada. */
const BotaoPdfDoRateio: React.FC<{ rateio: PortalRateioCondominio; onResolverComprovantes?: ResolverComprovantes }> = ({ rateio, onResolverComprovantes }) => {
    const [gerando, setGerando] = React.useState(false);
    const [erro, setErro] = React.useState<string | null>(null);
    // O que aconteceu com os anexos, dito na linha do botão — o portal não tem
    // toast, e o condômino não pode descobrir só na última página do PDF que o
    // boleto que ele queria conferir não veio.
    const [aviso, setAviso] = React.useState<string | null>(null);
    // Marcado por padrão, como no relatório do síndico (pedido de 26/09/2026):
    // o comprovante é a prova do número, e é ela que o condômino quer conferir.
    const [comComprovantes, setComComprovantes] = React.useState(true);
    const [progresso, setProgresso] = React.useState<string | null>(null);
    // Sem resolvedor (a prévia do síndico) ou sem despesa, a caixa não muda
    // nada — e caixa que não muda nada só ensina a ignorar a caixa.
    const podeAnexar = !!onResolverComprovantes && rateio.despesas.length > 0;

    const baixar = async () => {
        setGerando(true);
        setErro(null);
        setAviso(null);
        try {
            // Os comprovantes vêm ANTES do PDF. Se a busca falhar, o PDF sai
            // sem anexo, dizendo — melhor que não sair.
            let assinados = new Map<string, { url: string; nome: string }>();
            let falhaAoBuscar: string | null = null;
            if (podeAnexar && comComprovantes) {
                setProgresso('Buscando comprovantes...');
                try {
                    const lista = await onResolverComprovantes!(rateio.id);
                    assinados = new Map(lista.map(c => [c.despesaId, { url: c.url, nome: c.nome }]));
                } catch (e: any) {
                    falhaAoBuscar = e?.message || 'não foi possível buscar os comprovantes';
                }
            }

            const r = await baixarRelatorioRateioPdf(montarRelatorioRateio({
                condominio: rateio.condominioNome,
                numero: rateio.numero,
                competencia: rateio.competencia,
                // "Ordinário", e não o "Taxa ordinária" do card acima: o
                // documento é o MESMO que o síndico baixa, e o mesmo campo não
                // pode sair com duas palavras em duas mãos.
                tipo: rateio.tipo === 'EXTRAORDINARIO' ? 'Extraordinário' : 'Ordinário',
                criterio: CRITERIO_LABEL[rateio.criterio as CriterioRateio] ?? rateio.criterio,
                // O mesmo vocabulário da tela: "Prévia" e não "Rascunho", porque
                // é o que o condômino lê no cabeçalho do card acima.
                status: rateio.status === 'RASCUNHO' ? 'Rascunho' : 'Fechado',
                fechadoEm: rateio.fechadoEm,
                totalDespesas: rateio.totalDespesas,
                totalRateado: rateio.totalRateado,
                despesas: rateio.despesas.map(d => ({
                    descricao: rotuloDeDespesa(d.descricao) ?? 'Despesa sem descrição',
                    valor: d.valor,
                    // A MESMA regra do admin: cadastrado antes do texto cru, e
                    // o cru podado. A RPC manda os dois campos justamente para
                    // a decisão ficar num lugar só.
                    fornecedor: rotuloDeFornecedor(d.fornecedorCadastrado, d.fornecedorCru),
                    documento: assinados.get(d.id) ?? null,
                })),
                cotas: rateio.cotas.map(c => ({
                    unidade: [c.torre, c.unidade].filter(Boolean).join(' · ') || '—',
                    pagador: c.pessoa,
                    valor: c.valor,
                    observacao: null,
                    // A cota de quem está lendo vai destacada também no PDF.
                    minha: c.minha,
                })),
            }), {
                comComprovantes: assinados.size > 0,
                aoProgredir: (feito, total) => setProgresso(`Anexando ${feito} de ${total}...`),
            });

            if (podeAnexar && comComprovantes) {
                if (falhaAoBuscar) {
                    setAviso(`PDF baixado sem os comprovantes: ${falhaAoBuscar}.`);
                } else if (assinados.size === 0) {
                    setAviso('Nenhuma despesa deste rateio tem comprovante anexado.');
                } else if (r.falhas.length > 0) {
                    setAviso(`${r.anexados} comprovante(s) anexado(s); ${r.falhas.length} não entrou/entraram — o motivo está na última página.`);
                }
            }
        } catch (e: any) {
            // O portal não tem toast: o erro fica na linha do botão, senão o
            // clique não faz nada e o condômino conclui que o site quebrou.
            setErro(e?.message || 'Não foi possível gerar o PDF.');
        } finally {
            setGerando(false);
            setProgresso(null);
        }
    };

    return (
        <div className="flex flex-col items-end gap-1">
            <div className="flex flex-wrap items-center justify-end gap-x-3 gap-y-2">
                {/* Na MESMA linha do botão que ela governa — opção de download
                    longe do download não é lida. */}
                {podeAnexar && (
                    <label data-tour="condominio-rateio-comprovantes" className="flex items-center gap-2 cursor-pointer select-none whitespace-nowrap">
                        <input
                            type="checkbox"
                            checked={comComprovantes}
                            disabled={gerando}
                            onChange={e => setComComprovantes(e.target.checked)}
                            className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer disabled:opacity-40"
                        />
                        <span className="text-sm font-normal text-gray-700">Incluir os comprovantes</span>
                    </label>
                )}
                <button
                    type="button"
                    data-tour="condominio-rateio-pdf"
                    onClick={baixar}
                    disabled={gerando}
                    className="flex items-center gap-1.5 h-8 px-3 shrink-0 whitespace-nowrap rounded-[6px] border border-gray-200 bg-white text-[13px] font-medium text-gray-700 hover:bg-gray-50 transition-all disabled:opacity-50"
                >
                    <Download className="w-[15px] h-[15px]" />
                    {/* Contar em voz alta: anexar leva segundos, e um botão
                        parado lê como travado. */}
                    {gerando ? (progresso ?? 'Gerando...') : 'Baixar PDF'}
                </button>
            </div>
            {erro && <span className="text-xs text-red-600">{erro}</span>}
            {aviso && <span className="text-xs text-amber-700">{aviso}</span>}
        </div>
    );
};

/** As competências que TÊM rateio, da mais recente para a mais antiga, sem
 *  repetir. `competencia` é DATE ISO ('2026-08-01'), então comparar texto já
 *  ordena por data — sem `new Date`, que o fuso desloca (ver `competencia()`). */
export function competenciasDosRateios(rateios: Pick<PortalRateioCondominio, 'competencia'>[]): string[] {
    return [...new Set(rateios.map(r => r.competencia))].sort((a, b) => b.localeCompare(a));
}

/** Uma competência por vez (13/10/2026). Empilhados, os rateios de todos os
 *  meses viravam uma rolagem sem fim, e o mês que importa — o atual — ficava
 *  igual aos outros.
 *
 *  ⚠️ `<select>` das competências que EXISTEM, e não o campo de mês livre da
 *  tela do síndico (`condominio/FinanceiroTab`). Lá o campo livre é de
 *  propósito: o síndico precisa alcançar o mês que tem despesa e ainda não tem
 *  rateio, para criá-lo. Aqui o condômino só tem o que ver onde há rateio
 *  publicado — um mês livre o levaria a uma tela vazia, achando que o sistema
 *  perdeu a cobrança dele. */
export const PainelFinanceiro: React.FC<{
    rateios: PortalRateioCondominio[];
    multi: boolean;
    onResolverComprovantes?: ResolverComprovantes;
    /** Portal do Síndico: o destaque é o total rateado do prédio, não "Sua
     *  cota" — o síndico olha a prestação de contas, não a própria conta
     *  (com "Sua cota" ele via R$ 0,00 quando não mora no prédio). */
    visaoDoSindico?: boolean;
}> = ({ rateios, multi, onResolverComprovantes, visaoDoSindico = false }) => {
    const competencias = React.useMemo(() => competenciasDosRateios(rateios), [rateios]);
    const [escolhida, setEscolhida] = React.useState<string | null>(null);
    // Escolha que sumiu da lista (dados recarregados) cai na mais recente.
    const atual = escolhida && competencias.includes(escolhida) ? escolhida : competencias[0];
    const idx = competencias.indexOf(atual);
    // A lista vem da mais recente para a mais antiga: "anterior" é idx + 1.
    const anterior = competencias[idx + 1];
    const seguinte = idx > 0 ? competencias[idx - 1] : undefined;
    const doMes = rateios.filter(r => r.competencia === atual);

    return (
    <div>
        <Descricao icone={<Wallet className="w-4 h-4" />}>
            Despesas do prédio e o rateio entre as unidades
        </Descricao>
        {competencias.length > 0 && (
            <div data-tour="condominio-competencia" className="flex items-center gap-2 mb-4">
                <label htmlFor="portal-competencia" className="text-xs font-semibold text-slate-500 whitespace-nowrap">
                    Competência
                </label>
                <button
                    type="button"
                    onClick={() => anterior && setEscolhida(anterior)}
                    disabled={!anterior}
                    aria-label="Competência anterior"
                    title={anterior ? `Ver ${competencia(anterior)}` : 'Não há rateio publicado antes desta competência'}
                    className="h-9 w-9 flex items-center justify-center rounded-[6px] border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                >
                    <ChevronLeft className="w-4 h-4" />
                </button>
                <select
                    id="portal-competencia"
                    value={atual}
                    onChange={e => setEscolhida(e.target.value)}
                    className="h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 transition-all enabled:hover:border-gray-400"
                >
                    {competencias.map(c => <option key={c} value={c}>{competencia(c)}</option>)}
                </select>
                <button
                    type="button"
                    onClick={() => seguinte && setEscolhida(seguinte)}
                    disabled={!seguinte}
                    aria-label="Próxima competência"
                    title={seguinte ? `Ver ${competencia(seguinte)}` : 'Esta é a competência mais recente com rateio'}
                    className="h-9 w-9 flex items-center justify-center rounded-[6px] border border-gray-200 bg-white text-gray-600 hover:bg-gray-50 transition-all disabled:opacity-40 disabled:cursor-not-allowed"
                >
                    <ChevronRight className="w-4 h-4" />
                </button>
            </div>
        )}
        {rateios.length === 0 ? (
            <Vazio
                icone={<Wallet className="w-12 h-12" />}
                titulo="Nenhum rateio publicado"
                texto="Assim que a administração fechar a competência, o rateio aparece aqui."
            />
        ) : (
            <div className="space-y-4">
                {/* Mais de um rateio no mesmo mês é normal: ordinária +
                    extraordinária, ou dois prédios da mesma pessoa. */}
                {doMes.map((r: PortalRateioCondominio) => (
                    <div key={r.id} className="rounded-[10px] border border-gray-100 overflow-hidden">
                        <div className="bg-gray-50/60 px-5 py-3 flex flex-wrap items-center justify-between gap-2 border-b border-gray-100">
                            <div data-tour="condominio-rateio-cabecalho">
                                <p className="text-base font-bold text-gray-900">
                                    Competência {competencia(r.competencia)}
                                    {r.numero ? <span className="text-sm font-normal text-gray-400"> · {r.numero}</span> : null}
                                </p>
                                <p className="text-xs text-gray-500 mt-0.5">
                                    {/* O TIPO importa para quem lê: despesa extraordinária
                                        costuma ser do proprietário, a ordinária do
                                        inquilino — e a mesma tela serve aos dois. */}
                                    Taxa {(LABEL_TIPO_RATEIO[r.tipo] ?? r.tipo).toLowerCase()}
                                    {' · rateada por '}
                                    {(CRITERIO_LABEL[r.criterio as CriterioRateio] ?? r.criterio).toLowerCase()}
                                    {multi ? ` · ${r.condominioNome}` : ''}
                                </p>
                            </div>
                            {/* No celular o grupo QUEBRA como bloco (situação numa
                                linha, caixa + botão na outra) em vez de espremer
                                cada rótulo em três linhas. */}
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                                {/* §8 — texto colorido, sem pílula. Rascunho é PRÉVIA: o número
                                    ainda pode mudar, e omitir isso seria pior que não mostrar. */}
                                {r.status === 'RASCUNHO' ? (
                                    <span data-tour="condominio-rateio-status" className="text-sm font-normal text-amber-600 whitespace-nowrap">Prévia — pode mudar</span>
                                ) : (
                                    <span data-tour="condominio-rateio-status" className="text-sm font-normal text-emerald-600 whitespace-nowrap">
                                        Fechado{r.fechadoEm ? ` em ${data(r.fechadoEm.slice(0, 10))}` : ''}
                                    </span>
                                )}
                                <BotaoPdfDoRateio rateio={r} onResolverComprovantes={onResolverComprovantes} />
                            </div>
                        </div>

                        <div className="p-5 space-y-5">
                            <div data-tour="condominio-rateio-cota" className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                <div>
                                    <p className="text-xs text-gray-400">Despesas do mês</p>
                                    <p className="text-lg font-bold text-gray-900">{dinheiro(r.totalDespesas)}</p>
                                </div>
                                {visaoDoSindico ? (
                                    <div>
                                        <p className="text-xs text-gray-400">Total rateado</p>
                                        <p className="text-lg font-bold text-indigo-600">{dinheiro(r.totalRateado)}</p>
                                    </div>
                                ) : (
                                    <div>
                                        <p className="text-xs text-gray-400">Sua cota</p>
                                        <p className="text-lg font-bold text-indigo-600">
                                            {dinheiro(r.cotas.filter(c => c.minha).reduce((s2, c) => s2 + Number(c.valor || 0), 0))}
                                        </p>
                                    </div>
                                )}
                            </div>

                            {r.despesas.length > 0 && (
                                <div data-tour="condominio-rateio-despesas">
                                    <p className="text-xs font-semibold text-slate-500 mb-2">O que entrou no rateio</p>
                                    <div className="space-y-1.5">
                                        {r.despesas.map(d => (
                                            <div key={d.id} className="flex items-center justify-between gap-3 text-sm">
                                                <span className="text-gray-600 truncate" title={d.descricao}>
                                                    {rotuloDeDespesa(d.descricao) ?? 'Despesa sem descrição'}
                                                </span>
                                                <span className="text-gray-800 font-medium shrink-0">{dinheiro(d.valor)}</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {r.cotas.length > 0 && (
                                <div data-tour="condominio-rateio-unidades">
                                    <p className="text-xs font-semibold text-slate-500 mb-2">Rateio por unidade</p>
                                    <div className="space-y-1">
                                        {r.cotas.map(c => (
                                            <div
                                                key={c.id}
                                                className={`flex items-center justify-between gap-3 text-sm rounded-[6px] px-2.5 py-1.5 ${
                                                    c.minha ? 'bg-indigo-50/60' : ''
                                                }`}
                                            >
                                                <span className="min-w-0 truncate text-gray-600">
                                                    <span className={c.minha ? 'font-semibold text-gray-900' : ''}>
                                                        {[c.torre, c.unidade].filter(Boolean).join(' · ') || '—'}
                                                    </span>
                                                    {c.pessoa ? <span className="text-gray-400"> · {c.pessoa}</span> : null}
                                                    {c.minha ? <span className="text-indigo-600 font-semibold"> · sua unidade</span> : null}
                                                </span>
                                                <span className={`shrink-0 ${c.minha ? 'font-bold text-indigo-600' : 'font-medium text-gray-800'}`}>
                                                    {dinheiro(c.valor)}
                                                </span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                ))}
            </div>
        )}
    </div>
    );
};

// ── Manutenção do prédio ─────────────────────────────────────────────────────
export const PainelManutencao: React.FC<{
    manutencao: PortalCondominio['manutencao'];
    ordens: PortalCondominio['ordens'];
    multi: boolean;
    /** Portal do Síndico: o custo da OS (o morador não vê — ver o payload). */
    mostrarCusto?: boolean;
}> = ({ manutencao, ordens, multi, mostrarCusto = false }) => (
    <div>
        <Descricao icone={<Wrench className="w-4 h-4" />}>
            O plano da NBR 5674 e as ordens de serviço da administração
        </Descricao>
        {manutencao.length === 0 && ordens.length === 0 ? (
            <Vazio
                icone={<Wrench className="w-12 h-12" />}
                titulo="Nenhum plano de manutenção publicado"
                texto="O plano da NBR 5674 e as ordens de serviço aparecem aqui quando a administração os publicar."
            />
        ) : (
            <div className="space-y-6">
                {manutencao.length > 0 && (
                    <div data-tour="condominio-manutencao-plano">
                        <p className="text-xs font-semibold text-slate-500 mb-2">O que é mantido</p>
                        <div className="space-y-2">
                            {manutencao.map(m => (
                                <div key={m.id} data-tour="condominio-manutencao-item" className="rounded-[10px] border border-gray-100 p-4 flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <p className="text-sm font-semibold text-gray-900">{m.descricao}</p>
                                        <p className="text-xs text-gray-400 mt-0.5">
                                            {m.sistema ? `${m.sistema} · ` : ''}
                                            {periodicidade(m.periodicidadeValor, m.periodicidadeUnidade)}
                                            {multi ? ` · ${m.condominioNome}` : ''}
                                        </p>
                                    </div>
                                    {m.proximoVencimento && (
                                        <span data-tour="condominio-manutencao-proxima" className="text-xs text-gray-500 flex items-center gap-1 shrink-0">
                                            <CalendarClock className="w-3.5 h-3.5" />
                                            {data(m.proximoVencimento)}
                                        </span>
                                    )}
                                </div>
                            ))}
                        </div>
                    </div>
                )}

                {ordens.length > 0 && (
                    <div data-tour="condominio-manutencao-ordens">
                        <p className="text-xs font-semibold text-slate-500 mb-2">Ordens de serviço</p>
                        <div className="space-y-2">
                            {ordens.map(o => (
                                <div key={o.id} data-tour="condominio-ordem" className="rounded-[10px] border border-gray-100 p-4 flex items-start justify-between gap-3">
                                    <div className="min-w-0">
                                        <p className="text-sm font-semibold text-gray-900">{o.descricao}</p>
                                        <p className="text-xs text-gray-400 mt-0.5">
                                            {o.codigo ? `${o.codigo} · ` : ''}
                                            {LABEL_TIPO_ORDEM[o.tipo] ?? o.tipo}
                                            {o.sistema ? ` · ${o.sistema}` : ''}
                                            {o.executadaEm
                                                ? ` · executada em ${data(o.executadaEm)}`
                                                : o.agendadaPara ? ` · agendada para ${data(o.agendadaPara)}` : ''}
                                            {mostrarCusto && (o as { custo?: number | null }).custo != null
                                                ? ` · ${Number((o as { custo?: number | null }).custo).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}`
                                                : ''}
                                        </p>
                                    </div>
                                    <span data-tour="condominio-ordem-situacao" className={`text-sm font-normal shrink-0 ${COR_SITUACAO_ORDEM[o.situacao] ?? 'text-gray-600'}`}>
                                        {LABEL_SITUACAO_ORDEM[o.situacao] ?? o.situacao}
                                    </span>
                                </div>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        )}
    </div>
);

// ── Equipamentos do prédio ───────────────────────────────────────────────────
/* Sem valor de compra, fornecedor nem número de série — a garantia entra porque
   é o que o condômino tem interesse em cobrar. */
/** Rótulo de um campo da ficha. Campo vazio some — ficha de cadastro cheia de
 *  "—" faz o olho procurar informação onde não há. */
const CampoFicha: React.FC<{ rotulo: string; valor?: React.ReactNode; bruto?: unknown }> = ({ rotulo, valor, bruto }) => {
    const conteudo = valor ?? (bruto as React.ReactNode);
    const referencia = bruto !== undefined ? bruto : valor;
    if (referencia === null || referencia === undefined || referencia === '') return null;
    return (
        <div className="space-y-1.5">
            <p className="text-xs font-semibold text-slate-500">{rotulo}</p>
            <p className="text-sm text-gray-900">{conteudo}</p>
        </div>
    );
};

/** Situação do bem, no vocabulário de Gestão de Ativos (`types/assets.ts`). O
 *  banco guarda `em_uso`, `baixado`… — sem isto o condômino lê a chave crua. */
const LABEL_SITUACAO_ATIVO: Record<string, string> = {
    disponivel: 'Disponível', em_uso: 'Em uso', manutencao: 'Em manutenção',
    ocioso: 'Ocioso', baixado: 'Baixado',
};

/** Chave do banco (`sistema_predial`) vira texto ("Sistema predial"). Serve de
 *  rede para valor novo que ninguém mapeou — melhor um rótulo derivado do que
 *  um identificador com underline no meio da ficha. */
const humanizar = (v: string | null) => {
    if (!v) return null;
    const t = v.replace(/_/g, ' ').trim();
    return t.charAt(0).toUpperCase() + t.slice(1);
};

/** Meses viram anos quando fecham: "240 meses" não se lê, "20 anos" sim. */
const vidaUtil = (meses: number | null) => {
    if (meses == null) return null;
    if (meses % 12 === 0) {
        const anos = meses / 12;
        return `${anos} ${anos === 1 ? 'ano' : 'anos'}`;
    }
    return `${meses} ${meses === 1 ? 'mês' : 'meses'}`;
};

/**
 * A ficha do bem — os mesmos campos de Gestão de Ativos › Ativos Patrimoniais,
 * a pedido do usuário (24/09/2026). Painel lateral, não modal: REGRA #4 /
 * UI_PATTERNS — modal central é para interrupção crítica, e aqui a pessoa está
 * consultando. Malha do §30.
 */
const FichaDoEquipamento: React.FC<{ ativo: PortalAtivoCondominio | null; multi: boolean; onClose: () => void }> = ({ ativo, multi, onClose }) => (
    <Sheet open={!!ativo} onClose={onClose} size="lg">
        <SheetHeader onClose={onClose}>
            <div className="flex items-center gap-3">
                <div className="w-9 h-9 bg-[#FDEDE8] rounded-[10px] flex items-center justify-center shrink-0">
                    <Package className="w-4 h-4 text-[#C24428]" />
                </div>
                <div className="min-w-0">
                    <SheetTitle>{ativo?.nome ?? 'Equipamento'}</SheetTitle>
                    <SheetDescription>
                        {[ativo?.sistema, multi ? ativo?.condominioNome : null].filter(Boolean).join(' · ')
                            || 'Ficha do equipamento'}
                    </SheetDescription>
                </div>
            </div>
        </SheetHeader>

        <SheetPanel className="p-4 md:p-6">
            {ativo && (
                <div className="bg-white p-6 rounded-[10px] border border-gray-100 shadow-sm space-y-8">
                    {/* Só URL absoluta: `opura_assets.image_url` também guarda caminho
                        de bucket privado, que aqui viraria imagem quebrada com o alt
                        exposto. E, se mesmo assim falhar, o elemento se apaga em vez
                        de deixar o ícone de foto rasgada na ficha. */}
                    {ativo.imagemUrl && /^https?:\/\//.test(ativo.imagemUrl) && (
                        <img
                            src={ativo.imagemUrl}
                            alt={ativo.nome}
                            onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                            className="w-full max-h-56 object-cover rounded-[10px] border border-gray-100"
                        />
                    )}

                    <div className="space-y-4">
                        <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
                            <Package className="w-4 h-4 text-[#C24428]" />
                            <h3 className="text-sm font-semibold text-gray-900">Identificação</h3>
                        </div>
                        <div className="grid grid-cols-2 gap-x-6 gap-y-4">
                            <CampoFicha rotulo="Nome do bem" bruto={ativo.nome} />
                            <CampoFicha rotulo="Código patrimonial" bruto={ativo.codigo} />
                            <CampoFicha rotulo="Categoria" valor={humanizar(ativo.categoria)} bruto={ativo.categoria} />
                            <CampoFicha rotulo="Subcategoria" valor={humanizar(ativo.subcategoria)} bruto={ativo.subcategoria} />
                            <CampoFicha rotulo="Sistema do prédio" bruto={ativo.sistema} />
                            <CampoFicha
                                rotulo="Situação"
                                valor={LABEL_SITUACAO_ATIVO[ativo.situacao ?? ''] ?? humanizar(ativo.situacao)}
                                bruto={ativo.situacao}
                            />
                            <CampoFicha rotulo="Marca" bruto={ativo.marca} />
                            <CampoFicha rotulo="Modelo" bruto={ativo.modelo} />
                            <CampoFicha rotulo="Nº de série" bruto={ativo.numeroSerie} />
                            <CampoFicha rotulo="Localização" bruto={ativo.localizacao} />
                        </div>
                    </div>

                    <div className="space-y-4">
                        <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
                            <CalendarClock className="w-4 h-4 text-[#C24428]" />
                            <h3 className="text-sm font-semibold text-gray-900">Aquisição e garantia</h3>
                        </div>
                        <div className="grid grid-cols-2 gap-x-6 gap-y-4">
                            <CampoFicha rotulo="Data de aquisição" valor={data(ativo.dataAquisicao)} bruto={ativo.dataAquisicao} />
                            <CampoFicha rotulo="Valor de aquisição" valor={dinheiro(ativo.valorAquisicao)} bruto={ativo.valorAquisicao} />
                            <CampoFicha rotulo="Vida útil" valor={vidaUtil(ativo.vidaUtilMeses)} bruto={ativo.vidaUtilMeses} />
                            <CampoFicha rotulo="Valor residual" valor={dinheiro(ativo.valorResidual)} bruto={ativo.valorResidual} />
                            <CampoFicha rotulo="Garantia do fornecedor até" valor={data(ativo.garantiaAte)} bruto={ativo.garantiaAte} />
                        </div>
                    </div>

                    {ativo.observacoes && (
                        <div className="space-y-4">
                            <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
                                <FileText className="w-4 h-4 text-[#C24428]" />
                                <h3 className="text-sm font-semibold text-gray-900">Observações</h3>
                            </div>
                            <p className="text-sm text-gray-700 whitespace-pre-line">{ativo.observacoes}</p>
                        </div>
                    )}
                </div>
            )}
        </SheetPanel>
    </Sheet>
);

export const PainelEquipamentos: React.FC<{ ativos: PortalCondominio['ativos']; multi: boolean }> = ({ ativos, multi }) => {
    const [aberto, setAberto] = React.useState<PortalAtivoCondominio | null>(null);

    return (
        <div>
            <Descricao icone={<Package className="w-4 h-4" />}>
                Elevadores, bombas e demais ativos, com a garantia do fornecedor
            </Descricao>
            {ativos.length === 0 ? (
                <Vazio
                    icone={<Package className="w-12 h-12" />}
                    titulo="Nenhum equipamento cadastrado"
                    texto="Elevadores, bombas e demais ativos do prédio aparecem aqui."
                />
            ) : (
                <div data-tour="condominio-equipamentos-lista" className="grid grid-cols-1 lg:grid-cols-2 gap-2">
                    {ativos.map(a => (
                        /* Botão, e não <div onClick>: a ficha tem de abrir pelo teclado
                           também, e leitor de tela precisa saber que a linha age. */
                        <button
                            key={a.id}
                            type="button"
                            data-tour="condominio-equipamento"
                            onClick={() => setAberto(a)}
                            className="w-full text-left rounded-[10px] border border-gray-100 p-4 flex items-start justify-between gap-3 hover:border-[#F3D9D1] hover:bg-[#FDEDE8]/40 transition-all"
                        >
                            <div className="min-w-0">
                                <p className="text-sm font-semibold text-gray-900 truncate">{a.nome}</p>
                                <p className="text-xs text-gray-400 mt-0.5 truncate">
                                    {[a.sistema, a.marca, a.modelo].filter(Boolean).join(' · ') || a.categoria || '—'}
                                    {multi ? ` · ${a.condominioNome}` : ''}
                                </p>
                            </div>
                            {a.garantiaAte && (
                                <span data-tour="condominio-equipamento-garantia" className="text-xs text-gray-500 shrink-0">
                                    garantia até {data(a.garantiaAte)}
                                </span>
                            )}
                        </button>
                    ))}
                </div>
            )}

            {/* Sempre montado: é o `open` do Sheet que anima a entrada e a saída. */}
            <FichaDoEquipamento ativo={aberto} multi={multi} onClose={() => setAberto(null)} />
        </div>
    );
};

interface Props {
    dados: PortalCondominio;
    loading: boolean;
    /** Só existe no acesso por link. Sem ele a aba é leitura pura — marcar lido
     *  é ato do morador, e o admin espiando não pode gravar em nome dele. */
    onMarcarLido?: (avisoId: string) => void;
    /** A barra de abas do desktop, injetada pela tela dona (§19.3). */
    desktopTabsBar?: React.ReactNode;
    /** Resolve o endereço de um documento — assinado, quando o arquivo é nosso.
     *  Quem sabe a identidade (token do link × cliente logado) é a tela dona,
     *  como já acontece com `onMarcarLido`. */
    onResolverDocumento?: (documentoId: string) => Promise<string>;
    /** Os comprovantes de um rateio, já assinados, para o PDF anexar. Mesma
     *  identidade de `onResolverDocumento`. Sem ele, o PDF sai sem a caixa de
     *  anexar (é o caso da prévia do síndico). */
    onResolverComprovantes?: ResolverComprovantes;
    /** Aba ativa controlada pela tela dona — quando ela navega pelo menu lateral
     *  (link público, desktop). Sem estes dois, a aba guarda o próprio estado:
     *  é o caso da prévia do síndico, que não tem menu. */
    aba?: AbaCondominio;
    onAbaChange?: (aba: AbaCondominio) => void;
    /** O menu lateral já lista as seções: no desktop a barra de abas some e o
     *  card ganha o nome da seção. No celular ela continua — lá não há menu
     *  lateral, só a barra inferior com um botão "Condomínio". */
    abasNoMenuLateral?: boolean;
    /** Assembleias convocadas/instaladas/encerradas (Task A8). Vêm por RPC
     *  própria, carregada pela tela dona na mesma precedência do condomínio
     *  (token manda; senão o cliente logado). */
    assembleias?: PortalAssembleia[];
    /** A RPC das assembleias ainda não respondeu (a do condomínio é outra). */
    assembleiasLoading?: boolean;
    /** Grava o voto pela SESSÃO (o banco só aceita o proprietário logado). Sem
     *  ele, a cédula fica desligada dizendo por quê. */
    onVotar?: (itemId: string, unitId: string, opcao: OpcaoVoto) => Promise<void>;
}

const CondominioTab: React.FC<Props> = ({ dados, loading, onMarcarLido, desktopTabsBar, onResolverDocumento, onResolverComprovantes, aba, onAbaChange, abasNoMenuLateral = false, assembleias = [], assembleiasLoading = false, onVotar }) => {
    const porCondominio = React.useMemo(
        () => agruparPorCondominio(dados.unidades), [dados.unidades]);

    const naoLidos = dados.avisos.filter(a => !a.lido).length;

    // §3 — a aba escolhida sobrevive a navegação e reload. Mesmo namespace de
    // `clientArea:viewMode`. A prévia do síndico divide a chave com o portal do
    // próprio gestor, de propósito: ele volta na aba em que estava, e é
    // localStorage do navegador dele.
    const [abaSalva, setAbaSalva] = usePersistedState<AbaCondominio>('clientArea:condominioSubtab', 'dados');
    const abaAtiva = resolverAba(aba ?? abaSalva);
    const setAba = onAbaChange ?? setAbaSalva;

    if (loading) {
        return (
            <div className="animate-in fade-in duration-300">
                {desktopTabsBar}
                <div className="bg-white p-6 rounded-[10px] shadow-sm border border-gray-100">
                    <div className="animate-pulse space-y-4">
                        <div className="h-6 bg-gray-100 rounded w-1/3" />
                        <div className="h-24 bg-gray-50 rounded-[10px]" />
                        <div className="h-24 bg-gray-50 rounded-[10px]" />
                    </div>
                </div>
            </div>
        );
    }

    // §12 — estado vazio que DIZ o que houve. A aba é habilitada à mão, então
    // ela pode estar ligada para quem não tem unidade nenhuma; tela em branco
    // deixaria a pessoa achando que o sistema quebrou. Sem barra de abas: seis
    // abas abrindo seis painéis vazios é pior que uma frase que explica.
    if (!dados.unidades.length) {
        return (
            <div className="animate-in fade-in duration-300">
                {desktopTabsBar}
                <div className="bg-white p-6 rounded-[10px] shadow-sm border border-gray-100 text-center">
                    <div className="w-14 h-14 rounded-[1rem] bg-gray-50 flex items-center justify-center mx-auto mb-4">
                        <Building2 className="w-7 h-7 text-gray-300" />
                    </div>
                    <h3 className="text-lg font-bold text-gray-900">Nenhuma unidade de condomínio</h3>
                    <p className="text-sm text-gray-500 mt-1.5 max-w-md mx-auto">
                        Este cadastro não consta como proprietário, inquilino ou responsável
                        financeiro de nenhuma unidade em condomínio. Se isso não estiver
                        certo, fale com a administração.
                    </p>
                </div>
            </div>
        );
    }

    const multi = porCondominio.length > 1;
    // Contador só em Avisos: badge é PENDÊNCIA, não inventário. Seis números
    // cinzas empatam em importância e o único que muda o comportamento de quem
    // lê ("tem coisa nova pra mim") deixaria de saltar. `undefined` e não 0 —
    // o PortalTabs imprime o zero se receber o número.
    const abas = ABAS.map(a => (
        a.id === 'avisos' && naoLidos > 0 ? { ...a, count: naoLidos } : { ...a }
    ));

    return (
        <div className="animate-in fade-in slide-in-from-bottom-4 duration-300 space-y-6">
            {desktopTabsBar}

            {/* ⚠️ O card de abas é renderizado SEMPRE — nunca atrás de
                `{desktopTabsBar && …}`. Na prévia do síndico
                (`condominio/PortalCondominoAdmin`) não existe `desktopTabsBar`, e a
                tela ficaria presa numa aba só. */}
            <div className="bg-white rounded-[10px] border border-gray-100 shadow-sm overflow-hidden">
                {/* Qual prédio estou vendo — agora em TODAS as abas, inclusive
                    "Dados Gerais": o banner coral que dizia isso lá dentro saiu a
                    pedido do usuário (24/09/2026), então esta linha é a única
                    identificação do condomínio na tela. */}
                {/* data-tour: tour do Portal do Cliente (utils/portalHelpDefaults.ts) */}
                <div data-tour="condominio-predio" className={`flex items-center gap-1.5 px-4 pt-3 text-sm text-gray-500 ${abasNoMenuLateral ? 'md:pb-3 md:border-b md:border-[#ECECEF]' : ''}`}>
                    <Building2 className="w-3.5 h-3.5 text-gray-400" />
                    {/* Sem a barra de abas, é esta linha que diz em que seção a
                        pessoa está — o rótulo longo, o que ela escreveu. */}
                    {abasNoMenuLateral && (
                        <span className="hidden md:inline text-gray-900 font-semibold">
                            {ABAS.find(a => a.id === abaAtiva)?.label} ·
                        </span>
                    )}
                    {multi
                        ? `${porCondominio.length} condomínios`
                        : [porCondominio[0].nome,
                           porCondominio[0].unidades.length === 1 ? '1 unidade' : `${porCondominio[0].unidades.length} unidades`,
                           porCondominio[0].cnpj ? `CNPJ ${porCondominio[0].cnpj}` : null,
                          ].filter(Boolean).join(' · ')}
                </div>

                {/* No link, no computador, as seções são subitens do menu lateral
                    (ClientArea) — a mesma âncora está lá. */}
                <div data-tour="condominio-secoes" className={abasNoMenuLateral ? 'md:hidden' : undefined}>
                    <PortalTabs tabs={abas} active={abaAtiva} onChange={(id) => setAba(id as AbaCondominio)} dataTourPrefix="aba-condominio." />
                </div>

                <div data-tour="condominio-conteudo" className="p-4 md:p-6">
                    {abaAtiva === 'dados' && <PainelDadosGerais grupos={porCondominio} />}
                    {abaAtiva === 'avisos' && (
                        <PainelAvisos avisos={dados.avisos} multi={multi} naoLidos={naoLidos} onMarcarLido={onMarcarLido} />
                    )}
                    {abaAtiva === 'assembleias' && (
                        <PainelAssembleias assembleias={assembleias} carregando={assembleiasLoading} multi={multi} onVotar={onVotar} onResolverDocumento={onResolverDocumento} />
                    )}
                    {abaAtiva === 'documentos' && (
                        <PainelDocumentos documentos={dados.documentos} multi={multi} onResolverDocumento={onResolverDocumento} />
                    )}
                    {abaAtiva === 'financeiro' && <PainelFinanceiro rateios={dados.rateios} multi={multi} onResolverComprovantes={onResolverComprovantes} />}
                    {abaAtiva === 'manutencao' && (
                        <PainelManutencao manutencao={dados.manutencao} ordens={dados.ordens} multi={multi} />
                    )}
                    {abaAtiva === 'equipamentos' && <PainelEquipamentos ativos={dados.ativos} multi={multi} />}
                </div>
            </div>
        </div>
    );
};

export default CondominioTab;
