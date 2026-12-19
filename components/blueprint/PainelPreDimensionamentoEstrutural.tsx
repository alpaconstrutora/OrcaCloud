/**
 * PRÉ-DIMENSIONAR — o corpo da gaveta (F2 do plano docs/planos/2026-12-17-pre-dimensionamento-estrutural.md).
 *
 * Do prédio inteiro: o resumo, as hipóteses (recolhidas, do estudo), os avisos e a tabela com a seção de hoje e a
 * proposta de cada peça. A caixa da linha solta ou trava a peça. Aplicar fica no rodapé da gaveta, no editor.
 */
import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Eye, HelpCircle, Loader2, RotateCcw, Ruler } from 'lucide-react';

import { StandardTable, type StandardTableColumn } from '../ui/StandardTable';
import { usePersistedState } from '../ui/TableUtils';
import { CLASSES_DE_AGRESSIVIDADE, FCKS_MPA, type ClasseDeAgressividade } from '../../utils/blueprintArmadura';
import { nomeDoTipoEstrutural, prefixoDeRotulo, USOS_DO_AMBIENTE, type BlueprintModel } from '../../utils/blueprintKernel';
import { FICHA_DO_USO } from '../../utils/blueprintPrograma';
import type { HipotesesDeCargas } from '../../utils/descidaDeCargas';
import {
  CARGA_MAXIMA, FAIXA_DA_CAPACIDADE, FAIXA_DOS_LIMITES, PRE_DIMENSIONAMENTO_PADRAO,
  type LimitesDeSecao, type PecaPreDimensionada, type PreDimensionamentoGuardado, type SituacaoDaPeca,
} from '../../utils/preDimensionamento';
import { tiposDeEstaca } from '../../utils/preDimensionamentoDaFundacao';
import { textoDaSecao, textoDosAndares, type PreDimensionamentoDaTela } from '../../utils/preDimensionamentoDaTela';

const ROTULO = 'block text-xs font-semibold text-slate-500';
const CAMPO =
  'w-full h-9 px-3 bg-white border border-gray-300 enabled:hover:border-gray-400 rounded-[6px] text-sm text-gray-900 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 outline-none';
const BOTAO =
  'inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-[6px] border border-gray-300 bg-white px-3 text-sm font-medium text-gray-700 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40';

const SITUACAO: Record<SituacaoDaPeca, { rotulo: string; cor: string; ordem: number }> = {
  REPROVADA: { rotulo: 'Reprovada', cor: 'text-red-600', ordem: 0 },
  ATENCAO: { rotulo: 'Atenção', cor: 'text-amber-700', ordem: 1 },
  PENDENTE: { rotulo: 'Pendente', cor: 'text-gray-700', ordem: 2 },
  PASSA: { rotulo: 'Passa', cor: 'text-emerald-700', ordem: 3 },
};

const COLUNAS: StandardTableColumn[] = [
  { key: 'peca', label: 'Peça', sortable: true, width: 80 },
  { key: 'pavimento', label: 'Pavimento', sortable: true, width: 110 },
  { key: 'carga', label: 'Carga', sortable: true, width: 100, align: 'right' },
  { key: 'secao', label: 'Seção (cm)', sortable: true, width: 190 },
  { key: 'situacao', label: 'Situação', sortable: true, width: 100 },
  { key: 'motivo', label: 'Motivo', sortable: true, width: 210 },
];

const CARGAS: { chave: Exclude<keyof HipotesesDeCargas, 'sobrecargaKnM2' | 'reduzirSobrecargaNosPilares'>; rotulo: string }[] = [
  { chave: 'revestimentoKnM2', rotulo: 'Revestimento do piso (kN/m²)' },
  { chave: 'paredeKnM3', rotulo: 'Alvenaria (kN/m³)' },
  { chave: 'concretoKnM3', rotulo: 'Concreto armado (kN/m³)' },
  { chave: 'cortinaKnM2', rotulo: 'Cortina de vidro (kN/m²)' },
  { chave: 'coberturaKnM2', rotulo: 'Uso da cobertura (kN/m²)' },
  { chave: 'telhadoKnM2', rotulo: 'Telhado (kN/m²)' },
  { chave: 'escadaKnM2', rotulo: 'Escada, peso (kN/m²)' },
  { chave: 'sobrecargaEscadaKnM2', rotulo: 'Escada, uso (kN/m²)' },
];

