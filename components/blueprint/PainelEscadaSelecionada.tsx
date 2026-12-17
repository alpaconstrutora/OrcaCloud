import SeletorDeTipo from './SeletorDeTipo';
import { propriedadesDaEscada, type PropriedadesDeEscada } from '../../utils/blueprintTipos';
import { modelosParaAPeca } from '../../utils/blueprintAplicarModelo';
import React from 'react';
import { AlertTriangle } from 'lucide-react';
import {
  ehEscadaDeAcesso,
  medirEscada,
  type BlueprintModel,
  type Escada,
  type TipoCirculacao,
} from '../../utils/blueprintKernel';
import { avaliarRegrasDaEscada, fraseDoResultado, REGRAS_SEMENTE, type Regra } from '../../utils/blueprintRegras';
import { CampoMedida } from './PainelParedeSelecionada';
import IdentificadorDoElemento from './IdentificadorDoElemento';

/**
 * Caixa "Escada selecionada" do painel lateral.
 *
 * Irmã de `PainelAguaSelecionada`, extraída pela mesma razão: pegar uma peça
 * exige clique no CANVAS, que é opaco em jsdom.
 *
 * ─── O RESULTADO EM PALAVRAS, ANTES DOS CAMPOS ──────────────────────────────
 *
 * "17 degraus de 172 mm, vencendo 2,92 m até o Pavimento 1." Essa frase é o
 * painel inteiro; os campos abaixo só a mudam. O número de degraus NÃO é campo
 * — ele é derivado do desnível (ver `escada.ts`), e a única forma de mudá-lo é
 * mudar o alvo de espelho ou a cota do pavimento. Um campo editável de degraus
 * aqui seria a porta exata que a família fechou: a escada que não chega ao piso.
 *
 * ─── AS REGRAS VIOLADAS FICAM VISÍVEIS, E NÃO BLOQUEIAM ─────────────────────
 *
 * Desde 16/12/2026 (F0 do gerador de escadas) a escada se julga no motor de
 * Legislação: cada regra do escopo ESCADA que ela viola — IT 08 do CBMMG e
 * NBR 9050 na semente, município e organização em `regras` — vira uma linha
 * âmbar com a fonte, o artigo e o valor. Quem está estudando pode desenhar uma
 * escada ruim de propósito — para ver que não cabe — e a tela tem de deixar,
 * dizendo o que está errado.
 *
 * ─── PISO ACABADO E PATAMARES (0.128.0, F1) ─────────────────────────────────
 *
 * A altura é de piso ACABADO a piso acabado, pelas camadas do piso do ambiente
 * em cada ponta; a linha "Piso acabado" diz quanto entrou de cada lado — e
 * "sem camadas", quando a altura ficou em osso (nada de espessura padrão).
 * Com "Patamares nos vértices", cada vértice do eixo vira patamar e a frase de
 * cima conta os lances.
 */
interface Props {
  model: BlueprintModel;
  escada: Escada | null;
  /** Campo omitido fica como está — o painel edita uma medida por vez. */
  onProps: (campos: {
    tipo?: TipoCirculacao;
    larguraMm?: number;
    alvoEspelhoMm?: number;
    rotulo?: string | null;
    /** Escada multiandares (E2.4): `null` = o próximo pavimento acima. */
    ateLevelId?: string | null;
    /** Patamar real nos vértices do eixo (0.128.0). */
    comPatamares?: boolean;
  }) => void;
  onExcluir: () => void;
  /**
   * TIPO × INSTÂNCIA (E1.5): copia largura/espelho/tipo de um tipo salvo. Frente 3c: é o MODELO de escada — o `nome`
   * vai para a peça (`modelo`); o seletor só oferece os modelos do mesmo tipo (escada/rampa).
   */
  onAplicarTipo?: (p: PropriedadesDeEscada, nome: string) => void;
  comAMesmaAssinatura?: number;
  /** Frente 3c (opção B): "Aplicar <modelo> às N escadas deste tipo sem modelo". */
  lote?: React.ComponentProps<typeof SeletorDeTipo>['lote'];
  /** Semente + regras da organização (as da tela Legislação). Ausente = só a semente. */
  regras?: readonly Regra[];
}

const m = (mm: number) => (mm / 1000).toFixed(2).replace('.', ',');

