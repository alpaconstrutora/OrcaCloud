// components/empreendimento/ImportarPlanilhaSheet.tsx — importar uma tabela de Torres & Unidades por planilha
//
// Plano: docs/planos/2026-11-28-planilha-unidades-e-areas-comuns.md. Painel lateral (UI_PATTERNS §3), três passos
// no MESMO painel: arquivo → prévia (o que cada linha vai fazer) → resultado. Desenho de BrandModelImportSheet
// (Marcas e Modelos), genérico: Unidades e Áreas comuns passam as regras (planejar) e a gravação de cada linha.
// Sem organização a perguntar: o registro é do empreendimento aberto.
import React from 'react';
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Upload } from 'lucide-react';
import { saveAs } from 'file-saver';
import { Sheet, SheetHeader, SheetTitle, SheetDescription, SheetPanel, SheetFooter } from '../ui/sheet';
import StandardTable, { type StandardTableColumn } from '../ui/StandardTable';
import { FilterPopover } from '../ui/FilterPopover';
import Button from '../ui/Button';
import { ROTULO_ACAO, resumirPlano, type AcaoDaLinha, type LinhaPlanejada } from '../../utils/planilhaImportacao';

const COR_ACAO: Record<AcaoDaLinha, string> = {
  nova: 'text-blue-700',
  atualiza: 'text-amber-700',
  'sem-mudanca': 'text-gray-600',
  erro: 'text-red-600',
};

type Filtro = '' | 'grava' | 'erro' | 'sem-mudanca';
const FILTROS: { value: Filtro; label: string }[] = [
  { value: '', label: 'Todas as linhas' },
  { value: 'grava', label: 'Gravam algo' },
  { value: 'sem-mudanca', label: 'Sem mudança' },
  { value: 'erro', label: 'Com erro' },
];

const LOTE = 8;
const mensagemDe = (e: unknown) => (e instanceof Error ? e.message : String(e));

interface Props<G> {
  open: boolean;
  onClose: () => void;
  titulo: string;
  descricao: string;
  /** Nome do arquivo modelo baixado. */
  arquivoModelo: string;
  gerarModelo: () => Promise<Blob>;
  /** Lê o arquivo e diz o que cada linha vai fazer. */
  planejar: (dados: ArrayBuffer) => Promise<{ plano: LinhaPlanejada<G>[]; erro?: string }>;
  /** Rótulos das colunas de identificação (a mesma ordem de `LinhaPlanejada.identificacao`). */
  identificacao: { rotulo: string; largura: number }[];
  gravar: (g: G) => Promise<unknown>;
  /** Algo foi gravado — a tela recarrega. */
  onImportado: () => void;
  storageKey: string;
}

