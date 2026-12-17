import React, { useRef, useState } from 'react';
import { Scissors, Combine, FlipHorizontal, FlipVertical, MoveRight } from 'lucide-react';
import {
  mmToMeters,
  nomeDaAbertura,
  modeloDeCorrer,
  type ModeloDeCorrer,
  wallLength,
  type Opening,
  type Wall,
  PAINEIS_DE_CORTINA,
  ROTULO_DO_PAINEL_DE_CORTINA,
  ORIENTACOES_DE_BRISE,
  type CortinaDeVidro,
  type Brise,
} from '../../utils/blueprintKernel';
import { casasEmCm, cmParaMm, mmParaCm } from '../../utils/blueprintMedidaCm';
import { folhasDaPortaDeCorrer } from '../../utils/blueprintFolhas';
import ControleDeSobreposicao from './ControleDeSobreposicao';
import IdentificadorDoElemento from './IdentificadorDoElemento';
import CustoDoElemento from './CustoDoElemento';

/**
 * Caixa "Parede selecionada" / "Abertura selecionada" do painel de Ambientes.
 *
 * Extraído de `BlueprintEditor.tsx` por uma razão que não é estética: selecionar
 * parede exige clique no CANVAS, que é opaco em jsdom (ver o cabeçalho de
 * `__tests__/components/BlueprintEditor.test.tsx`). Com a caixa isolada, a
 * interação do campo de comprimento — o que este arquivo existe para trazer —
 * fica testável sem precisar simular um clique que jsdom não sabe dar.
 */

/** Lê "4,10" ou "4.10" como número. `null` se não for um número positivo. */
function lerNumero(texto: string): number | null {
  const normalizado = texto.trim().replace(',', '.');
  if (normalizado === '') return null;
  const valor = Number(normalizado);
  return Number.isFinite(valor) && valor > 0 ? valor : null;
}

/**
 * Campo numérico que aplica no Enter e no blur, e desiste no Escape.
 *
 * EXTRAÍDO, e não copiado, por causa da armadilha do Escape: `.blur()` dispara
 * `onBlur` SINCRONAMENTE, dentro do mesmo handler de tecla, antes de o React
 * aplicar qualquer `setState` pedido ali. Por isso o cancelamento vive numa
 * `ref`, lida na hora. Uma segunda cópia dessa lógica é uma segunda chance de
 * perder essa sutileza — foi ela que já deixou o campo reaplicar um valor
 * abandonado uma vez.
 *
 * `chave` remonta o input quando o valor muda POR FORA (trocou a seleção, ou o
 * arraste no canvas mudou a medida). Sem ela, o campo não controlado ficaria
 * exibindo o número velho; com `value` controlado, a digitação seria bloqueada
 * a cada re-render.
 *
 * EXPORTADO (30/08/2026) para o painel de estrutura. O cabeçalho acima diz por
 * que uma segunda cópia seria ruim; exportar é a única forma de honrar isso sem
 * mover o componente para um arquivo próprio e mexer nos testes que já o
 * exercitam por aqui.
 */
export function CampoMedida({
  rotulo,
  valor,
  casas,
  sufixo,
  chave,
  aoAplicar,
  ariaLabel,
}: {
  rotulo: string;
  /** Já na unidade EXIBIDA — quem chama converte. */
  valor: number;
  casas: number;
  sufixo: string;
  chave: string;
  /** Recebe o valor digitado, na mesma unidade exibida. */
  aoAplicar: (valor: number) => void;
  ariaLabel: string;
}) {
  const [rascunho, setRascunho] = useState<string | null>(null);
  const cancelando = useRef(false);
  const texto = valor.toFixed(casas).replace('.', ',');

  function confirmar(digitado: string) {
    if (cancelando.current) {
      cancelando.current = false;
      return;
    }
    const lido = lerNumero(digitado);
    if (lido !== null) aoAplicar(lido);
    setRascunho(null);
  }

  return (
    <label className="mt-2 flex items-center gap-2 text-xs font-semibold text-slate-500">
      {rotulo}
      <input
        type="text"
        inputMode="decimal"
        key={chave}
        defaultValue={texto}
        aria-label={ariaLabel}
        onChange={(e) => setRascunho(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key === 'Escape') {
            cancelando.current = true;
            // Restaura o TEXTO direto no DOM: o input é não controlado de
            // propósito (ver o comentário da `chave`), então mexer em estado
            // do React não devolveria o que está na tela.
            (e.target as HTMLInputElement).value = texto;
            (e.target as HTMLInputElement).blur();
          }
        }}
        onBlur={(e) => confirmar(rascunho ?? e.target.value)}
        className="w-20 rounded-md border border-gray-300 px-2 py-1 text-xs font-normal text-slate-800 bg-white enabled:hover:border-gray-400"
      />
      {sufixo}
    </label>
  );
}

