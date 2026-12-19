/**
 * GERENCIAR USOS (06/12/2026): *"posso usar outro nome entao preciso editar o existente e posso ter outros uso como
 * por exemplo, escritório ou home office, então preciso criar novo. Enfim o padrão, criar, editar, excluir"*.
 *
 * O ÚNICO lugar onde se cria, edita e exclui um uso de ambiente (uma operação, um lugar) — um cadastro só
 * para todas as organizações, editado pelo acesso total (18/12/2026, REGRA #5). Os 13 do app se renomeiam, mudam de cor ou se escondem; os criados também se excluem
 * (quem chama devolve os ambientes deste estudo a "a classificar" antes). A base ("se comporta como") é escolhida
 * ao criar e não muda: é dela que tomadas, água, climatização e móveis leem.
 */
import React, { useState } from 'react';
import { Pencil, Plus } from 'lucide-react';
import { useMotivoSemEditarCatalogo } from '../../hooks/useCatalogoDaFerramenta';
import { USOS_DO_AMBIENTE, type UsoDoAmbiente } from '../../utils/blueprintKernel';
import { FICHA_DO_USO } from '../../utils/blueprintPrograma';
import { PALETA_DE_USOS, type OpcaoDeUso } from '../../utils/blueprintUsosDaOrganizacao';
import type { UsosDoAmbiente } from '../../hooks/useUsosDoAmbiente';
import { StandardTable, type StandardTableColumn } from '../ui/StandardTable';
import ActionIconButton from '../ui/ActionIconButton';
import { Sheet, SheetDescription, SheetFooter, SheetHeader, SheetPanel, SheetTitle } from '../ui/sheet';

const ROTULO = 'block text-xs font-semibold text-slate-500';
const CAMPO =
  'w-full h-9 px-3 bg-white border border-gray-300 rounded-[6px] text-sm font-normal text-gray-900 placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 enabled:hover:border-gray-400 disabled:cursor-not-allowed disabled:bg-gray-50';

const COLUNAS: StandardTableColumn[] = [
  { key: 'uso', label: 'Uso', width: 220 },
  { key: 'base', label: 'Se comporta como', width: 170 },
  { key: 'ambientes', label: 'Ambientes neste estudo', width: 120, align: 'right' },
];

const MAX_ROTULO = 40;

interface Formulario {
  /** A opção editada; `null` = novo uso. */
  opcao: OpcaoDeUso | null;
  rotulo: string;
  base: UsoDoAmbiente;
  cor: string;
  oculto: boolean;
}

export interface PropsGerenciarUsos {
  aberto: boolean;
  onFechar: () => void;
  usos: UsosDoAmbiente;
  /** Quantos ambientes DESTE estudo usam cada opção (pela `chave`). */
  contagem: ReadonlyMap<string, number>;
  /** Exclui um uso criado — quem chama confirma, devolve os ambientes e apaga. */
  onExcluir: (o: OpcaoDeUso) => void;
  /** Erro de quem chama (lote recusado ao excluir) — à vista aqui, e não atrás do painel. */
  erroExterno?: string | null;
}

