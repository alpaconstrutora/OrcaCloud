import React, { useRef, useState } from 'react';
import { AlertTriangle, Image as ImageIcon, Globe } from 'lucide-react';
import {
  AVISO_RASTER,
  VAO_CURTO_PX,
  distanciaMedidaMm,
  escalaAparente,
  escalaPadraoProxima,
  precisaoDaAfericao,
  type Underlay,
  escalaVeioDoArquivo,
} from '../../utils/blueprintUnderlay';
import type { UnderlayRow } from '../../services/blueprintUnderlayService';
import { usePersistedState } from '../ui/TableUtils';

/**
 * IMPORTAR a planta de fundo, no ribbon Inserir › Referência.
 *
 * PLANTA DE FUNDO NOS PAVIMENTOS (12/12/2026): o ribbon ficou SÓ com importar
 * (imagem/PDF, a página do PDF e a ortofoto). Escolher a prancha que aparece,
 * escala declarada, aferir, opacidade, ocultar/meio-tom e remover moram no
 * painel lateral › Pavimentos, na prancha de cada pavimento — guia §18.1, "uma
 * operação, um lugar". Antes eram dois lugares para a mesma prancha, e a
 * lixeira daqui apagava sem perguntar.
 *
 * O aviso sobre raster (`ResumoDaAfericao`, abaixo) continua acima do canvas:
 * ele fala do que está NA TELA, e tem de aparecer mesmo com o painel fechado.
 */
export default function ControlesDeFundo({
  linha,
  ocupado,
  totalPaginas,
  onImportar,
  onImportarOrtofoto,
}: {
  /** A prancha ativa do pavimento: só decide o rótulo (importar de novo ACRESCENTA). */
  linha: UnderlayRow | null;
  ocupado: boolean;
  totalPaginas: number;
  onImportar: (arquivo: File, pagina: number) => void;
  /**
   * A3: ortofoto GEORREFERENCIADA — GeoTIFF, ou imagem + world file (+ .prj).
   * Cai no lugar pela georreferência do lote, sem aferir. Ausente = sem o botão.
   */
  onImportarOrtofoto?: (arquivos: File[]) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const ortoRef = useRef<HTMLInputElement>(null);
  const [pagina, setPagina] = useState(1);

  return (
    <div className="flex items-center gap-2">
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,application/pdf"
        className="hidden"
        aria-label="Arquivo da planta de fundo"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onImportar(f, pagina);
          e.target.value = '';
        }}
      />

      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={ocupado}
        title={
          ocupado
            ? 'Aguarde: a planta de fundo anterior ainda está sendo gravada'
            : 'Acrescenta uma prancha ao pavimento ativo. As que já existem continuam, com a aferição delas — mostre, oculte, afira e remova no painel Pavimentos.'
        }
        className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
      >
        <ImageIcon className="h-3.5 w-3.5" />
        {linha ? 'Acrescentar prancha' : 'Planta de fundo'}
      </button>

      {onImportarOrtofoto && (
        <>
          <input
            ref={ortoRef}
            type="file"
            multiple
            accept=".tif,.tiff,.png,.jpg,.jpeg,.tfw,.pgw,.jgw,.wld,.prj"
            className="hidden"
            aria-label="Arquivos da ortofoto georreferenciada"
            onChange={(e) => {
              const fs = e.target.files ? [...e.target.files] : [];
              if (fs.length > 0) onImportarOrtofoto(fs);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => ortoRef.current?.click()}
            disabled={ocupado}
            title={
              ocupado
                ? 'Aguarde: a planta de fundo anterior ainda está sendo gravada'
                : 'GeoTIFF, ou a imagem com o world file (.tfw/.pgw/.jgw) e o .prj — escolha todos juntos. Cai no lugar pela georreferência do lote, sem aferir.'
            }
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            <Globe className="h-3.5 w-3.5" />
            Ortofoto
          </button>
        </>
      )}

      {totalPaginas > 1 && (
        <label className="flex items-center gap-1 text-[11px] text-slate-600">
          Página
          <input
            type="number"
            min={1}
            max={totalPaginas}
            value={pagina}
            onChange={(e) => setPagina(Number(e.target.value))}
            aria-label="Página do PDF"
            className="w-14 rounded-md border border-gray-300 px-1 py-1 text-xs bg-white enabled:hover:border-gray-400"
          />
          <span className="text-slate-600">de {totalPaginas}</span>
        </label>
      )}
    </div>
  );
}

/**
 * A aferição, mostrada por extenso.
 *
 * Não basta guardar `mm_por_pixel`: quem revisa precisa ver QUAL cota foi
 * clicada e qual distância foi declarada, senão não há como saber se a pessoa
 * mediu a parede certa. É a mesma disciplina da fórmula que acompanha cada
 * quantitativo.
 */