export default function PainelEscadaSelecionada({ model, escada, onProps, onExcluir, onAplicarTipo, comAMesmaAssinatura, lote, regras }: Props) {
  if (!escada) return null;

  const med = medirEscada(model, escada);
  const violadas = avaliarRegrasDaEscada(model, escada, regras ?? REGRAS_SEMENTE).filter((r) => r.estado === 'VIOLADA');
  const ehRampa = escada.tipo === 'RAMPA';
  const chegada = med.nivelDeChegada
    ? `até ${med.nivelDeChegada.name}`
    : 'até o pé-direito (não há pavimento acima)';
  const pisadas = med.lances.filter((l) => l.degraus > 1).map((l) => Math.round(l.pisoMm));
  const menor = pisadas.length > 0 ? Math.min(...pisadas) : Math.round(med.pisoMm);
  const maior = pisadas.length > 0 ? Math.max(...pisadas) : menor;
  const piso = menor === maior ? `piso de ${menor} mm` : `piso de ${menor} a ${maior} mm`;
  // Na rampa com patamar (16/12/2026), cada lance diz o desnível que vence — é o que a NBR 9050 limita por segmento.
  const lances =
    med.lances.length <= 1
      ? ''
      : ehRampa
        ? ` em ${med.lances.length} lances (${med.lances.map((l) => `${m(l.alturaMm)} m`).join(' + ')} de desnível)`
        : ` em ${med.lances.length} lances (${med.lances.map((l) => l.degraus).join(' + ')})`;
  const acabado = (v: number | null) => (v === null ? 'sem camadas (altura em osso)' : `${v} mm`);

  return (
    <div className="border-b border-slate-200 px-4 py-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="text-xs font-semibold text-slate-700">
            {ehRampa ? 'Rampa' : 'Escada'}
            {escada.rotulo ? ` ${escada.rotulo}` : ''}
          </h3>
          {/* A medida vem da MESMA função do quantitativo e do desenho
              (`medirEscada`): o número que o painel mostra é o que a planta
              desenha e o que o orçamento conta. */}
          <p className="mt-0.5 text-[11px] text-slate-500">
            {ehRampa
              ? `${med.inclinacaoPct.toFixed(1).replace('.', ',')}% de inclinação${lances}`
              : `${med.degraus} degraus de ${Math.round(med.espelhoMm)} mm${lances} · ${piso}`}
            , vencendo {m(med.desnivelMm)} m {chegada}.
          </p>
          {ehEscadaDeAcesso(escada) ? (
            // A de acesso liga a calçada (sem camada) ao piso ACABADO do ambiente onde toca o prédio (16/12/2026).
            <p className="mt-0.5 text-[11px] text-slate-500">
              Piso acabado no prédio {acabado(med.pisoNaChegadaMm ?? med.pisoNaPartidaMm)} · calçada sem camada
            </p>
          ) : (
            <p className="mt-0.5 text-[11px] text-slate-500">
              Piso acabado — partida {acabado(med.pisoNaPartidaMm)} · chegada{' '}
              {med.nivelDeChegada ? acabado(med.pisoNaChegadaMm) : 'sem pavimento acima'}
            </p>
          )}
          <IdentificadorDoElemento uid={escada.uid} familia="stair" />
        </div>
        <button
          type="button"
          onClick={onExcluir}
          className="rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-600 transition-colors hover:bg-red-50 hover:text-red-700"
        >
          Excluir
        </button>
      </div>

      {violadas.map((r) => (
        <p
          key={r.regraId}
          role="status"
          className="mt-2 flex items-start gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] text-amber-800"
        >
          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
          <span>{fraseDoResultado(r)}</span>
        </p>
      ))}

      <label className="mt-2 flex items-center gap-2 text-xs font-semibold text-slate-500">
        Tipo
        <select
          value={escada.tipo}
          onChange={(e) => onProps({ tipo: e.target.value as TipoCirculacao })}
          aria-label="Escada ou rampa. Trocar não apaga a largura nem o alvo de espelho."
          className="rounded-md border border-gray-300 px-2 py-1 text-xs font-normal text-slate-800 bg-white enabled:hover:border-gray-400"
        >
          <option value="ESCADA">Escada</option>
          <option value="RAMPA">Rampa</option>
        </select>
      </label>

      {/* ESCADA MULTIANDARES (E2.4): a chegada declarada. O padrão é o próximo
          pavimento acima; escolher um mais alto faz a escada vencer o desnível
          inteiro e furar toda laje no caminho. */}
      <label className="mt-2 flex items-center gap-2 text-xs font-semibold text-slate-500">
        Até
        <select
          value={escada.ateLevelId ?? ''}
          onChange={(e) => onProps({ ateLevelId: e.target.value || null })}
          aria-label="Pavimento de chegada da escada (vazio = o próximo acima)"
          className="rounded-md border border-gray-300 px-2 py-1 text-xs font-normal text-slate-800 bg-white enabled:hover:border-gray-400"
        >
          <option value="">O próximo acima</option>
          {model.levels
            .filter((l) => {
              const partida = model.levels.find((x) => x.id === escada.levelId);
              return partida ? l.elevationMm > partida.elevationMm : false;
            })
            .sort((a, b) => a.elevationMm - b.elevationMm)
            .map((l) => (
              <option key={l.id} value={l.id}>{l.name}</option>
            ))}
        </select>
      </label>

      <CampoMedida
        rotulo="Largura"
        valor={escada.larguraMm / 1000}
        casas={2}
        sufixo="m"
        chave={`${escada.id}-larg-${escada.larguraMm}`}
        aoAplicar={(mts) => onProps({ larguraMm: Math.round(mts * 1000) })}
        ariaLabel={`Largura da ${ehRampa ? 'rampa' : 'escada'}, em metros. Agora: ${m(escada.larguraMm)}`}
      />

      {/* PATAMAR REAL (0.128.0): só faz sentido com vértice no meio do eixo (L, U ou reta com vértice). */}
      {escada.pontos.length > 2 && (
        <label className="mt-2 flex items-center gap-2 text-xs font-semibold text-slate-500">
          <input
            type="checkbox"
            checked={!!escada.comPatamares}
            onChange={(e) => onProps({ comPatamares: e.target.checked })}
            className="h-4 w-4 rounded border-gray-300"
          />
          Patamares nos vértices
        </label>
      )}

      {/* O ALVO de espelho, e não o espelho: o real sai do desnível e está na
          frase de cima. Some na rampa — rampa não tem degrau —, mas o valor
          fica guardado para quando o tipo voltar. */}
      {!ehRampa && (
        <CampoMedida
          rotulo="Espelho (alvo)"
          valor={escada.alvoEspelhoMm}
          casas={0}
          sufixo="mm"
          chave={`${escada.id}-esp-${escada.alvoEspelhoMm}`}
          aoAplicar={(mm) => onProps({ alvoEspelhoMm: Math.round(mm) })}
          ariaLabel={`Espelho que se quer, em milímetros; o número de degraus sai dele. Agora: ${escada.alvoEspelhoMm}`}
        />
      )}

      <label className="mt-2 flex items-center gap-2 text-xs font-semibold text-slate-500">
        Rótulo
        <input
          type="text"
          key={`${escada.id}-rotulo`}
          defaultValue={escada.rotulo ?? ''}
          maxLength={24}
          placeholder={ehRampa ? 'Rampa de acesso' : 'E1'}
          aria-label="Como o projeto chama a peça"
          onBlur={(e) => onProps({ rotulo: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          }}
          className="w-32 rounded-md border border-gray-300 px-2 py-1 text-xs font-normal text-slate-800 bg-white enabled:hover:border-gray-400"
        />
      </label>

      <p className="mt-2 text-[11px] text-slate-500">
        {m(med.comprimentoMm)} m em planta · {m(med.comprimentoInclinadoMm)} m na inclinada ·{' '}
        {(med.areaPlantaMm2 / 1_000_000).toFixed(2).replace('.', ',')} m² de pegada.
      </p>
      {onAplicarTipo && (
        <SeletorDeTipo
          familia="ESCADA"
          nomeDoItem="modelo"
          atual={propriedadesDaEscada(escada)}
          onAplicar={(p, nome) => onAplicarTipo(p as PropriedadesDeEscada, nome)}
          comAMesmaAssinatura={comAMesmaAssinatura}
          filtrar={(t) => modelosParaAPeca([t], escada).length > 0}
          modeloDaPeca={escada.modelo}
          lote={lote}
        />
      )}
    </div>
  );
}