interface Props {
  parede: Wall | null;
  abertura: Opening | null;
  /**
   * Custo desta peça na prévia do orçamento, quando há uma. Ver
   * `CustoDoElemento` — ausência significa "ninguém pediu a prévia", e não zero.
   */
  custo?: { totalBRL: number; linhas: number };
  /** Há rascunho não publicado: o custo pode não corresponder ao desenho. */
  custoDesatualizado?: boolean;
  /**
   * Qual ponta anda ao esticar. `null` quando a informação ainda não se aplica
   * (sem parede selecionada) — a caixa não escreve uma dica errada nesse caso.
   */
  pontaQueAnda: 'a' | 'b' | null;
  /** A ponta que anda encontra outra parede? É o que decide o texto de ajuda. */
  arrastaCanto: boolean;
  /** Cada ponta está solta? Anota os botões com a consequência de escolher cada uma. */
  aLivre: boolean;
  bLivre: boolean;
  /** Escolhe à mão qual ponta anda, sobrepondo o padrão. */
  onEscolherPonta: (end: 'a' | 'b') => void;
  /**
   * Aponta uma ponta no DESENHO enquanto o mouse está sobre o botão.
   *
   * Sem isto os botões seriam duas palavras sem referente: "início" e "fim" são
   * a ordem em que a parede foi desenhada, e isso não aparece na tela depois.
   */
  onDestacarPonta: (end: 'a' | 'b' | null) => void;
  onComprimento: (mm: number) => void;
  onEspessura: (mm: number) => void;
  /** PAREDE CURVA (P2.12): raio e número de facetas do arco desta parede; null = reta. */
  arco?: { raioMm: number; facetas: number } | null;
  onSelecionarArco?: () => void;
  /** CORTINA DE VIDRO e BRISE (P2.20). */
  onCortina?: (c: CortinaDeVidro | null) => void;
  onBrise?: (b: Brise | null) => void;
  /**
   * O painel de COMPOSIÇÃO, montado por quem tem o quantitativo em mãos.
   *
   * Chega como slot, e não como dados: as camadas MEDIDAS saem de
   * `computeQuantities` sobre o modelo inteiro, e este painel só conhece a
   * parede selecionada — o mesmo motivo pelo qual `corpo` vem de fora.
   */
  camadasSlot?: React.ReactNode;
  podeUnir: boolean;
  onDividir: () => void;
  onUnir: () => void;
  /**
   * ESTENDER ATÉ A FACE (P2.58). Cada ponta que tem algo à frente vira um botão.
   *
   * Vem pronto de quem tem o MODELO: achar a face exige percorrer o contorno de
   * todas as paredes e estruturas do pavimento, e este painel só conhece a
   * parede selecionada.
   */
  extensoes?: readonly {
    end: 'a' | 'b';
    to: { x: number; y: number };
    noEixo: { x: number; y: number } | null;
    tipo: 'PAREDE' | 'ESTRUTURA';
    distanciaMm: number;
  }[];
  onEstender?: (end: 'a' | 'b', ateOEixo: boolean) => void;
  /** Volume que esta parede divide com o concreto, em m³. `0` = nenhum. */
  sobreposicaoM3?: number;
  onCedeSobreposicao?: (cede: boolean) => void;
  /**
   * Alterna um dos dois eixos do símbolo da folha. São eixos INDEPENDENTES — as
   * 4 combinações são as 4 variações padrão de porta em planta — por isso dois
   * botões, não um.
   *
   * Os dois valem para as DUAS portas, sem mudar de sentido:
   *
   * | eixo | de abrir | de correr |
   * |---|---|---|
   * | `'hinge'` (Girar) | de qual ponta do vão sai a dobradiça | para qual ponta a folha recolhe |
   * | `'swing'` (Espelhar) | para que lado da parede a folha abre | sobre qual face ela desliza |
   *
   * Na de correr EMBUTIDA `'swing'` não se aplica: a folha vai para dentro da
   * parede, no eixo. Por isso o botão Espelhar não é oferecido nesse caso.
   */
  onFlipAbertura: (axis: 'hinge' | 'swing') => void;
  /**
   * Muda o tamanho da abertura selecionada. Campo omitido fica como está — o
   * painel edita uma medida por vez, e o kernel recusa o que não couber na
   * parede (em comprimento OU em altura), com a medida máxima na mensagem.
   */
  onTamanhoAbertura: (campos: { widthMm?: number; heightMm?: number; sillMm?: number }) => void;
  /**
   * Troca o TIPO da abertura selecionada, mantendo posição e medidas.
   *
   * Faltava, e a falta obrigava a apagar e refazer — perdendo o ajuste de
   * largura, altura e peitoril junto. Com quatro tipos, é o caminho por onde
   * todo mundo passa: ninguém acerta o seletor da barra antes do primeiro
   * clique.
   */
  onTipoAbertura: (kind: TipoDeAbertura, embutida?: boolean) => void;
  /**
   * Troca o MODELO da porta de correr (0.110.0): de correr (folhas no vão), de deslizar (por fora) ou
   * embutida (no bolso). Quem chama roda o lote de `comandosDoModeloDeCorrer` — um Ctrl+Z.
   */
  onModeloCorrer?: (modelo: ModeloDeCorrer) => void;
  /**
   * QUANTAS FOLHAS a de correr tem (07/12/2026: a gaveta não deixava passar de 2 para 3 ou 4 — o "+ Folha" ficava
   * lá no fim). Quem chama roda `comandosDasFolhasDeCorrer`: todas de correr, 80 cm por folha no mínimo.
   */
  onFolhasCorrer?: (n: number) => void;
  /**
   * O painel do TIPO DE ESQUADRIA, montado por quem tem o catálogo e o lote
   * de comandos em mãos (`PainelEsquadria`). Slot pela razão de `camadasSlot`.
   */
  esquadriaSlot?: React.ReactNode;
  /**
   * "N tomadas nesta parede" — montado por quem conhece os ambientes vizinhos
   * (`TomadasNaParede`). Slot pela razão de `camadasSlot`.
   */
  tomadasSlot?: React.ReactNode;
  /**
   * O que o CORPO da parede mede, recortado nas junções (`corpoDaParede`, 17/12/2026): o comprimento real e as
   * duas faces, em mm — o que vai para o orçamento.
   *
   * Vem de fora porque depende do NÍVEL inteiro — a espessura das VIZINHAS, não a desta parede — e este painel só
   * conhece a selecionada.
   */
  corpo?: MedidasDoCorpo | null;
}