export function ResumoDaAfericao({
  linha,
  underlay,
  onDeclararMmPorPixel,
}: {
  linha: UnderlayRow;
  underlay: Underlay;
  /**
   * Corrige o milímetro por pixel do fundo que veio do arquivo (P2.57).
   *
   * Opcional: quem monta este componente sem a ação continua vendo o resumo,
   * só não oferece o ajuste.
   */
  onDeclararMmPorPixel?: (mmPorPixel: number) => void;
}) {
  /** Rascunho do campo de mm/px — aplicado no Enter, como a escala declarada. */
  const [mmPx, setMmPx] = useState('');
  /**
   * Dispensada nesta PRANCHA.
   *
   * Por prancha, e não por estudo nem por sessão: o aviso é sobre AQUELA
   * imagem. Importar uma folha nova tem de avisar de novo — quem dispensou o
   * aviso de um PDF conferido não disse nada sobre a foto que vai importar
   * depois.
   *
   * A faixa é de largura inteira e fica ACIMA do canvas, então enquanto não é
   * dispensada ela cobra ~40 px de área de desenho em toda a tela.
   */
  const [dispensada, setDispensada] = usePersistedState<boolean>(
    `blueprintAvisoRaster:${linha.id}`,
    false,
  );

  const temAfericao =
    linha.calib_p1_px !== null && linha.calib_p2_px !== null && linha.calib_distancia_mm !== null;

  const conferida = temAfericao
    ? distanciaMedidaMm(
        underlay,
        { px: linha.calib_p1_px!, py: linha.calib_p1_py! },
        { px: linha.calib_p2_px!, py: linha.calib_p2_py! },
      )
    : null;

  const aparente = escalaAparente(underlay);

  // A sugestão de escala padrão só vale para prancha vinda de PDF.
  //
  // `escalaAparente` supõe 150 dpi, que é como `rasterizarPdf` gera — para PDF
  // o número é exato. Numa foto ou num JPG solto o dpi é desconhecido, "1:101,5"
  // não significa nada, e sugerir 1:100 seria inventar precisão que não existe.
  const precisao = temAfericao
    ? precisaoDaAfericao(
        { px: linha.calib_p1_px!, py: linha.calib_p1_py! },
        { px: linha.calib_p2_px!, py: linha.calib_p2_py! },
      )
    : null;
  // Escala DECLARADA cala os dois avisos, e por motivos diferentes de "não se
  // aplica": não houve clique, logo não há pixel de erro para relatar; e o
  // número não "quase acertou" 1:100, ele É 1:100. Sugerir uma escala redonda a
  // quem acabou de digitar uma seria absurdo.
  // `?? null` NÃO é decoração: `undefined !== null` é verdadeiro, então uma
  // linha sem a coluna cairia no ramo "escala declarada" e a tela anunciaria
  // uma escala exata que ninguém informou. Um teste pegou. É a mesma família
  // de defeito das três sentinelas da REGRA #5 do CLAUDE.md.
  const declarada = linha.escala_desenho ?? null;
  const padrao =
    declarada === null && temAfericao && linha.pdf_pagina !== null
      ? escalaPadraoProxima(aparente)
      : null;
  const vaoCurto =
    declarada === null && precisao !== null && precisao.vaoPx < VAO_CURTO_PX;

  if (dispensada) return null;

  /**
   * ⚠️ O FUNDO QUE VEIO DO ARQUIVO NÃO É UM ESCANEAMENTO (P2.57).
   *
   * Relato do usuário ao importar um DXF: a tela dizia "a escala aferida num
   * ponto pode não valer no resto da folha", "Aferido em 76,35 m" e "equivale a
   * 1:110,1 num escaneamento de 150 dpi" — e ele perguntou se devia declarar
   * 1:110,1, com as paredes já certas. Declarar 1:100 ali teria recalculado o
   * mm/px para 16,93 e encolhido a imagem 9%: um fundo certo virando errado por
   * causa de um texto que não era sobre ele.
   *
   * Fundo de DXF é rasterizado do VETOR: mm/px exato, sem clique, sem papel que
   * ondule. Aqui ele diz isso, e o ajuste oferecido é o único que faz sentido —
   * quanto vale um pixel.
   */
  const doArquivo = escalaVeioDoArquivo(linha);

  if (doArquivo) {
    return (
      <div className="border-b border-emerald-200 bg-emerald-50 px-4 py-2" data-testid="fundo-do-arquivo">
        <p className="text-[11px] text-emerald-800">
          Escala <strong>exata, vinda do arquivo</strong> ·{' '}
          <strong>{underlay.mmPorPixel.toFixed(3).replace('.', ',')} mm por pixel</strong> · o desenho foi
          rasterizado pelo próprio app, sem clique e sem papel para distorcer · planta alinhada pela
          referência.
        </p>
        <p className="mt-1 text-[11px] text-emerald-700">
          Não há "1:100" a declarar aqui: escala de impressão é coisa de papel. Se a medida do desenho
          saiu errada (arquivo em centímetro lido como milímetro, por exemplo), corrija o milímetro por
          pixel.
        </p>
        <label className="mt-1.5 flex items-center gap-1 text-[11px] text-emerald-800">
          mm por pixel
          {/* ⚠️ TEXTO, não `number`. Em português se digita "1,8636", e
              `input[type=number]` descarta a vírgula — o campo ficaria vazio e o
              Enter não faria nada. É a mesma escolha do `CampoMedida`. */}
          <input
            type="text"
            inputMode="decimal"
            placeholder={underlay.mmPorPixel.toFixed(3).replace('.', ',')}
            value={mmPx}
            onChange={(e) => setMmPx(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter') return;
              const n = Number(mmPx.replace(',', '.'));
              if (n > 0) {
                onDeclararMmPorPixel?.(n);
                setMmPx('');
              }
            }}
            aria-label="Milímetros por pixel do fundo"
            className="w-24 rounded-md border border-emerald-300 bg-white px-1 py-1 text-xs text-slate-800"
          />
          <span className="text-emerald-600">Enter</span>
        </label>
      </div>
    );
  }

  return (
    <div className="border-b border-amber-200 bg-amber-50 px-4 py-2">
      <p className="flex items-start gap-1.5 text-[11px] text-amber-800">
        <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
        <span className="flex-1">{AVISO_RASTER}</span>
        {/* Mesmo padrão do "dispensar" do aviso de junção, em BlueprintEditor. */}
        <button
          type="button"
          onClick={() => setDispensada(true)}
          title="Não mostrar mais este aviso para esta prancha"
          className="shrink-0 text-[11px] font-medium underline"
        >
          dispensar
        </button>
      </p>

      {declarada !== null ? (
        <p className="mt-1 text-[11px] text-emerald-800">
          Escala <strong>declarada</strong> como <strong>1:{declarada}</strong> ·{' '}
          {underlay.mmPorPixel.toFixed(4).replace('.', ',')} mm por pixel ·{' '}
          <strong>exata</strong>, sem erro de clique
          {linha.calib_alinhado && ' · planta alinhada pela referência'}
        </p>
      ) : temAfericao ? (
        <>
          <p className="mt-1 text-[11px] text-amber-700">
            Aferido em <strong>{(linha.calib_distancia_mm! / 1000).toFixed(2).replace('.', ',')} m</strong>
            {conferida !== null && (
              <> · confere em {(conferida / 1000).toFixed(2).replace('.', ',')} m</>
            )}{' '}
            · {underlay.mmPorPixel.toFixed(2).replace('.', ',')} mm por pixel · equivale a 1:
            {aparente.toFixed(1).replace('.', ',')}
            {linha.pdf_pagina === null && ' num escaneamento de 150 dpi'}
            {linha.calib_alinhado && ' · planta alinhada pela referência'}
          </p>

          {/* A SUGESTÃO DE ESCALA PADRÃO.
              Ninguém desenha em 1:101,5 — a proximidade de uma escala redonda
              denuncia erro de clique. O texto diz a CONSEQUÊNCIA, não só o
              desvio: "1,5%" não move ninguém, "parte a espessura das paredes em
              dois valores" move. */}
          {padrao !== null && (
            <p className="mt-1.5 flex items-start gap-1.5 rounded-md border border-amber-300 bg-amber-100 px-2 py-1.5 text-[11px] font-medium text-amber-900">
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
              <span>
                Isso dá <strong>1:{aparente.toFixed(1).replace('.', ',')}</strong> — quis dizer{' '}
                <strong>1:{padrao}</strong>? Uma diferença dessas parte a espessura das paredes
                entre dois valores (20 cm e 21 cm), e a mesma alvenaria vira duas linhas no
                orçamento.
              </span>
            </p>
          )}

          {/* O VÃO DA AFERIÇÃO.
              A precisão não depende de clicar bem, e sim de sobre que
              comprimento se clicou — e este é o número que diz se vale refazer. */}
          {precisao !== null && (
            <p
              className={`mt-1 text-[11px] ${vaoCurto ? 'font-medium text-amber-900' : 'text-amber-700'}`}
            >
              Medido sobre {Math.round(precisao.vaoPx)} px da imagem: aqui, 1 pixel de erro vale{' '}
              {precisao.pctPorPixel.toFixed(2).replace('.', ',')}%
              {vaoCurto && ' — refaça sobre a cota mais longa da planta para reduzir isso'}
            </p>
          )}
        </>
      ) : (
        <p className="mt-1 text-[11px] font-medium text-amber-900">
          Escala ainda NÃO aferida — o que for traçado agora sai fora de escala.
        </p>
      )}
    </div>
  );
}
