/**
 * MAPA REGULATÓRIO › LEGISLAÇÃO (F5b do gerador de escadas, 16/12/2026).
 *
 * A casa da legislação da Planta Inteligente (decisão do usuário: "o melhor lugar é na planta inteligente, aba Mapa
 * Regulatório; deve valer para todas as plantas de Cambuí; o mesmo para os bombeiros, para todas as plantas de Minas").
 * Uma linha por lei, com ONDE vale:
 * - as transcritas no app (`REGRAS_SEMENTE` e `LEGISLACAO`): só leitura — a fonte é o texto em `docs/normas/`;
 * - os conjuntos da organização (`blueprint_rule_sets`): um por "Vale para" (`nomeDoConjuntoDaOrg`), gravado no texto
 *   `municipio` ("" = todas as plantas, "MG", "Cambuí/MG").
 *
 * Criar e excluir regra da organização mora AQUI (uma operação, um lugar); o editor mostra as que valem na planta, só
 * leitura, com atalho para cá.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { blueprintRuleSetService, type ConjuntoDeRegras } from '../../services/blueprintRuleSetService';
import {
  ESCOPOS_DA_REGRA,
  LEGISLACAO,
  nomeDoConjuntoDaOrg,
  problemasDaRegra,
  REGRAS_SEMENTE,
  ROTULO_DO_ESCOPO,
  textoDoValePara,
  valeParaDoTexto,
  VARIAVEIS_DO_ESCOPO,
  type EscopoDaRegra,
  type Regra,
  type SeveridadeDaRegra,
  type ValePara,
} from '../../utils/blueprintRegras';
import { UF_LIST } from '../../types/company';
import { StandardTable, type StandardTableColumn } from '../ui/StandardTable';
import { Sheet, SheetHeader, SheetPanel, SheetTitle } from '../ui/sheet';
import { useConfirm } from '../ui/confirm';
import CitySearchSelect, { type CitySearchValue } from './CitySearchSelect';

interface Props {
  /** A organização do topo; `null` = "Todas" (lista o que a RLS deixa; não grava). */
  organizationId: string | null;
  /** As sub-abas (Mapas · Legislação), na faixa de cima da tabela. */
  subAbas: React.ReactNode;
  /** O botão "Nova regra" mora no cabeçalho do módulo (linha de botões); a gaveta, aqui. */
  novaRegraAberta: boolean;
  onFecharNovaRegra: () => void;
}

type Origem = 'TRANSCRITA' | 'ORGANIZACAO';
interface LinhaDaLei {
  id: string;
  nome: string;
  valePara: string;
  origem: Origem;
  regras: readonly Regra[];
  conjunto: ConjuntoDeRegras | null;
}

const COLUNAS: StandardTableColumn[] = [
  { key: 'nome', label: 'Lei', width: 380 },
  { key: 'valePara', label: 'Vale para', width: 200 },
  { key: 'regras', label: 'Regras', width: 100 },
  { key: 'origem', label: 'Origem', width: 180 },
];
const COLUNAS_DA_LEI: StandardTableColumn[] = [
  { key: 'artigo', label: 'Artigo', width: 120 },
  { key: 'nome', label: 'Regra', width: 280 },
  { key: 'escopo', label: 'Escopo', width: 110 },
  { key: 'quando', label: 'Quando', width: 220, sortable: false },
  { key: 'expressao', label: 'Conforme se', width: 240, sortable: false },
  { key: 'severidade', label: 'Severidade', width: 100 },
];
const ROTULO_DA_ORIGEM: Record<Origem, string> = { TRANSCRITA: 'Transcrita no app', ORGANIZACAO: 'Da organização' };

/** O "Vale para" de um conjunto da organização, para ler. Texto sem UF não vale em lugar nenhum — a tela diz. */
function valeParaDoConjunto(c: ConjuntoDeRegras): string {
  const v = valeParaDoTexto(c.municipio);
  if (v === undefined) return `${c.municipio} (sem UF: não vale)`;
  return v ? textoDoValePara(v) : 'Todas as plantas';
}