export function ImportarPlanilhaSheet<G>({
  open, onClose, titulo, descricao, arquivoModelo, gerarModelo, planejar, identificacao, gravar, onImportado, storageKey,
}: Props<G>) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [arquivo, setArquivo] = React.useState<string | null>(null);
  const [lendo, setLendo] = React.useState(false);
  const [erro, setErro] = React.useState<string | null>(null);
  const [plano, setPlano] = React.useState<LinhaPlanejada<G>[] | null>(null);
  const [gravando, setGravando] = React.useState(false);
  const [progresso, setProgresso] = React.useState(0);
  const [resultado, setResultado] = React.useState<{ gravadas: number; erros: { numero: number; mensagem: string }[] } | null>(null);
  const [filtro, setFiltro] = React.useState<Filtro>('');   // transitório: vive só nesta importação (§3.1)

  React.useEffect(() => {
    if (open) return;
    setArquivo(null); setErro(null); setPlano(null); setResultado(null); setFiltro(''); setProgresso(0);
    if (inputRef.current) inputRef.current.value = '';
  }, [open]);

  const baixarModelo = async () => {
    try { saveAs(await gerarModelo(), arquivoModelo); }
    catch (e) { setErro(`Não foi possível gerar a planilha modelo: ${mensagemDe(e)}`); }
  };

  const escolherArquivo = async (f: File) => {
    setErro(null); setPlano(null); setResultado(null);
    if (!/\.xlsx$/i.test(f.name)) { setErro('Escolha um arquivo Excel (.xlsx).'); return; }
    setArquivo(f.name);
    setLendo(true);
    try {
      const r = await planejar(await f.arrayBuffer());
      if (r.erro) { setErro(r.erro); return; }
      if (!r.plano.length) { setErro('Nenhuma linha preenchida abaixo do cabeçalho.'); return; }
      setPlano(r.plano);
    } catch (e) {
      setErro(`Não foi possível ler a planilha: ${mensagemDe(e)}`);
    } finally {
      setLendo(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const linhasVisiveis = React.useMemo(() => (plano ?? []).filter(l => {
    if (filtro === 'erro') return l.acao === 'erro';
    if (filtro === 'sem-mudanca') return l.acao === 'sem-mudanca';
    if (filtro === 'grava') return !!l.gravar;
    return true;
  }), [plano, filtro]);
  const queGravam = (plano ?? []).filter(l => l.gravar);
  const resumo = plano ? resumirPlano(plano) : null;

  const importar = async () => {
    if (!queGravam.length) return;
    setGravando(true); setErro(null); setProgresso(0);
    const erros: { numero: number; mensagem: string }[] = [];
    let gravadas = 0;
    try {
      for (let i = 0; i < queGravam.length; i += LOTE) {
        const lote = queGravam.slice(i, i + LOTE);
        const r = await Promise.allSettled(lote.map(l => gravar(l.gravar as G)));
        r.forEach((x, k) => {
          if (x.status === 'fulfilled') gravadas++;
          else erros.push({ numero: lote[k].numero, mensagem: mensagemDe(x.reason) });
        });
        setProgresso(Math.min(queGravam.length, i + LOTE));
      }
    } finally {
      setResultado({ gravadas, erros });
      setGravando(false);
      if (gravadas > 0) onImportado();
    }
  };

  const motivoBloqueio = gravando ? 'Importando...'
    : !plano ? 'Escolha a planilha primeiro.'
    : queGravam.length === 0 ? 'Nenhuma linha grava algo (só erros ou sem mudança).'
    : null;

  const colunas: StandardTableColumn[] = [
    { key: 'numero', label: 'Linha', sortable: true, width: 60, align: 'right' },
    ...identificacao.map((c, i) => ({ key: `id${i}`, label: c.rotulo, sortable: true, width: c.largura })),
    { key: 'acao', label: 'Ação', sortable: true, width: 110 },
    { key: 'detalhe', label: 'O que acontece', sortable: false, width: 260 },
  ];

  return (
    <Sheet open={open} onClose={onClose} size="2xl" dirty={!!plano && !resultado && !gravando}>
      <SheetHeader onClose={onClose}>
        <SheetTitle>{titulo}</SheetTitle>
        <SheetDescription>{descricao}</SheetDescription>
      </SheetHeader>

      <SheetPanel className="px-6 py-5 space-y-6">
        {resultado ? (
          <div className="space-y-4" data-testid="resultado-da-importacao">
            <div className="flex items-start gap-3 p-4 rounded-[10px] border border-emerald-100 bg-emerald-50">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div className="text-sm text-emerald-800">
                <p className="font-medium">{resultado.gravadas} linha{resultado.gravadas === 1 ? '' : 's'} gravada{resultado.gravadas === 1 ? '' : 's'}.</p>
                {resultado.erros.length > 0 && <p>{resultado.erros.length} recusada{resultado.erros.length === 1 ? '' : 's'} pelo banco — veja abaixo.</p>}
              </div>
            </div>
            {resultado.erros.length > 0 && (
              <ul className="space-y-1.5 text-sm text-red-700">
                {resultado.erros.map(e => <li key={e.numero}>Linha {e.numero}: {e.mensagem}</li>)}
              </ul>
            )}
          </div>
        ) : (
          <>
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3 border-b border-gray-100 pb-3">
                <h3 className="text-sm font-semibold text-gray-900">Planilha</h3>
                <Button type="button" variant="secondary" size="sm" onClick={() => void baixarModelo()}>
                  <Download className="w-3.5 h-3.5" /> Baixar modelo
                </Button>
              </div>
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                onDragOver={e => e.preventDefault()}
                onDrop={e => { e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f) void escolherArquivo(f); }}
                disabled={lendo || gravando}
                className="w-full flex flex-col items-center justify-center gap-2 py-8 rounded-[10px] border border-dashed border-gray-300 bg-gray-50 hover:bg-blue-50/50 hover:border-blue-300 text-sm text-gray-600 transition-all disabled:opacity-60"
              >
                {arquivo ? <FileSpreadsheet className="w-8 h-8 text-emerald-600" /> : <Upload className="w-8 h-8 text-gray-400" />}
                <span className="font-medium text-gray-700">{lendo ? 'Lendo a planilha...' : arquivo ?? 'Clique ou arraste a planilha (.xlsx)'}</span>
                <span className="text-xs text-gray-500">Registro existente é reconhecido e atualizado; célula em branco não apaga nada; nada é excluído.</span>
              </button>
              <input
                ref={inputRef}
                type="file"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                className="hidden"
                aria-label={`Planilha — ${titulo}`}
                onChange={e => { const f = e.target.files?.[0]; if (f) void escolherArquivo(f); }}
              />
              {erro && (
                <div role="alert" className="flex items-start gap-2 p-3 rounded-[10px] bg-red-50 border border-red-200 text-red-700 text-sm">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /> <span>{erro}</span>
                </div>
              )}
            </div>

            {plano && resumo && (
              <div className="space-y-4">
                <div className="border-b border-gray-100 pb-3">
                  <h3 className="text-sm font-semibold text-gray-900">Prévia — {plano.length} linha{plano.length === 1 ? '' : 's'}</h3>
                  <p className="text-xs text-gray-500 mt-0.5" data-testid="resumo-da-previa">
                    {[
                      resumo.nova > 0 && `${resumo.nova} nova(s)`,
                      resumo.atualiza > 0 && `${resumo.atualiza} atualização(ões)`,
                      resumo['sem-mudanca'] > 0 && `${resumo['sem-mudanca']} sem mudança`,
                      resumo.erro > 0 && `${resumo.erro} com erro (não grava)`,
                    ].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <StandardTable<LinhaPlanejada<G>>
                  storageKey={storageKey}
                  searchScope={arquivo ?? ''}
                  dense
                  maxHeight="45vh"
                  columns={colunas}
                  rows={linhasVisiveis}
                  rowKey={l => String(l.numero)}
                  searchText={l => `${l.identificacao.join(' ')} ${l.detalhe}`}
                  searchPlaceholder="Buscar na prévia..."
                  filters={<FilterPopover<Filtro> label="Mostrar" value={filtro} onChange={setFiltro} options={FILTROS} />}
                  sortValue={(key, l) => key === 'numero' ? l.numero : key === 'acao' ? ROTULO_ACAO[l.acao] : key.startsWith('id') ? l.identificacao[Number(key.slice(2))] ?? '' : l.detalhe}
                  renderCell={(key, l) => {
                    const texto = (v: string, cor = 'text-gray-700') => <span className={`block truncate text-sm font-normal ${cor}`} title={v}>{v}</span>;
                    if (key === 'numero') return <span className="text-sm font-normal text-gray-600">{l.numero}</span>;
                    if (key === 'acao') return texto(ROTULO_ACAO[l.acao], COR_ACAO[l.acao]);
                    if (key === 'detalhe') return texto(l.detalhe, l.acao === 'erro' ? 'text-red-600' : 'text-gray-600');
                    return texto(l.identificacao[Number(key.slice(2))] ?? '—');
                  }}
                  empty={{ title: 'Nenhuma linha neste filtro' }}
                />
              </div>
            )}
          </>
        )}
      </SheetPanel>

      <SheetFooter>
        {resultado ? (
          <Button type="button" onClick={onClose}>Concluir</Button>
        ) : (
          <>
            <Button type="button" variant="ghost" onClick={onClose} disabled={gravando}>Cancelar</Button>
            <span className="inline-flex" title={motivoBloqueio ?? undefined}>
              <Button type="button" onClick={() => void importar()} disabled={!!motivoBloqueio}>
                <Upload className="w-3.5 h-3.5" />
                {gravando ? `Importando ${progresso} de ${queGravam.length}...` : `Importar ${queGravam.length} linha${queGravam.length === 1 ? '' : 's'}`}
              </Button>
            </span>
          </>
        )}
      </SheetFooter>
    </Sheet>
  );
}

export default ImportarPlanilhaSheet;