/** `porCm`: guardado em mm, mostrado em cm. */
const LIMITES: { chave: keyof typeof FAIXA_DOS_LIMITES; rotulo: string; porCm: boolean }[] = [
  { chave: 'pilarComprimentoMaxMm', rotulo: 'Pilar, lado maior até (cm)', porCm: true },
  { chave: 'pilarLarguraMaxMm', rotulo: 'Pilar, lado menor até (cm)', porCm: true },
  { chave: 'taxaMaximaDoPilarPct', rotulo: 'Pilar, aço até (%)', porCm: false },
  { chave: 'vigaAlturaMaxMm', rotulo: 'Viga, altura até (cm)', porCm: true },
  { chave: 'andaresPorTrecho', rotulo: 'Pilar, andares por seção', porCm: false },
];

const AJUDA = [
  'A carga desce da laje para a viga, da viga para o pilar e do pilar para o de baixo, até a fundação. Com ela, cada peça recebe a menor seção que passa na NBR 6118:2014. As cargas vêm da NBR 6120:1980.',
  'A peça só cresce. O pilar cresce ao longo da parede até a porta, a janela ou o fim dela, e só depois engrossa. O pilar de baixo nunca sai menor que o de cima.',
  'No pavimento tipo, a viga e a laje são iguais em todos os andares. O pilar diminui subindo: a cada tantos andares, o de "Pilar, andares por seção", ele pode mudar de medida. Para uma seção só, use um número maior que o de andares.',
  'Desmarque a caixa de uma peça para manter a seção do desenho. Aplicar muda o prédio inteiro num passo, e Ctrl+Z desfaz.',
  'Depois de aplicar, o aço de pilares, vigas e lajes que passaram vem desta conta, na Armadura e no orçamento. Peça editada depois volta ao esquema mínimo com a taxa. Para desligar: Armadura, Hipóteses.',
  'A capacidade da estaca vem da sondagem e não tem valor padrão: informe em Hipóteses, Fundação. Com ela, cada bloco recebe de 1 a 12 estacas, conforme a carga. Sem ela, a quantidade não muda, e o bloco só acompanha o pilar.',
  'A conta é só de carga vertical: não inclui vento, estabilidade do prédio, laje sem viga nem o aço e a resistência do bloco, que só recebe a altura mínima de bloco rígido.',
];

const numero = (v: number, casas = 1) => v.toLocaleString('pt-BR', { maximumFractionDigits: casas });
const UNIDADE: Partial<Record<PecaPreDimensionada['kind'], string>> = { PILAR: 'kN', BLOCO_COROAMENTO: 'kN', LAJE: 'kN/m²' };
const textoDaCarga = (p: PecaPreDimensionada) => `${numero(p.carga, UNIDADE[p.kind] === 'kN' ? 0 : 1)} ${UNIDADE[p.kind] ?? 'kN/m'}`;
const nomeDaPeca = (p: PecaPreDimensionada) => p.rotulo ?? `${prefixoDeRotulo(p.kind)} sem nome`;

/**
 * Campo que grava ao sair ou no Enter; texto que não é número, ou fora da faixa, volta ao valor anterior. Com `onVazio`,
 * o campo pode ficar vazio.
 */
function CampoNumero({ rotulo, valor, faixa: [min, max], onValor, onVazio }: { rotulo: string; valor: number | null; faixa: readonly [number, number]; onValor: (v: number) => void; onVazio?: () => void }) {
  const [texto, setTexto] = useState<string | null>(null);
  const gravar = () => {
    if (texto === null) return;
    const v = Number(texto.trim().replace(',', '.'));
    if (texto.trim() === '' && valor !== null) onVazio?.();
    if (texto.trim() !== '' && Number.isFinite(v) && v >= min && v <= max && v !== valor) onValor(v);
    setTexto(null);
  };
  return (
    <label className="block space-y-1.5" title={`De ${numero(min)} a ${numero(max)}`}>
      <span className={ROTULO}>{rotulo}</span>
      <input
        type="text"
        inputMode="decimal"
        aria-label={rotulo}
        value={texto ?? (valor === null ? '' : numero(valor, 2))}
        onChange={(e) => setTexto(e.target.value)}
        onBlur={gravar}
        onKeyDown={(e) => e.key === 'Enter' && gravar()}
        className={CAMPO}
      />
    </label>
  );
}

const Grupo = ({ titulo, children }: { titulo: string; children: React.ReactNode }) => (
  <fieldset className="space-y-3">
    <legend className="text-sm font-semibold text-gray-900">{titulo}</legend>
    <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-4">{children}</div>
  </fieldset>
);