export default function LegislacaoDoMapa({ organizationId, subAbas, novaRegraAberta, onFecharNovaRegra }: Props) {
  const [conjuntos, setConjuntos] = useState<ConjuntoDeRegras[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [aberta, setAberta] = useState<string | null>(null);

  const carregar = useCallback(() => {
    setCarregando(true);
    blueprintRuleSetService
      .list(organizationId)
      .then((c) => {
        setConjuntos(c);
        setErro(null);
      })
      .catch((e) => {
        setConjuntos([]);
        setErro(e instanceof Error ? e.message : String(e));
      })
      .finally(() => setCarregando(false));
  }, [organizationId]);
  useEffect(() => carregar(), [carregar]);

  const linhas = useMemo<LinhaDaLei[]>(
    () => [
      { id: 'semente', nome: 'Regras-base do app (código genérico, NBR 9050, zona urbanística)', valePara: 'Brasil', origem: 'TRANSCRITA', regras: REGRAS_SEMENTE, conjunto: null },
      ...LEGISLACAO.map((l): LinhaDaLei => ({ id: l.id, nome: l.nome, valePara: l.valePara ? textoDoValePara(l.valePara) : 'Brasil', origem: 'TRANSCRITA', regras: l.regras, conjunto: null })),
      ...conjuntos.map((c): LinhaDaLei => ({ id: `org:${c.id}`, nome: c.nome, valePara: valeParaDoConjunto(c), origem: 'ORGANIZACAO', regras: c.regras, conjunto: c })),
    ],
    [conjuntos],
  );
  const linhaAberta = linhas.find((l) => l.id === aberta) ?? null;

  // A lei aberta troca a lista NA PRÓPRIA TELA (com "Voltar"), como o detalhe do mapa: as 6 colunas das regras não
  // cabem num drawer de 672 px, e a regra do app é tela in-flow, não drawer mais largo (ui/sheet.tsx).
  if (linhaAberta) return <RegrasDaLei linha={linhaAberta} onVoltar={() => setAberta(null)} onGravado={carregar} />;

  return (
    <>
      {erro && <p className="mb-2 text-xs text-red-700">Regras da organização indisponíveis: {erro}</p>}
      <StandardTable<LinhaDaLei>
        columns={COLUNAS}
        storageKey="regulatoryMap:legislacao"
        rows={linhas}
        rowKey={(l) => l.id}
        toolbarTop={subAbas}
        searchText={(l) => `${l.nome} ${l.valePara}`}
        searchPlaceholder="Buscar lei ou lugar…"
        loading={carregando}
        onRowClick={(l) => setAberta(l.id)}
        rowLabel={(l) => `Abrir as regras de ${l.nome}`}
        renderCell={(key, l) => {
          switch (key) {
            case 'nome':
              return <span className="text-sm font-medium text-gray-900">{l.nome}</span>;
            case 'valePara':
              return <span className="text-sm text-gray-700">{l.valePara}</span>;
            case 'regras':
              return <span className="text-sm tabular-nums text-gray-700">{l.regras.length}</span>;
            case 'origem':
              return <span className="text-sm text-gray-600">{ROTULO_DA_ORIGEM[l.origem]}</span>;
            default:
              return null;
          }
        }}
        empty={{ title: 'Nenhuma lei' }}
      />
      {novaRegraAberta && <GavetaDaNovaRegra organizationId={organizationId} conjuntos={conjuntos} onFechar={onFecharNovaRegra} onGravado={carregar} />}
    </>
  );
}

function RegrasDaLei({ linha, onVoltar, onGravado }: { linha: LinhaDaLei; onVoltar: () => void; onGravado: () => void }) {
  const confirmar = useConfirm();
  const [erro, setErro] = useState<string | null>(null);
  const c = linha.conjunto;
  const excluir = async (r: Regra) => {
    if (!c) return;
    const ok = await confirmar({ title: `Excluir a regra "${r.nome}"?`, message: 'A regra deixa de ser avaliada nas plantas onde o conjunto vale.', variant: 'danger', confirmLabel: 'Excluir' });
    if (!ok) return;
    try {
      await blueprintRuleSetService.save(c.organizationId, c.nome, c.regras.filter((x) => x.id !== r.id), { municipio: c.municipio, leiReferencia: c.leiReferencia });
      onGravado();
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <button type="button" onClick={onVoltar} aria-label="Voltar para as leis" title="Voltar para as leis" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] text-gray-500 transition-all hover:bg-gray-100 hover:text-gray-900">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <div>
          <h2 className="text-lg font-semibold text-gray-900">{linha.nome}</h2>
          <p className="text-sm text-gray-700">
            Vale para: <strong>{linha.valePara}</strong> · {ROTULO_DA_ORIGEM[linha.origem]}
          </p>
        </div>
      </div>
      {erro && <p className="text-xs text-red-700">{erro}</p>}
      <StandardTable<Regra>
        columns={COLUNAS_DA_LEI}
        storageKey="regulatoryMap:legislacao:regras"
        rows={[...linha.regras]}
        rowKey={(r) => r.id}
        searchText={(r) => `${r.artigo ?? ''} ${r.nome} ${r.expressao} ${r.fonte}`}
        searchPlaceholder="Buscar regra…"
        renderCell={(key, r) => {
          switch (key) {
            case 'artigo':
              return <span className="text-sm text-gray-700">{r.artigo ?? '—'}</span>;
            case 'nome':
              return (
                <span className="text-sm text-gray-800">
                  {r.nome}
                  {r.descricao ? <span className="block text-xs text-gray-600">{r.descricao}</span> : null}
                </span>
              );
            case 'escopo':
              return <span className="text-sm text-gray-700">{ROTULO_DO_ESCOPO[r.escopo]}</span>;
            case 'quando':
              return <span className="font-mono text-xs text-gray-700">{r.quando || 'sempre'}</span>;
            case 'expressao':
              return <span className="font-mono text-xs text-gray-800">{r.expressao}</span>;
            case 'severidade':
              return <span className="text-xs text-gray-700">{r.severidade}</span>;
            default:
              return null;
          }
        }}
        actions={
          c
            ? {
                render: (r) => (
                  <button type="button" onClick={() => void excluir(r)} aria-label={`Excluir a regra ${r.nome}`} title="Excluir a regra" className="rounded-md p-1 pointer-coarse:p-2 text-slate-400 hover:bg-red-50 hover:text-red-700">
                    <Trash2 className="h-4 w-4" />
                  </button>
                ),
              }
            : undefined
        }
        empty={{ title: 'Sem regras' }}
      />
    </div>
  );
}

type TipoDoValePara = 'TODAS' | 'ESTADO' | 'CIDADE';

function GavetaDaNovaRegra({ organizationId, conjuntos, onFechar, onGravado }: { organizationId: string | null; conjuntos: ConjuntoDeRegras[]; onFechar: () => void; onGravado: () => void }) {
  const [nova, setNova] = useState<Regra>({ id: '', nome: '', escopo: 'AMBIENTE', quando: '', expressao: '', severidade: 'ERRO', fonte: '' });
  const [tipo, setTipo] = useState<TipoDoValePara>('TODAS');
  const [uf, setUf] = useState('');
  const [cidade, setCidade] = useState<CitySearchValue | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const valePara: ValePara | undefined =
    tipo === 'TODAS' ? null : tipo === 'ESTADO' ? (uf ? { uf } : undefined) : cidade?.state_code ? { uf: cidade.state_code, cidade: cidade.name } : undefined;
  const problemas = [
    ...problemasDaRegra(nova),
    ...(nova.fonte.trim() ? [] : ['Diga a fonte (lei, decreto, norma).']),
    ...(valePara === undefined ? [tipo === 'ESTADO' ? 'Escolha o estado.' : 'Escolha a cidade.'] : []),
  ];
  // Botão desligado sempre diz por quê.
  const motivo = !organizationId ? 'Escolha uma organização no topo para gravar regras.' : problemas.length > 0 ? problemas.join(' ') : null;

  const salvar = async () => {
    if (!organizationId || problemas.length > 0 || valePara === undefined) return;
    setSalvando(true);
    setErro(null);
    try {
      const nome = nomeDoConjuntoDaOrg(valePara);
      const atual = conjuntos.find((c) => c.organizationId === organizationId && c.nome === nome);
      const regra: Regra = { ...nova, id: `org-${Date.now().toString(36)}`, quando: nova.quando?.trim() || null, nome: nova.nome.trim(), fonte: nova.fonte.trim(), artigo: nova.artigo?.trim() || undefined };
      await blueprintRuleSetService.save(organizationId, nome, [...(atual?.regras ?? []), regra], { municipio: textoDoValePara(valePara) || null, leiReferencia: atual?.leiReferencia ?? null });
      onGravado();
      onFechar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setSalvando(false);
    }
  };

  const campo = 'h-9 rounded-[6px] border border-gray-300 bg-white px-2 text-sm text-gray-900 enabled:hover:border-gray-400';
  const rotulo = 'flex flex-col gap-1 text-xs text-gray-600';
  const opcao = (t: TipoDoValePara, texto: string) => (
    <label className="inline-flex items-center gap-1.5 text-sm text-gray-800">
      <input type="radio" name="vale-para" checked={tipo === t} onChange={() => setTipo(t)} aria-label={texto} />
      {texto}
    </label>
  );
  return (
    <Sheet open onClose={onFechar} size="lg">
      <SheetHeader onClose={onFechar}>
        <SheetTitle>Nova regra da organização</SheetTitle>
      </SheetHeader>
      <SheetPanel className="space-y-4 px-6 py-4">
        <fieldset className="space-y-2">
          <legend className="text-xs text-gray-600">Vale para</legend>
          <div className="flex flex-wrap gap-4">
            {opcao('TODAS', 'Todas as plantas')}
            {opcao('ESTADO', 'Um estado')}
            {opcao('CIDADE', 'Uma cidade')}
          </div>
          {tipo === 'ESTADO' && (
            <label className={rotulo}>
              Estado
              <select value={uf} onChange={(e) => setUf(e.target.value)} aria-label="Estado" className={`${campo} w-32`}>
                <option value="">—</option>
                {UF_LIST.map((u) => (
                  <option key={u} value={u}>{u}</option>
                ))}
              </select>
            </label>
          )}
          {tipo === 'CIDADE' && <CitySearchSelect value={cidade} onChange={setCidade} className="max-w-sm" />}
        </fieldset>
        <div className="grid grid-cols-2 gap-3">
          <label className={`${rotulo} col-span-2`}>
            Nome
            <input value={nova.nome} onChange={(e) => setNova({ ...nova, nome: e.target.value })} aria-label="Nome da regra" placeholder="ex.: Dormitório: área mínima do município" className={campo} />
          </label>
          <label className={rotulo}>
            Escopo
            <select value={nova.escopo} onChange={(e) => setNova({ ...nova, escopo: e.target.value as EscopoDaRegra })} aria-label="Escopo da regra" className={campo}>
              {ESCOPOS_DA_REGRA.map((e) => (
                <option key={e} value={e}>{ROTULO_DO_ESCOPO[e]}</option>
              ))}
            </select>
          </label>
          <label className={rotulo}>
            Severidade
            <select value={nova.severidade} onChange={(e) => setNova({ ...nova, severidade: e.target.value as SeveridadeDaRegra })} aria-label="Severidade da regra" className={campo}>
              <option value="ERRO">Erro</option>
              <option value="AVISO">Aviso</option>
              <option value="INFO">Info</option>
            </select>
          </label>
          <label className={`${rotulo} col-span-2`}>
            Quando (opcional)
            <input value={nova.quando ?? ''} onChange={(e) => setNova({ ...nova, quando: e.target.value })} aria-label="Condição da regra" placeholder="ex.: tipo == 'SALA_DORMITORIO'" className={`${campo} font-mono`} />
          </label>
          <label className={`${rotulo} col-span-2`}>
            Conforme se
            <input value={nova.expressao} onChange={(e) => setNova({ ...nova, expressao: e.target.value })} aria-label="Expressão da regra" placeholder="ex.: area >= 9" className={`${campo} font-mono`} />
          </label>
          <p className="col-span-2 text-xs text-gray-600">
            Variáveis de {ROTULO_DO_ESCOPO[nova.escopo]}: {VARIAVEIS_DO_ESCOPO[nova.escopo].map((v) => v.nome).join(', ')}.
          </p>
          <label className={rotulo}>
            Fonte (lei, decreto, norma)
            <input value={nova.fonte} onChange={(e) => setNova({ ...nova, fonte: e.target.value })} aria-label="Fonte da regra" placeholder="ex.: Lei 9.725/2009 (Belo Horizonte)" className={campo} />
          </label>
          <label className={rotulo}>
            Artigo (opcional)
            <input value={nova.artigo ?? ''} onChange={(e) => setNova({ ...nova, artigo: e.target.value })} aria-label="Artigo da regra" className={campo} />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void salvar()}
            disabled={!organizationId || problemas.length > 0 || salvando}
            title={motivo ?? undefined}
            className="inline-flex h-9 items-center gap-1.5 rounded-[6px] bg-blue-600 px-3 text-sm font-medium text-white enabled:hover:bg-blue-700 disabled:bg-slate-300"
          >
            <Plus className="h-4 w-4" /> {salvando ? 'Salvando…' : 'Adicionar regra'}
          </button>
          {motivo && <span className={`text-xs ${organizationId ? 'text-amber-700' : 'text-gray-600'}`}>{motivo}</span>}
          {erro && <span className="text-xs text-red-700">{erro}</span>}
        </div>
      </SheetPanel>
    </Sheet>
  );
}