type TipoDeAbertura = 'door' | 'window' | 'passage' | 'sliding';

/** 2, 3 ou 4 folhas, todas de correr — o que o seletor da gaveta oferece; o resto é "personalizada". */
const folhasNoSeletor = (a: Pick<Opening, 'configuracao'>) => {
  const n = folhasDaPortaDeCorrer(a);
  return n != null && n >= 2 && n <= 4 ? n : null;
};

export default function PainelParedeSelecionada({
  parede,
  abertura,
  custo,
  custoDesatualizado,
  pontaQueAnda,
  arrastaCanto,
  aLivre,
  bLivre,
  onEscolherPonta,
  onDestacarPonta,
  onComprimento,
  onEspessura,
  arco,
  onSelecionarArco,
  onCortina,
  onBrise,
  camadasSlot,
  podeUnir,
  onDividir,
  onUnir,
  extensoes,
  onEstender,
  sobreposicaoM3 = 0,
  onCedeSobreposicao,
  onFlipAbertura,
  onTamanhoAbertura,
  onTipoAbertura,
  onModeloCorrer,
  onFolhasCorrer,
  esquadriaSlot,
  tomadasSlot,
  corpo = null,
}: Props) {
  if (!parede && !abertura) return null;

  return (
    <div className="border-b border-slate-200 bg-slate-50 px-4 py-3">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
        {parede ? 'Parede selecionada' : 'Abertura selecionada'}
      </h3>

      {/* O mesmo nome que sai no Tag do IFC e no diff da aba Versões — ver
          `IdentificadorDoElemento`. */}
      <IdentificadorDoElemento
        uid={(parede ?? abertura)?.uid}
        familia={parede ? 'wall' : 'opening'}
      />
      <CustoDoElemento custo={custo} desatualizado={!!custoDesatualizado} />

      {parede && (
        <ComprimentoEEspessura
          parede={parede}
          pontaQueAnda={pontaQueAnda}
          arrastaCanto={arrastaCanto}
          aLivre={aLivre}
          bLivre={bLivre}
          onEscolherPonta={onEscolherPonta}
          onDestacarPonta={onDestacarPonta}
          onComprimento={onComprimento}
          onEspessura={onEspessura}
          camadasSlot={camadasSlot}
          podeUnir={podeUnir}
          onDividir={onDividir}
          onUnir={onUnir}
          extensoes={extensoes}
          onEstender={onEstender}
          corpo={corpo}
        />
      )}

      {parede && arco && (
        <div className="mt-2 flex items-center justify-between gap-2 rounded border border-slate-200 bg-white px-2 py-1.5 text-[11px] text-slate-600" data-testid="parede-curva-info">
          <span>
            Faceta de <strong>parede curva</strong> · raio {(arco.raioMm / 1000).toFixed(2).replace('.', ',')} m · {arco.facetas} faceta{arco.facetas === 1 ? '' : 's'}
          </span>
          {onSelecionarArco && arco.facetas > 1 && (
            <button type="button" className="text-blue-700 hover:underline" onClick={onSelecionarArco}>
              Selecionar o arco
            </button>
          )}
        </div>
      )}

      {parede && onCortina && onBrise && <SecaoFachada parede={parede} onCortina={onCortina} onBrise={onBrise} />}

      {parede && tomadasSlot}

      {parede && (
        <ControleDeSobreposicao
          visivel={sobreposicaoM3 > 0 && !!onCedeSobreposicao}
          cede={parede.cedeSobreposicao === true}
          volumeM3={sobreposicaoM3}
          onCede={(v) => onCedeSobreposicao?.(v)}
        />
      )}

      {abertura && (
        <>
          <p className="mt-2 text-xs text-slate-600">
            {/* Vírgula, não ponto: é a convenção do país e a mesma do campo de
                comprimento logo acima — duas grafias de decimal na mesma caixa
                fazem parecer que uma delas é de outro sistema. */}
            {nomeDaAbertura(abertura)} a{' '}
            {(abertura.offsetMm / 1000).toFixed(2).replace('.', ',')} m do início da parede.
          </p>

          {/* TROCAR O TIPO sem refazer. Posição e medidas ficam — trocar o tipo
              é dizer O QUE a abertura é, não onde está nem quanto mede. */}
          <label className="mt-2 flex items-center gap-2 text-xs text-slate-600">
            Tipo
            <select
              value={abertura.kind}
              onChange={(e) => onTipoAbertura(e.target.value as TipoDeAbertura)}
              aria-label="Tipo da abertura"
              className="rounded-md border border-gray-300 px-2 py-1 text-xs bg-white enabled:hover:border-gray-400"
            >
              <option value="door">Porta</option>
              <option value="sliding">Porta de correr</option>
              <option value="window">Janela</option>
              <option value="passage">Vão livre</option>
            </select>
          </label>

          {abertura.kind === 'sliding' && (
            <label className="mt-2 flex items-center gap-2 text-xs text-slate-600">
              Modelo
              <select
                value={modeloDeCorrer(abertura)}
                onChange={(e) => onModeloCorrer?.(e.target.value as ModeloDeCorrer)}
                aria-label="Modelo da porta de correr"
                className="rounded-md border border-gray-300 px-2 py-1 text-xs bg-white enabled:hover:border-gray-400"
              >
                <option value="correr">De correr (folhas)</option>
                <option value="deslizar">De deslizar</option>
                <option value="embutida">Embutida</option>
              </select>
            </label>
          )}

          {abertura.kind === 'sliding' && modeloDeCorrer(abertura) === 'correr' && onFolhasCorrer && (
            <label className="mt-2 flex items-center gap-2 text-xs text-slate-600">
              Folhas
              <select
                value={folhasNoSeletor(abertura) ?? 'personalizada'}
                onChange={(e) => onFolhasCorrer(Number(e.target.value))}
                aria-label="Folhas da porta de correr"
                title="Todas de correr, cada uma no seu trilho a partir de 3; a largura sobe para 80 cm por folha se estiver menor"
                className="rounded-md border border-gray-300 px-2 py-1 text-xs bg-white enabled:hover:border-gray-400"
              >
                {/* Com folha fixa (ou mais de 4), a configuração é do bloco Folhas lá embaixo: o seletor só a nomeia. */}
                {folhasNoSeletor(abertura) == null && (
                  <option value="personalizada" disabled>
                    {abertura.configuracao?.folhas.length ?? 0} folhas (personalizada)
                  </option>
                )}
                {[2, 3, 4].map((n) => (
                  <option key={n} value={n}>
                    {n} folhas
                  </option>
                ))}
              </select>
            </label>
          )}

          {/* Em CENTÍMETROS (P2.46), e não em metros como o comprimento de
              parede nem em milímetros como era até 23/09/2026: é a unidade em
              que vão de esquadria se especifica e se desenha ("porta 80×210"),
              e é a mesma do seletor de largura da barra ao inserir. A casa
              decimal só aparece quando existe — ver `blueprintMedidaCm`. */}
          <CampoMedida
            rotulo="Largura"
            valor={mmParaCm(abertura.widthMm)}
            casas={casasEmCm(abertura.widthMm)}
            sufixo="cm"
            chave={`${abertura.id}:l:${abertura.widthMm}`}
            aoAplicar={(cm) => onTamanhoAbertura({ widthMm: cmParaMm(cm) })}
            ariaLabel="Largura da abertura, em centímetros"
          />
          <CampoMedida
            rotulo="Altura"
            valor={mmParaCm(abertura.heightMm)}
            casas={casasEmCm(abertura.heightMm)}
            sufixo="cm"
            chave={`${abertura.id}:a:${abertura.heightMm}`}
            aoAplicar={(cm) => onTamanhoAbertura({ heightMm: cmParaMm(cm) })}
            ariaLabel="Altura da abertura, em centímetros"
          />
          {/* Peitoril fica de fora só na PORTA, onde é sempre zero (o vão nasce
              no piso) e um campo de um valor só é ruído. Vão livre tem: subir o
              peitoril é o que transforma uma passagem num passa-prato. */}
          {abertura.kind !== 'door' && (
            <CampoMedida
              rotulo="Peitoril"
              valor={mmParaCm(abertura.sillMm)}
              casas={casasEmCm(abertura.sillMm)}
              sufixo="cm"
              chave={`${abertura.id}:p:${abertura.sillMm}`}
              aoAplicar={(cm) => onTamanhoAbertura({ sillMm: cmParaMm(cm) })}
              ariaLabel="Altura do peitoril, em centímetros"
            />
          )}

          {/* Quem tem FOLHA tem lado: porta de abrir e porta de correr. Janela é
              simétrica no desenho (linha reta através da parede) e vão livre não
              tem símbolo nenhum — nos dois, girar e espelhar não teriam o que
              mover.

              A de correr usava os mesmos dois booleanos do kernel desde que
              nasceu, e o desenho já os respeitava; faltavam só os botões aqui.
              Sem eles, a única forma de mudar para que ponta a folha recolhe era
              apagar a abertura e inserir de novo do outro lado. */}
          {(abertura.kind === 'door' || abertura.kind === 'sliding') && (
            <div className="mt-3 flex gap-2">
              <BotaoTexto
                icone={FlipHorizontal}
                rotulo="Girar"
                onClick={() => onFlipAbertura('hinge')}
                titulo={
                  abertura.kind === 'sliding'
                    ? 'Recolhe a folha para a outra ponta do vão'
                    : 'Move a dobradiça para a outra ponta do vão'
                }
              />
              {/* ESPELHAR só existe onde há duas faces para escolher.
                  Na de correr EMBUTIDA a folha vai para dentro da parede, no
                  eixo — `swingReversed` não muda um pixel do desenho. Um botão
                  que não faz nada ensina a ignorar o botão, e é a mesma razão
                  pela qual o seletor de folha só aparece com "de correr". */}
              {/* Na de correr de FOLHAS (0.110.0) elas correm no vão, em trilhos: também não há face. */}
              {!(abertura.kind === 'sliding' && modeloDeCorrer(abertura) !== 'deslizar') && (
                <BotaoTexto
                  icone={FlipVertical}
                  rotulo="Espelhar"
                  onClick={() => onFlipAbertura('swing')}
                  titulo={
                    abertura.kind === 'sliding'
                      ? 'Faz a folha correr pela outra face da parede'
                      : 'Abre para o outro lado da parede'
                  }
                />
              )}
            </div>
          )}

          {esquadriaSlot}
        </>
      )}
    </div>
  );
}