export default function GerenciarUsosDoAmbiente({ aberto, onFechar, usos, contagem, onExcluir, erroExterno = null }: PropsGerenciarUsos) {
  const [form, setForm] = useState<Formulario | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const fechar = () => {
    setForm(null);
    setErro(null);
    onFechar();
  };
  const corLivre = () => PALETA_DE_USOS.find((c) => !usos.catalogo.opcoes.some((o) => o.cor.toLowerCase() === c)) ?? PALETA_DE_USOS[0];
  const novo = () => {
    setErro(null);
    setForm({ opcao: null, rotulo: '', base: 'OUTRO', cor: corLivre(), oculto: false });
  };
  const editar = (o: OpcaoDeUso) => {
    setErro(null);
    setForm({ opcao: o, rotulo: o.rotulo, base: o.uso, cor: o.cor, oculto: o.oculto });
  };

  const rotulo = form?.rotulo.trim() ?? '';
  const repetido = form ? usos.catalogo.opcoes.some((o) => o.chave !== form.opcao?.chave && o.rotulo.toLowerCase() === rotulo.toLowerCase()) : false;
  /** Sem o catálogo lido, gravar arriscaria duplicar a sobrescrita de um uso padrão que já existe. */
  const semEditar = useMotivoSemEditarCatalogo();
  const bloqueio = semEditar ?? (usos.erro ? 'Os usos de ambiente não foram lidos — recarregue a página para criar ou editar' : null);
  const dica = (acao: string) => (bloqueio ? `${acao}. ${bloqueio}` : acao);
  const motivo = bloqueio ?? (!rotulo ? 'Dê um nome ao uso' : repetido ? `Já existe um uso com o nome "${rotulo}"` : null);

  const salvar = async () => {
    if (!form || motivo) return;
    setSalvando(true);
    try {
      const o = form.opcao;
      await usos.salvar({
        ...(o?.linhaId ? { id: o.linhaId } : {}),
        base: o ? o.uso : form.base,
        rotulo,
        cor: form.cor,
        padrao: o ? !o.criado : false,
        oculto: form.oculto,
      });
      setForm(null);
      setErro(null);
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Sheet open={aberto} onClose={fechar} size="lg">
      <SheetHeader onClose={fechar}>
        <SheetTitle>{form ? (form.opcao ? `Editar "${form.opcao.rotulo}"` : 'Novo uso') : 'Usos de ambiente'}</SheetTitle>
        <SheetDescription>
          {form
            ? 'O uso segue um dos usos do app ("se comporta como"): é dele que tomadas, pontos de água, climatização e móveis saem.'
            : 'Valem em todos os estudos, de todas as organizações. Os usos do app podem ser renomeados, mudar de cor ou ser escondidos; os criados também podem ser excluídos.'}
        </SheetDescription>
      </SheetHeader>
      <SheetPanel className="p-6">
        {(erro ?? erroExterno ?? usos.erro) && (
          <p role="alert" className="mb-4 rounded-[10px] border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-800">
            {erro ?? erroExterno ?? usos.erro}
          </p>
        )}
        {form ? (
          <div className="space-y-4" data-testid="formulario-do-uso">
            <div className="space-y-1.5">
              <label className={ROTULO} htmlFor="uso-nome">
                Nome do uso
              </label>
              <input id="uso-nome" className={CAMPO} value={form.rotulo} maxLength={MAX_ROTULO} onChange={(e) => setForm({ ...form, rotulo: e.target.value })} placeholder="Ex.: Home office" autoFocus />
            </div>
            <div className="space-y-1.5">
              <label className={ROTULO} htmlFor="uso-base">
                Se comporta como
              </label>
              <select
                id="uso-base"
                className={CAMPO}
                value={form.base}
                disabled={form.opcao != null}
                title={form.opcao ? 'A base não muda depois de criado: trocá-la mudaria tomadas, água e móveis dos ambientes que já usam este uso' : undefined}
                onChange={(e) => setForm({ ...form, base: e.target.value as UsoDoAmbiente })}
              >
                {USOS_DO_AMBIENTE.map((u) => (
                  <option key={u} value={u}>
                    {FICHA_DO_USO[u].rotulo}
                  </option>
                ))}
              </select>
            </div>
            <fieldset className="space-y-1.5">
              <legend className={ROTULO}>Cor na planta</legend>
              <div className="flex flex-wrap gap-2">
                {[...new Set([form.cor, ...PALETA_DE_USOS])].map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-label={`Cor ${c}`}
                    aria-pressed={form.cor === c}
                    onClick={() => setForm({ ...form, cor: c })}
                    className={`h-8 w-8 rounded-[6px] border ${form.cor === c ? 'border-blue-600 ring-2 ring-blue-500/40' : 'border-gray-300'}`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </fieldset>
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={form.oculto} onChange={(e) => setForm({ ...form, oculto: e.target.checked })} className="h-4 w-4 rounded border-gray-300" />
              Esconder dos botões e do seletor (os ambientes que já o usam continuam com ele)
            </label>
          </div>
        ) : (
          <StandardTable<OpcaoDeUso>
            columns={COLUNAS}
            storageKey="blueprint:usos-de-ambiente"
            rows={usos.catalogo.opcoes}
            rowKey={(o) => o.chave}
            loading={usos.carregando}
            toolbarRight={
              <span title={bloqueio ?? undefined}>
                <button
                  type="button"
                  onClick={novo}
                  disabled={bloqueio != null}
                  className="inline-flex h-9 items-center gap-1 rounded-[6px] bg-blue-600 px-3 text-sm font-medium text-white enabled:hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" /> Novo uso
                </button>
              </span>
            }
            actions={{
              label: 'Ações',
              width: 100,
              render: (o) => (
                <span className="flex items-center gap-1">
                  <ActionIconButton kind="edit" icon={<Pencil className="h-4 w-4" />} disabled={bloqueio != null} title={dica(`Editar ${o.rotulo}`)} onClick={() => editar(o)} />
                  {o.criado && <ActionIconButton kind="delete" disabled={bloqueio != null} title={dica(`Excluir ${o.rotulo}`)} onClick={() => onExcluir(o)} />}
                </span>
              ),
            }}
            renderCell={(key, o) => {
              switch (key) {
                case 'uso':
                  return (
                    <span className="flex items-center gap-2 text-sm text-gray-800">
                      <span aria-hidden="true" className="h-4 w-4 shrink-0 rounded-[4px] border border-gray-300" style={{ backgroundColor: o.cor }} />
                      {o.rotulo}
                      {o.oculto && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">escondido</span>}
                    </span>
                  );
                case 'base':
                  return <span className="text-sm text-gray-700">{o.criado ? FICHA_DO_USO[o.uso].rotulo : 'Uso do app'}</span>;
                case 'ambientes': {
                  const n = contagem.get(o.chave) ?? 0;
                  return (
                    <span className="text-sm text-gray-700" data-testid={`ambientes-do-uso-${o.chave}`}>
                      {n}
                    </span>
                  );
                }
                default:
                  return null;
              }
            }}
          />
        )}
      </SheetPanel>
      {form && (
        <SheetFooter>
          <button type="button" onClick={() => setForm(null)} className="h-9 rounded-[6px] border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 hover:bg-gray-50">
            Voltar à lista
          </button>
          <span title={motivo ?? undefined}>
            <button
              type="button"
              aria-label="Salvar uso"
              disabled={motivo != null || salvando}
              onClick={() => void salvar()}
              className="h-9 rounded-[6px] bg-blue-600 px-3 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              Salvar
            </button>
          </span>
        </SheetFooter>
      )}
    </Sheet>
  );
}