export interface PainelPreDimensionamentoEstruturalProps {
  model: BlueprintModel;
  fckMpa: number;
  caa: ClasseDeAgressividade;
  /** fck e CAA são os mesmos da tela Armadura. */
  onConcreto: (c: { fckMpa?: number; caa?: ClasseDeAgressividade }) => void;
  guardado: PreDimensionamentoGuardado;
  onGuardado: (g: PreDimensionamentoGuardado) => void;
  resultado: PreDimensionamentoDaTela | null;
  calculando: boolean;
  erro: string | null;
  /** Já foi aplicado, e o desenho ou as hipóteses mudaram depois. */
  desatualizado: boolean;
  /** O que aconteceu no último Aplicar. */
  aviso: { ok: boolean; texto: string } | null;
  onVerPrevia: () => void;
}

type Recorte = 'TODAS' | 'MUDAM' | 'PROBLEMA';

export default function PainelPreDimensionamentoEstrutural({
  model, fckMpa, caa, onConcreto, guardado, onGuardado, resultado, calculando, erro, desatualizado, aviso, onVerPrevia,
}: PainelPreDimensionamentoEstruturalProps) {
  const [hipotesesAbertas, setHipotesesAbertas] = useState(false);
  const [ajudaAberta, setAjudaAberta] = useState(false);
  const [recorte, setRecorte] = usePersistedState<Recorte>('blueprint:preDimensionamento:recorte', 'TODAS');
  const { cargas, limites } = guardado;
  const setCargas = (c: Partial<HipotesesDeCargas>) => onGuardado({ ...guardado, cargas: { ...cargas, ...c } });
  const setLimites = (l: Partial<LimitesDeSecao>) => onGuardado({ ...guardado, limites: { ...limites, ...l } });

  const tipos = useMemo(() => tiposDeEstaca(model.structures ?? []), [model.structures]);
  const setCapacidade = (tipo: string, v: number | null) => {
    const { [tipo]: _anterior, ...outras } = guardado.capacidadeDaEstacaKn;
    onGuardado({ ...guardado, capacidadeDaEstacaKn: v === null ? outras : { ...outras, [tipo]: v } });
  };

  const pavimentos = useMemo(() => new Map(model.levels.map((l) => [l.id, l])), [model.levels]);
  const daPeca = useMemo(() => new Map((model.structures ?? []).map((s) => [s.id, s])), [model.structures]);
  const pecas = useMemo(() => resultado?.pecas ?? [], [resultado]);
  const mudam = pecas.filter((p) => p.muda).length;
  const reprovadas = pecas.filter((p) => p.situacao === 'REPROVADA').length;
  const pendentes = pecas.filter((p) => p.situacao === 'PENDENTE').length;
  const linhas = useMemo(
    () =>
      pecas
        .filter((p) => (recorte === 'MUDAM' ? p.muda : recorte === 'PROBLEMA' ? p.situacao === 'REPROVADA' || p.situacao === 'ATENCAO' : true))
        .sort((a, b) => SITUACAO[a.situacao].ordem - SITUACAO[b.situacao].ordem || Number(b.muda) - Number(a.muda)),
    [pecas, recorte],
  );
  const existente = (p: PecaPreDimensionada) => daPeca.get(p.id)?.fase === 'EXISTENTE';
  // Trava em qualquer andar do trecho vale para o trecho.
  const soltas = useMemo(() => {
    const travadas = new Set(guardado.travadas);
    return new Set(pecas.filter((p) => !p.ids.some((id) => travadas.has(daPeca.get(id)?.uid ?? ''))).map((p) => p.uid));
  }, [pecas, guardado.travadas, daPeca]);

  const secao = (p: PecaPreDimensionada) => {
    const circular = daPeca.get(p.id)?.circular;
    const estacas = (n?: number) => (n === undefined ? '' : `${n} est. `);
    const [de, para] = [estacas(p.estacas?.atuais) + textoDaSecao(p.kind, p.atual, circular), estacas(p.estacas?.propostas.length) + textoDaSecao(p.kind, p.proposta, circular)];
    return { de, para: !p.muda ? null : de === para ? `${para} deslocado` : para };
  };
  const andaresDe = (p: PecaPreDimensionada) =>
    p.ids.map((id) => pavimentos.get(daPeca.get(id)?.levelId ?? '')).flatMap((l) => l ?? []).sort((a, b) => a.elevationMm - b.elevationMm);
  const pavimento = (p: PecaPreDimensionada) => {
    return textoDosAndares(andaresDe(p).map((l) => l.name));
  };
  /** Peças dos mesmos andares, juntas: a viga do tipo inteiro é um grupo, cada trecho de pilar é outro. */
  const chaveDosAndares = (p: PecaPreDimensionada) => `${p.levelId}:${p.ids.length}`;

  const cotaDe = (p: PecaPreDimensionada) => andaresDe(p)[0]?.elevationMm ?? 0;

  const ambientes = resultado?.ambientes ?? [];
  const avisos = [
    desatualizado && mudam > 0 ? 'Desatualizado: o desenho ou as hipóteses mudaram depois da última aplicação.' : '',
    pendentes > 0 ? `Falta a capacidade da estaca em ${pendentes === 1 ? '1 bloco' : `${pendentes} blocos`}. Ela vem da sondagem: informe em Hipóteses, Fundação.` : '',
    (resultado?.pilaresSemBloco ?? 0) > 0
      ? `${resultado!.pilaresSemBloco === 1 ? '1 pilar chega' : `${resultado!.pilaresSemBloco} pilares chegam`} ao pé do prédio sem bloco: lance as Fundações automáticas para incluir a fundação.`
      : '',
    (resultado?.pisos ?? 0) >= 5 ? `Com ${resultado!.pisos} pavimentos, o vento pode exigir pilar-parede no núcleo. Esta conta não inclui o vento.` : '',
    ambientes.length > 0
      ? `Os pilares tomam piso de ${ambientes.length === 1 ? '1 ambiente' : `${ambientes.length} ambientes`}; o maior é ${ambientes[0].nome || 'sem nome'}, ${numero(ambientes[0].perdaM2, 2)} m².`
      : '',
  ].filter(Boolean);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-[1_1_16rem] text-sm text-gray-700" role="status" data-testid="predim-resumo">
          {resultado ? (
            <>
              <strong className="font-semibold text-gray-900">{pecas.length}</strong> peças ·{' '}
              <strong className="font-semibold text-gray-900">{mudam}</strong> mudam ·{' '}
              <strong className={`font-semibold ${reprovadas ? 'text-red-600' : 'text-gray-900'}`}>{reprovadas}</strong> {reprovadas === 1 ? 'reprovada' : 'reprovadas'} ·{' '}
              {numero(resultado.fundacaoKn, 0)} kN na fundação
            </>
          ) : null}
          {calculando && (
            <span className="ml-2 inline-flex items-center gap-1.5 text-gray-600">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Calculando…
            </span>
          )}
        </p>
        <button type="button" onClick={() => setHipotesesAbertas((v) => !v)} aria-expanded={hipotesesAbertas} aria-controls="predim-hipoteses" className={BOTAO}>
          {hipotesesAbertas ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
          Hipóteses
        </button>
        <button
          type="button"
          onClick={onVerPrevia}
          disabled={mudam === 0 || calculando}
          title={mudam === 0 ? 'Nenhuma peça muda de seção' : 'Recolhe a gaveta e mostra no desenho, tracejadas, as peças deste pavimento que mudam'}
          className={BOTAO}
        >
          <Eye className="h-4 w-4" />
          Ver prévia no desenho
        </button>
        <button
          type="button"
          onClick={() => setAjudaAberta((v) => !v)}
          aria-label="Ajuda do pré-dimensionamento"
          aria-expanded={ajudaAberta}
          title="Ajuda"
          className="flex h-9 w-9 items-center justify-center rounded-[6px] text-gray-500 hover:bg-gray-100 hover:text-blue-600 aria-expanded:bg-gray-100 aria-expanded:text-blue-600"
        >
          <HelpCircle className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      {ajudaAberta && (
        <div role="note" aria-label="Ajuda: pré-dimensionar" className="space-y-2 rounded-[10px] border border-gray-200 bg-white p-4 text-sm leading-relaxed text-gray-700">
          {AJUDA.map((t) => (
            <p key={t}>{t}</p>
          ))}
        </div>
      )}

      {hipotesesAbertas && (
        <div id="predim-hipoteses" className="space-y-8 rounded-[10px] border border-gray-100 bg-white p-6 shadow-sm">
          <Grupo titulo="Concreto">
            <label className="block space-y-1.5">
              <span className={ROTULO}>fck (MPa)</span>
              <select value={fckMpa} onChange={(e) => onConcreto({ fckMpa: Number(e.target.value) })} aria-label="fck do concreto" title="O mesmo da tela Armadura" className={CAMPO}>
                {FCKS_MPA.map((f) => (
                  <option key={f} value={f}>{f}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1.5">
              <span className={ROTULO}>Agressividade (CAA)</span>
              <select value={caa} onChange={(e) => onConcreto({ caa: e.target.value as ClasseDeAgressividade })} aria-label="Classe de agressividade ambiental" title="A mesma da tela Armadura" className={CAMPO}>
                {CLASSES_DE_AGRESSIVIDADE.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </label>
          </Grupo>
          <Grupo titulo="Cargas">
            {CARGAS.map(({ chave, rotulo }) => (
              <CampoNumero key={chave} rotulo={rotulo} valor={cargas[chave]} faixa={[0, CARGA_MAXIMA]} onValor={(v) => setCargas({ [chave]: v })} />
            ))}
          </Grupo>
          <Grupo titulo="Uso de cada ambiente (kN/m²)">
            {USOS_DO_AMBIENTE.map((uso) => (
              <CampoNumero
                key={uso}
                rotulo={FICHA_DO_USO[uso].rotulo}
                valor={cargas.sobrecargaKnM2[uso]}
                faixa={[0, CARGA_MAXIMA]}
                onValor={(v) => setCargas({ sobrecargaKnM2: { ...cargas.sobrecargaKnM2, [uso]: v } })}
              />
            ))}
          </Grupo>
          <Grupo titulo="Limites das seções">
            {LIMITES.map(({ chave, rotulo, porCm }) => {
              const k = porCm ? 10 : 1;
              const [min, max] = FAIXA_DOS_LIMITES[chave];
              return <CampoNumero key={chave} rotulo={rotulo} valor={limites[chave] / k} faixa={[min / k, max / k]} onValor={(v) => setLimites({ [chave]: porCm || chave === 'andaresPorTrecho' ? Math.round(v * k) : v })} />;
            })}
          </Grupo>
          {tipos.length > 0 && (
            <Grupo titulo="Fundação">
              {tipos.map((t) => (
                <CampoNumero
                  key={t.tipo}
                  rotulo={`Estaca Ø ${numero(t.diametroMm / 10)} cm, ${numero(t.comprimentoMm / 1000, 2)} m: capacidade (kN)`}
                  valor={guardado.capacidadeDaEstacaKn[t.tipo] ?? null}
                  faixa={FAIXA_DA_CAPACIDADE}
                  onValor={(v) => setCapacidade(t.tipo, v)}
                  onVazio={() => setCapacidade(t.tipo, null)}
                />
              ))}
            </Grupo>
          )}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={cargas.reduzirSobrecargaNosPilares} onChange={(e) => setCargas({ reduzirSobrecargaNosPilares: e.target.checked })} className="accent-blue-600" />
              Reduzir a carga de uso nos pilares pelo número de andares
            </label>
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={limites.permitirReduzir} onChange={(e) => setLimites({ permitirReduzir: e.target.checked })} className="accent-blue-600" />
              Permitir diminuir peça do desenho
            </label>
            <button type="button" onClick={() => onGuardado({ ...guardado, cargas: PRE_DIMENSIONAMENTO_PADRAO.cargas, limites: PRE_DIMENSIONAMENTO_PADRAO.limites })} className={`${BOTAO} ml-auto`}>
              <RotateCcw className="h-4 w-4" />
              Voltar ao padrão
            </button>
          </div>
        </div>
      )}

      {erro && <p role="alert" className="rounded-[6px] border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">O cálculo falhou: {erro}</p>}
      {aviso && (
        <p role="status" className={`rounded-[6px] border px-3 py-2 text-sm ${aviso.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-700'}`}>
          {aviso.texto}
        </p>
      )}
      {avisos.length > 0 && (
        <ul className="space-y-1 text-sm text-amber-800" data-testid="predim-avisos">
          {avisos.map((a) => (
            <li key={a}>{a}</li>
          ))}
        </ul>
      )}

      <StandardTable<PecaPreDimensionada>
        storageKey="blueprint:preDimensionamento"
        columns={COLUNAS}
        rows={linhas}
        rowKey={(p) => p.uid}
        rowLabel={nomeDaPeca}
        dense
        loading={!resultado && calculando}
        maxHeight="60vh"
        pagination={{ defaultPageSize: 100 }}
        searchText={(p) => `${nomeDaPeca(p)} ${nomeDoTipoEstrutural(p.kind)} ${pavimento(p)} ${SITUACAO[p.situacao].rotulo} ${p.motivo}`}
        searchPlaceholder="Buscar peça, pavimento ou motivo"
        filters={
          <select value={recorte} onChange={(e) => setRecorte(e.target.value as Recorte)} aria-label="Peças mostradas" className="h-9 rounded-[6px] border border-gray-300 bg-white px-3 text-[13px] font-medium text-gray-700 enabled:hover:border-gray-400">
            <option value="TODAS">Todas as peças</option>
            <option value="MUDAM">Só as que mudam</option>
            <option value="PROBLEMA">Reprovadas e atenção</option>
          </select>
        }
        selection={{
          selected: soltas,
          canSelect: (p) => !existente(p),
          label: (p) => `${nomeDaPeca(p)}, ${pavimento(p)}: pode mudar de seção`,
          onChange: (soltasAgora) => onGuardado({ ...guardado, travadas: pecas.filter((p) => !existente(p) && !soltasAgora.has(p.uid)).map((p) => p.uid) }),
        }}
        agrupamento={{
          title: 'Agrupar as peças',
          padrao: 'pavimento',
          opcoes: [
            { value: 'pavimento', label: 'Pavimento' },
            { value: 'tipo', label: 'Tipo de peça' },
            { value: 'situacao', label: 'Situação' },
          ],
          chave: (campo, p) =>
            campo === 'pavimento' ? { key: chaveDosAndares(p), label: pavimento(p) }
              : campo === 'tipo' ? { key: p.kind, label: nomeDoTipoEstrutural(p.kind) }
                : { key: p.situacao, label: SITUACAO[p.situacao].rotulo },
          semRotulo: () => 'Sem valor',
          ordem: (campo) =>
            campo === 'pavimento' ? [...new Map([...pecas].sort((a, b) => cotaDe(a) - cotaDe(b) || b.ids.length - a.ids.length).map((p) => [chaveDosAndares(p), p])).keys()]
              : campo === 'situacao' ? ['REPROVADA', 'ATENCAO', 'PENDENTE', 'PASSA'] : 'rotulo',
          rotuloDaContagem: (n) => (n === 1 ? '1 peça' : `${n} peças`),
        }}
        sortValue={(key, p) => {
          switch (key) {
            case 'peca': return nomeDaPeca(p);
            case 'pavimento': return cotaDe(p);
            case 'carga': return p.carga;
            case 'secao': return p.kind === 'LAJE' ? p.proposta.alturaMm : p.proposta.larguraMm * (p.kind === 'PILAR' || p.kind === 'BLOCO_COROAMENTO' ? p.proposta.profundidadeMm : p.proposta.alturaMm);
            case 'situacao': return SITUACAO[p.situacao].ordem;
            default: return p.motivo;
          }
        }}
        renderCell={(key, p) => {
          switch (key) {
            case 'peca':
              return <span className="block truncate text-sm font-normal text-gray-700" title={`${nomeDoTipoEstrutural(p.kind)} ${nomeDaPeca(p)}`}>{nomeDaPeca(p)}</span>;
            case 'pavimento':
              return <span className="line-clamp-2 text-sm font-normal text-gray-700" title={pavimento(p)}>{pavimento(p)}</span>;
            case 'carga':
              return <span className="text-sm font-normal tabular-nums text-gray-600">{textoDaCarga(p)}</span>;
            case 'secao': {
              const { de, para } = secao(p);
              return (
                <span className={`text-sm font-normal tabular-nums text-gray-700 ${p.estacas ? '' : 'whitespace-nowrap'}`}>
                  <span className="whitespace-nowrap">{de}</span>
                  {para && <> <span className="whitespace-nowrap">→ <span className="text-blue-700">{para}</span></span></>}
                  {p.travada && !para && <span className="text-gray-500"> {existente(p) ? 'existente' : 'travada'}</span>}
                </span>
              );
            }
            case 'situacao':
              return <span className={`text-sm font-normal ${SITUACAO[p.situacao].cor}`}>{SITUACAO[p.situacao].rotulo}</span>;
            default:
              return <span className="line-clamp-2 text-sm font-normal text-gray-700" title={p.motivo}>{p.motivo}</span>;
          }
        }}
        empty={{
          icon: <Ruler className="mx-auto mb-4 h-12 w-12 text-gray-300" />,
          title: recorte === 'TODAS' ? 'Nenhuma peça para dimensionar' : recorte === 'MUDAM' ? 'Nenhuma peça muda de seção' : 'Nenhuma peça reprovada ou com atenção',
        }}
      />
    </div>
  );
}