/** O que o corpo da parede mede (`corpoDaParede`), em mm. */
export interface MedidasDoCorpo {
  comprimentoMm: number;
  faceEsquerdaMm: number;
  faceDireitaMm: number;
}

/** Em metros com 2 casas, arredondado no CENTÍMETRO inteiro — `(3775 / 1000).toFixed(2)` dá 3,77 pelo binário. */
const metros = (mm: number) => (Math.round(mm / 10) / 100).toFixed(2).replace('.', ',');

/** Só quando algo difere do eixo em 1 mm ou mais — parede solta não ganha uma linha repetindo o campo. */
const mostraCorpo = (c: MedidasDoCorpo, eixoMm: number) =>
  [c.comprimentoMm, c.faceEsquerdaMm, c.faceDireitaMm].some((v) => Math.abs(v - eixoMm) >= 1);

function ComprimentoEEspessura({
  parede,
  pontaQueAnda,
  arrastaCanto,
  aLivre,
  bLivre,
  onEscolherPonta,
  onDestacarPonta,
  onComprimento,
  onEspessura,
  camadasSlot,
  podeUnir,
  onDividir,
  onUnir,
  extensoes,
  onEstender,
  corpo,
}: {
  parede: Wall;
  pontaQueAnda: 'a' | 'b' | null;
  arrastaCanto: boolean;
  aLivre: boolean;
  bLivre: boolean;
  onEscolherPonta: (end: 'a' | 'b') => void;
  onDestacarPonta: (end: 'a' | 'b' | null) => void;
  onComprimento: (mm: number) => void;
  onEspessura: (mm: number) => void;
  camadasSlot?: React.ReactNode;
  podeUnir: boolean;
  onDividir: () => void;
  onUnir: () => void;
  /**
   * ESTENDER ATÉ A FACE (P2.58). Cada ponta que tem algo à frente vira um botão.
   *
   * Vem pronto de quem tem o MODELO: achar a face exige percorrer o contorno de
   * todas as paredes e estruturas do pavimento, e este painel só conhece a
   * parede selecionada.
   */
  extensoes?: readonly {
    end: 'a' | 'b';
    to: { x: number; y: number };
    noEixo: { x: number; y: number } | null;
    tipo: 'PAREDE' | 'ESTRUTURA';
    distanciaMm: number;
  }[];
  onEstender?: (end: 'a' | 'b', ateOEixo: boolean) => void;
  /** Ver `corpo` nas props do painel. `null` quando não se aplica. */
  corpo: MedidasDoCorpo | null;
}) {
  const comprimentoMm = wallLength(parede);

  const dica =
    pontaQueAnda === null
      ? ''
      : arrastaCanto
        ? `estica a ponta ${pontaQueAnda === 'a' ? 'inicial' : 'final'} — o canto vai junto`
        : `estica a ponta ${pontaQueAnda === 'a' ? 'inicial' : 'final'} (livre)`;

  /**
   * De onde a nova medida cresce.
   *
   * "Início" e "Fim" são a ordem em que a parede foi DESENHADA, e isso não
   * aparece na tela depois — por isso passar o mouse acende a ponta no desenho.
   * Sem esse retorno, os dois botões seriam adivinhação, e adivinhar errado
   * numa parede com os dois cantos fechados move o lado errado da planta.
   */
  const pontas: { end: 'a' | 'b'; rotulo: string; livre: boolean }[] = [
    { end: 'a', rotulo: 'Início', livre: aLivre },
    { end: 'b', rotulo: 'Fim', livre: bLivre },
  ];

  return (
    <>
      <CampoMedida
        rotulo="Comprimento"
        valor={mmToMeters(comprimentoMm)}
        casas={2}
        sufixo="m"
        chave={`${parede.id}:${comprimentoMm}`}
        aoAplicar={(metros) => onComprimento(Math.round(metros * 1000))}
        ariaLabel={`Comprimento da parede, em metros. ${dica}`}
      />
      {pontaQueAnda !== null && (
        <div
          className="mt-1.5"
          onMouseLeave={() => onDestacarPonta(null)}
        >
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-slate-500">Estica a ponta</span>
            {pontas.map(({ end, rotulo, livre }) => (
              <button
                key={end}
                type="button"
                onClick={() => onEscolherPonta(end)}
                onMouseEnter={() => onDestacarPonta(end)}
                onFocus={() => onDestacarPonta(end)}
                onBlur={() => onDestacarPonta(null)}
                aria-pressed={pontaQueAnda === end}
                title={
                  livre
                    ? `${rotulo}: ponta livre — nada mais se mexe`
                    : `${rotulo}: ponta presa — o canto vai junto`
                }
                className={`rounded-[6px] border px-2 py-0.5 text-[11px] font-medium transition-colors ${
                  pontaQueAnda === end
                    ? 'border-blue-600 bg-blue-50 text-blue-700'
                    : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {rotulo}
              </button>
            ))}
          </div>
          {dica && <p className="mt-1 text-[11px] text-slate-400">{dica}</p>}
        </div>
      )}

      {/* O COMPRIMENTO REAL E AS DUAS FACES, ao lado do de eixo (17/12/2026; substituiu o "livre entre faces").
          O campo acima edita o EIXO, porque é ele que a geometria move — trocar o campo pelo real faria digitar 4,00
          produzir outra parede, e a conta de volta é ambígua quando as pontas têm vizinhas de espessuras diferentes.
          Dois números com NOMES diferentes, em vez de um número ambíguo: o mesmo padrão do quantitativo (Piso × Eixo).
          A face mais curta é o vão livre que se confere com a trena. */}
      {corpo && mostraCorpo(corpo, comprimentoMm) && (
        <p className="mt-1 text-[11px] text-slate-600" data-testid="comprimento-real">
          Comprimento real <strong className="font-medium text-slate-800">{metros(corpo.comprimentoMm)} m</strong>
          {' · faces '}
          <strong className="font-medium text-slate-800">
            {metros(corpo.faceEsquerdaMm)} e {metros(corpo.faceDireitaMm)} m
          </strong>
          {' · eixo '}
          {metros(comprimentoMm)} m
        </p>
      )}

      {/* O seletor de espessura só existe na parede HOMOGÊNEA.
          Com composição, a espessura é a SOMA das camadas — o kernel recusa
          `SetThickness` ali (`THICKNESS_FROM_LAYERS`), então um seletor deixado
          na tela ofereceria uma edição que não acontece. O total aparece em
          leitura dentro do painel de camadas. */}
      {!parede.camadas?.length && (
        <label className="mt-2 flex items-center gap-2 text-xs font-semibold text-slate-500">
          Espessura
          <select
            value={parede.thicknessMm}
            onChange={(e) => onEspessura(Number(e.target.value))}
            className="rounded-md border border-gray-300 px-2 py-1 text-xs font-normal text-slate-800 bg-white enabled:hover:border-gray-400"
          >
            {[100, 150, 200, 250].map((mm) => (
              <option key={mm} value={mm}>
                {mm} mm
              </option>
            ))}
          </select>
        </label>
      )}

      {camadasSlot}

      <div className="mt-3 flex gap-2">
        <BotaoTexto icone={Scissors} rotulo="Dividir" onClick={onDividir} />
        <BotaoTexto
          icone={Combine}
          rotulo="Unir"
          onClick={onUnir}
          disabled={!podeUnir}
          titulo={
            podeUnir
              ? 'Une com a parede colinear vizinha'
              : 'Só é possível unir com uma parede colinear, de mesma espessura, que compartilhe uma ponta'
          }
        />
      </div>

      {/* ESTENDER ATÉ A FACE (P2.58) — pedido do usuário.
          A FACE é onde a alvenaria nova encosta na existente (o que se vê e o
          que se constrói) e, desde o kernel 0.131.0, já fecha o ambiente. O
          atalho "até o eixo" fica para quem quer a ponta no encontro dos eixos
          (F2-4, 17/12/2026) — a medida pelo corpo sai igual. */}
      {onEstender && (extensoes?.length ?? 0) > 0 && (
        <div className="mt-2 space-y-1" data-testid="estender-ate-face">
          {extensoes!.map((e) => (
            <div key={e.end} className="flex items-center gap-1.5">
              <BotaoTexto
                icone={MoveRight}
                rotulo={`Estender ${e.end === 'a' ? 'início' : 'fim'} ${e.distanciaMm} mm`}
                onClick={() => onEstender(e.end, false)}
                titulo={`Leva a ponta até a face ${e.tipo === 'ESTRUTURA' ? 'da peça estrutural' : 'da parede'} que está à frente`}
              />
              {e.noEixo && (
                <button
                  type="button"
                  onClick={() => onEstender(e.end, true)}
                  title="Vai até o EIXO da outra parede, e não até a face. A face já fecha o ambiente e a medida sai igual; use o eixo se quiser a ponta no encontro dos eixos"
                  className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-50"
                  data-testid={`estender-eixo-${e.end}`}
                >
                  até o eixo
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function BotaoTexto({
  icone: Icone,
  rotulo,
  onClick,
  disabled,
  titulo,
}: {
  icone: React.ElementType;
  rotulo: string;
  onClick: () => void;
  disabled?: boolean;
  titulo?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={titulo ?? rotulo}
      className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
    >
      <Icone className="h-3.5 w-3.5" />
      {rotulo}
    </button>
  );
}

/**
 * FACHADA (P2.20): a parede pode ser CORTINA DE VIDRO (pele de painéis entre
 * montantes — sem alvenaria no quantitativo, IfcCurtainWall, vidro no 3D) e/ou
 * levar BRISE numa face (lâminas afastadas; m² e nº de lâminas no quantitativo).
 */
function SecaoFachada({ parede, onCortina, onBrise }: { parede: Wall; onCortina: (c: CortinaDeVidro | null) => void; onBrise: (b: Brise | null) => void }) {
  const campo = 'h-7 w-20 rounded border border-gray-300 px-1.5 text-xs text-slate-800 bg-white enabled:hover:border-gray-400';
  const c = parede.cortina ?? null;
  const b = parede.brise ?? null;
  const numero = (valor: number, aoMudar: (v: number) => void, min: number, step = 10) => (
    <input
      type="number"
      key={`${parede.id}-${valor}-${min}`}
      defaultValue={valor}
      min={min}
      step={step}
      onBlur={(e) => {
        const v = Math.round(Number(e.target.value));
        if (Number.isFinite(v) && v >= min && v !== valor) aoMudar(v);
      }}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      className={campo}
    />
  );
  return (
    <div className="mt-3 border-t border-slate-200 pt-3" data-testid="secao-fachada">
      <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Fachada</h4>
      <label className="mt-2 flex items-center gap-2 text-xs text-slate-700">
        <input type="checkbox" checked={!!c} onChange={(e) => onCortina(e.target.checked ? { moduloMm: 1200, montanteMm: 60, painel: 'VIDRO' } : null)} aria-label="Cortina de vidro" />
        Cortina de vidro <span className="text-slate-400">(sem alvenaria; m² de painel e metros de montante)</span>
      </label>
      {c && (
        <div className="mt-1.5 grid grid-cols-3 gap-2 text-[11px] text-slate-600" data-testid="campos-da-cortina">
          <label className="flex flex-col gap-0.5">
            Painel
            <select value={c.painel} onChange={(e) => onCortina({ ...c, painel: e.target.value as CortinaDeVidro['painel'] })} aria-label="Painel da cortina" className="h-7 rounded border border-gray-300 px-1 text-xs bg-white enabled:hover:border-gray-400">
              {PAINEIS_DE_CORTINA.map((p) => (
                <option key={p} value={p}>{ROTULO_DO_PAINEL_DE_CORTINA[p]}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-0.5">Módulo (mm){numero(c.moduloMm, (v) => onCortina({ ...c, moduloMm: v }), 300, 50)}</label>
          <label className="flex flex-col gap-0.5">Montante (mm){numero(c.montanteMm, (v) => onCortina({ ...c, montanteMm: v }), 20, 5)}</label>
        </div>
      )}
      <label className="mt-2 flex items-center gap-2 text-xs text-slate-700">
        <input type="checkbox" checked={!!b} onChange={(e) => onBrise(e.target.checked ? { orientacao: 'HORIZONTAL', laminaMm: 150, passoMm: 300, afastamentoMm: 300, lado: 'DIREITA' } : null)} aria-label="Brise" />
        Brise <span className="text-slate-400">(lâminas afastadas de uma face; m² de fachada e nº de lâminas)</span>
      </label>
      {b && (
        <div className="mt-1.5 grid grid-cols-3 gap-2 text-[11px] text-slate-600" data-testid="campos-do-brise">
          <label className="flex flex-col gap-0.5">
            Lâminas
            <select value={b.orientacao} onChange={(e) => onBrise({ ...b, orientacao: e.target.value as Brise['orientacao'] })} aria-label="Orientação do brise" className="h-7 rounded border border-gray-300 px-1 text-xs bg-white enabled:hover:border-gray-400">
              {ORIENTACOES_DE_BRISE.map((o) => (
                <option key={o} value={o}>{o === 'HORIZONTAL' ? 'Horizontais' : 'Verticais'}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-0.5">
            Face
            <select value={b.lado} onChange={(e) => onBrise({ ...b, lado: e.target.value as Brise['lado'] })} aria-label="Face do brise" className="h-7 rounded border border-gray-300 px-1 text-xs bg-white enabled:hover:border-gray-400">
              <option value="DIREITA">Direita (de A para B)</option>
              <option value="ESQUERDA">Esquerda (de A para B)</option>
            </select>
          </label>
          <label className="flex flex-col gap-0.5">Lâmina (mm){numero(b.laminaMm, (v) => onBrise({ ...b, laminaMm: v, passoMm: Math.max(b.passoMm, v) }), 20)}</label>
          <label className="flex flex-col gap-0.5">Passo (mm){numero(b.passoMm, (v) => onBrise({ ...b, passoMm: Math.max(v, b.laminaMm) }), 20)}</label>
          <label className="flex flex-col gap-0.5">Afastamento (mm){numero(b.afastamentoMm, (v) => onBrise({ ...b, afastamentoMm: v }), 0, 50)}</label>
        </div>
      )}
    </div>
  );
}
