// @ts-nocheck — mesmo motivo do components/blueprint/Blueprint3DViewer.tsx: os elementos three intrínsecos
// (<mesh>, <ambientLight>…) só existem via a augmentation global de JSX do @react-three/fiber, tirada do programa
// TS (types/react-three-stubs.d.ts) por quebrar o className no codebase inteiro. O que dá para tipar mora fora
// daqui, em `utils/espelhoDeVendas3dMalha.ts` (grupos, toque, paleta); este arquivo se confere no navegador, pelo
// harness `docs/spikes/espelho-vendas-3d` (com servidor NOVO), que acusa qualquer erro de console.
/**
 * A CENA do Espelho de Vendas 3D (09/11/2026): as torres em prismas, um por unidade, na cor do status.
 * Plano: docs/planos/2026-11-09-espelho-de-vendas-3d.md.
 *
 * ⚠️ Este é o ÚNICO arquivo do espelho que importa three. Só entra por `React.lazy` (ver `Espelho3D.tsx`): o
 * three (~600 KB) não pode cair no pacote de entrada dos portais.
 *
 * Desenho: uma malha por status (`gruposDoEspelho`), não uma por unidade — o prédio de 500 unidades custa meia
 * dúzia de chamadas de desenho. O toque devolve o triângulo; `prismaDaFace` diz de qual unidade ele é. Quadro só
 * quando algo muda (`frameloop="demand"`): parado, o espelho não gasta bateria do tablet.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useThree } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { SaleUnitStatus } from '../../lib/salesAnalysis';
import { ehClique } from '../../utils/blueprint3dSelecao';
import type { CenaDoEspelho, PrismaDoEspelho } from '../../utils/espelhoDeVendas3d';
import type { VizinhoNoEspelho } from '../../utils/espelhoEntorno';
import {
  COR_DA_UNIDADE_APAGADA,
  COR_DO_PISO_SEM_UNIDADE,
  gruposDoEspelho,
  iniciosDasFaces,
  prismaDaFace,
  type ChaveDoGrupo,
  type PaletaDoEspelho,
} from '../../utils/espelhoDeVendas3dMalha';
import { janelaAcesa, LUZES_DO_DIA, LUZ_PADRAO, type PresetDeLuz } from '../../utils/espelhoDeVendas3dLuz';
import { reduzMovimento } from './webglDisponivel';

export interface Espelho3DCenaProps {
  cena: CenaDoEspelho;
  paleta: PaletaDoEspelho;
  /** Só este status fica colorido; os outros esmaecem. null = todos. */
  destaque: SaleUnitStatus | null;
  selecionada: string | null;
  onSelecionar: (unitId: string | null) => void;
  /** A luz do dia (F7): sol, ambiente, chão, arestas e, à noite, as unidades acesas. Ausente = dia. */
  luz?: PresetDeLuz;
  /**
   * O sol do lugar (E4): de onde a luz vem, unitária, nos eixos da cena. Com ele o sol do preset sai desta direção e
   * faz sombra (no chão, nas torres e a dos vizinhos). null/ausente = a luz F7 de sempre, sem sombra.
   */
  sol?: [number, number, number] | null;
  /** Os prédios vizinhos (E4), em cinza, no referencial do desenho das torres. null/ausente = não desenha. */
  vizinhos?: readonly VizinhoNoEspelho[] | null;
  /** Unidades esmaecidas por um filtro de quem chama (página de venda "Prédio que gira"); seguem tocáveis. */
  foraDoFiltro?: ReadonlySet<string> | null;
  /** Gira devagar sozinho até a primeira interação (página de venda); com movimento reduzido, nunca. */
  girarSozinho?: boolean;
}

/** O cinza dos vizinhos: neutro, para não competir com a cor do status. */
const COR_DO_VIZINHO = '#b8bec8';

/** mm do modelo → metros da cena. */
const M = 1 / 1000;

/** O prisma em metros, com o centro da cena na origem: planta (x, y) → chão (x, −z); a altura sobe em y. */
function geometriaDoPrisma(p: Pick<PrismaDoEspelho, 'anel' | 'baseMm' | 'topoMm'>, cx: number, cy: number): THREE.BufferGeometry {
  const forma = new THREE.Shape(p.anel.map((q) => new THREE.Vector2((q.x - cx) * M, (q.y - cy) * M)));
  const g = new THREE.ExtrudeGeometry(forma, { depth: (p.topoMm - p.baseMm) * M, bevelEnabled: false });
  g.rotateX(-Math.PI / 2);
  g.translate(0, p.baseMm * M, 0);
  // Sem índice: o triângulo k são os vértices 3k..3k+2, e é assim que `prismaDaFace` conta.
  return g.index ? g.toNonIndexed() : g;
}

/** De onde a câmera olha: de frente, um pouco de lado e de cima. */
const DIRECAO_DA_CAMERA = new THREE.Vector3(0.55, 0.42, 0.72).normalize();

/**
 * Enquadra as torres inteiras na tela, qualquer que seja o formato dela: o campo de visão do three é o VERTICAL, e
 * numa tela em pé (celular) a largura é que aperta — sem isto as torres saíam cortadas dos lados. Roda ao montar e
 * quando a tela muda de formato; girar e aproximar depois disso é de quem usa.
 */
const Enquadrar: React.FC<{ alvo: [number, number, number]; raioDaCena: number }> = ({ alvo, raioDaCena }) => {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const controles = useThree((s) => s.controls) as unknown as { target: THREE.Vector3; update: () => void } | null;
  const aspecto = useThree((s) => s.size.width / Math.max(1, s.size.height));
  const invalidar = useThree((s) => s.invalidate);
  const [ax, ay, az] = alvo;
  useEffect(() => {
    const vertical = (camera.fov * Math.PI) / 180;
    const horizontal = 2 * Math.atan(Math.tan(vertical / 2) * aspecto);
    const distancia = (raioDaCena / Math.sin(Math.min(vertical, horizontal) / 2)) * 1.05;
    camera.position.set(ax + DIRECAO_DA_CAMERA.x * distancia, ay + DIRECAO_DA_CAMERA.y * distancia, az + DIRECAO_DA_CAMERA.z * distancia);
    camera.lookAt(ax, ay, az);
    camera.updateProjectionMatrix();
    if (controles) {
      controles.target.set(ax, ay, az);
      controles.update();
    }
    invalidar();
  }, [camera, controles, aspecto, raioDaCena, ax, ay, az, invalidar]);
  return null;
};

interface MalhaDoGrupo {
  chave: ChaveDoGrupo;
  /** À noite o grupo de cada status se parte em dois: as unidades acesas (que emitem a cor do status) e as outras. */
  acesa: boolean;
  prismas: PrismaDoEspelho[];
  geometria: THREE.BufferGeometry;
  inicios: number[];
}

/** O centro, a altura e o tamanho da cena, em metros — o `<Canvas>` (câmera) e o corpo (luz, chão) leem os mesmos. */
function medidasDaCena(cena: CenaDoEspelho) {
  const cx = (cena.caixa.minX + cena.caixa.maxX) / 2;
  const cy = (cena.caixa.minY + cena.caixa.maxY) / 2;
  const largura = (cena.caixa.maxX - cena.caixa.minX) * M;
  const profundidade = (cena.caixa.maxY - cena.caixa.minY) * M;
  // Do subsolo mais fundo (base < 0) ao topo: desde 10/11/2026 o subsolo é desenhado e entra no enquadramento.
  const fundo = Math.min(cena.caixa.baseMm, 0) * M;
  const topo = Math.max(cena.caixa.topoMm, 0) * M;
  const altura = topo - fundo;
  return {
    cx,
    cy,
    fundo,
    topo,
    temSubsolo: fundo < 0,
    raio: Math.max(largura, profundidade, altura, 10),
    /** A esfera que envolve as torres inteiras, com o subsolo — é ela que a câmera enquadra. */
    raioDaCena: Math.max(Math.hypot(largura, profundidade, altura) / 2, 5),
  };
}

/**
 * Tudo o que vai DENTRO do `<Canvas>` — e, com isso, as geometrias que a cena cria e libera.
 *
 * ⚠️ VAZAMENTO NA GPU (13/12/2026): até aqui as geometrias eram criadas e liberadas no componente que DESENHA o
 * `<Canvas>`, ou seja, no React do DOM. As malhas vivem no reconciliador do próprio `<Canvas>`, que troca a geometria
 * da malha DEPOIS. Daí a ordem: o efeito liberava a geometria antiga (`dispose`), um quadro ainda a desenhava (a
 * malha não tinha trocado), o renderer a registrava DE NOVO, e ninguém mais a liberava. Medido: +2 geometrias por
 * unidade escolhida, +4 a +7 por troca de luz com janelas acesas e por troca de forma, até recarregar a página.
 * Aqui dentro, o efeito que libera roda no MESMO reconciliador das malhas, depois de elas trocarem.
 * Sonda: c:/tmp/pwtest/sonda-vazamento-espelho.cjs (fora do repositório: o jsdom não tem WebGL).
 */
const CorpoDaCena: React.FC<Espelho3DCenaProps> = ({ cena, paleta, destaque, selecionada, onSelecionar, luz = LUZES_DO_DIA[LUZ_PADRAO], sol = null, vizinhos = null, foraDoFiltro = null, girarSozinho = false }) => {
  const [girando, setGirando] = useState(() => girarSozinho && !reduzMovimento());
  const fracaoAcesa = luz.janelas.fracao;
  const { cx, cy, fundo, topo, temSubsolo, raio, raioDaCena } = medidasDaCena(cena);
  const alvo = useMemo<[number, number, number]>(() => [0, (fundo + topo) / 2, 0], [fundo, topo]);

  // Os vizinhos (E4): um prisma cinza cada, do chão à altura dele. O chão cresce para caber o mais longe.
  const doEntorno = useMemo(() => {
    if (!vizinhos || vizinhos.length === 0) return null;
    const partes = vizinhos.map((v) => geometriaDoPrisma({ anel: v.anel, baseMm: 0, topoMm: v.alturaMm }, cx, cy));
    const geometria = mergeGeometries(partes, false);
    for (const parte of partes) parte.dispose();
    const alcance = Math.max(...vizinhos.flatMap((v) => v.anel.map((q) => Math.hypot((q.x - cx) * M, (q.y - cy) * M))));
    return geometria ? { geometria, alcance } : null;
  }, [vizinhos, cx, cy]);
  useEffect(() => () => doEntorno?.geometria.dispose(), [doEntorno]);
  const raioDoChao = Math.max(raio * 1.6, (doEntorno?.alcance ?? 0) * 1.15);
  // A sombra cobre o chão inteiro: a câmera da luz é um quadrado do tamanho do chão, olhando a origem.
  const comSombra = !!sol;
  const posicaoDoSol: [number, number, number] = sol
    ? [sol[0] * raioDoChao * 2, sol[1] * raioDoChao * 2, sol[2] * raioDoChao * 2]
    : [raio * luz.sol.direcao[0], raio * luz.sol.direcao[1], raio * luz.sol.direcao[2]];

  const { malhas, arestas } = useMemo(() => {
    const ms: MalhaDoGrupo[] = [];
    const linhas: THREE.BufferGeometry[] = [];
    for (const g of gruposDoEspelho(cena.prismas, foraDoFiltro)) {
      // O piso sem unidade nunca acende; de dia ninguém acende (um grupo só por status, como sempre foi).
      const acesas = g.chave === 'piso' || g.chave === 'fora' ? [] : g.prismas.filter((p) => janelaAcesa(p.unitId, fracaoAcesa));
      const partesDoGrupo = acesas.length > 0 ? [g.prismas.filter((p) => !acesas.includes(p)), acesas] : [g.prismas];
      partesDoGrupo.forEach((prismas, k) => {
        if (prismas.length === 0) return;
        const partes = prismas.map((p) => geometriaDoPrisma(p, cx, cy));
        for (const parte of partes) linhas.push(new THREE.EdgesGeometry(parte));
        const geometria = mergeGeometries(partes, false);
        if (geometria) ms.push({ chave: g.chave, acesa: k === 1, prismas, geometria, inicios: iniciosDasFaces(partes.map((x) => x.attributes.position.count / 3)) });
        for (const parte of partes) parte.dispose();
      });
    }
    const juntas = linhas.length > 0 ? mergeGeometries(linhas, false) : null;
    for (const l of linhas) l.dispose();
    return { malhas: ms, arestas: juntas };
  }, [cena.prismas, cx, cy, fracaoAcesa, foraDoFiltro]);
  useEffect(
    () => () => {
      for (const m of malhas) m.geometria.dispose();
      arestas?.dispose();
    },
    [malhas, arestas],
  );

  const daSelecionada = useMemo(() => {
    const p = selecionada ? cena.prismas.find((x) => x.unitId === selecionada) : null;
    if (!p) return null;
    const geometria = geometriaDoPrisma(p, cx, cy);
    return { p, geometria, contorno: new THREE.EdgesGeometry(geometria) };
  }, [selecionada, cena.prismas, cx, cy]);
  useEffect(
    () => () => {
      daSelecionada?.geometria.dispose();
      daSelecionada?.contorno.dispose();
    },
    [daSelecionada],
  );

  const inicioDoToque = useRef<{ x: number; y: number } | null>(null);
  const corDe = (chave: ChaveDoGrupo) => (chave === 'piso' ? COR_DO_PISO_SEM_UNIDADE : chave === 'fora' || (destaque && chave !== destaque) ? COR_DA_UNIDADE_APAGADA : paleta[chave].cor);
  const apagado = (chave: ChaveDoGrupo) => chave === 'fora' || (chave !== 'piso' && destaque != null && chave !== destaque);

  return (
    <>
      <Enquadrar alvo={alvo} raioDaCena={raioDaCena} />
      {/* A luz do dia (F7): os números moram em `utils/espelhoDeVendas3dLuz.ts`, com a trava de que o status segue legível. */}
      <ambientLight color={luz.ambiente.cor} intensity={luz.ambiente.intensidade} />
      {/* `key`: ligar/desligar a sombra recria a luz, para o three refazer o mapa de sombra do zero. */}
      <directionalLight
        key={comSombra ? 'sol-do-lugar' : 'sol-f7'}
        color={luz.sol.cor}
        position={posicaoDoSol}
        intensity={luz.sol.intensidade}
        castShadow={comSombra}
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0005}
        shadow-normalBias={0.02}
        shadow-camera-left={-raioDoChao}
        shadow-camera-right={raioDoChao}
        shadow-camera-top={raioDoChao}
        shadow-camera-bottom={-raioDoChao}
        shadow-camera-near={0.1}
        shadow-camera-far={raioDoChao * 5}
      />
      <directionalLight color={luz.contraluz.cor} position={sol ? [-posicaoDoSol[0], raioDoChao, -posicaoDoSol[2]] : [-raio * luz.sol.direcao[0], raio, -raio * luz.sol.direcao[2]]} intensity={luz.contraluz.intensidade} />

      {/* O chão: a referência de onde a torre pousa. Com subsolo ele fica translúcido (e não grava profundidade), para o
          que está abaixo do térreo aparecer através — como um corte do terreno. Desenhado depois dos prédios. */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]} renderOrder={temSubsolo ? 2 : 0}>
        <circleGeometry args={[raioDoChao, 64]} />
        <meshBasicMaterial color={luz.chao} transparent={temSubsolo} opacity={temSubsolo ? 0.35 : 1} depthWrite={!temSubsolo} />
      </mesh>
      {/* A sombra no chão (E4): uma película só de sombra sobre o chão de sempre, que não recebe luz. */}
      {comSombra && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.01, 0]} receiveShadow renderOrder={temSubsolo ? 3 : 1}>
          <circleGeometry args={[raioDoChao, 64]} />
          <shadowMaterial transparent opacity={0.28} depthWrite={false} />
        </mesh>
      )}

      {doEntorno && (
        <mesh geometry={doEntorno.geometria} castShadow receiveShadow raycast={() => null}>
          <meshStandardMaterial color={COR_DO_VIZINHO} roughness={0.95} metalness={0} />
        </mesh>
      )}

      {malhas.map((m) => (
        <mesh
          key={`${m.chave}:${m.acesa ? 'acesa' : 'apagada'}`}
          geometry={m.geometria}
          castShadow={!apagado(m.chave)}
          receiveShadow
          onPointerDown={(e) => {
            inicioDoToque.current = { x: e.clientX, y: e.clientY };
          }}
          onPointerUp={(e) => {
            // Girar a câmera também solta o dedo em cima de uma unidade: só o toque parado seleciona.
            if (!ehClique(inicioDoToque.current, { x: e.clientX, y: e.clientY })) return;
            e.stopPropagation();
            const p = m.prismas[prismaDaFace(m.inicios, e.faceIndex)];
            onSelecionar(p?.unitId ?? null);
          }}
        >
          {/* O apagado fica translúcido e não esconde: a unidade em destaque do outro lado da torre aparece através dele. */}
          {/* A unidade acesa emite a cor do PRÓPRIO status: à noite ela brilha e continua sendo lida pela legenda. */}
          <meshStandardMaterial
            color={corDe(m.chave)}
            emissive={m.acesa && !apagado(m.chave) ? corDe(m.chave) : '#000000'}
            emissiveIntensity={m.acesa ? luz.janelas.brilho : 0}
            roughness={0.85}
            metalness={0}
            transparent={apagado(m.chave)}
            opacity={apagado(m.chave) ? 0.28 : 1}
            depthWrite={!apagado(m.chave)}
          />
        </mesh>
      ))}

      {arestas && (
        <lineSegments geometry={arestas}>
          <lineBasicMaterial color={luz.arestas.cor} transparent opacity={luz.arestas.opacidade} />
        </lineSegments>
      )}

      {daSelecionada && (
        <group>
          {/* A escolhida: a cor dela inteira (mesmo com o status apagado pelo destaque) e o contorno escuro por cima de tudo. */}
          {/* `transparent` + `renderOrder`: desenha DEPOIS do grupo apagado, que é translúcido e passaria por cima. */}
          <mesh geometry={daSelecionada.geometria} renderOrder={5}>
            <meshStandardMaterial
              color={daSelecionada.p.status ? paleta[daSelecionada.p.status].cor : COR_DO_PISO_SEM_UNIDADE}
              // À noite a escolhida fica sempre acesa: é a que a pessoa está olhando.
              emissive={daSelecionada.p.status && luz.janelas.brilho > 0 ? paleta[daSelecionada.p.status].cor : '#000000'}
              emissiveIntensity={luz.janelas.brilho}
              roughness={0.85}
              transparent
              polygonOffset
              polygonOffsetFactor={-4}
              polygonOffsetUnits={-4}
            />
          </mesh>
          <lineSegments geometry={daSelecionada.contorno} renderOrder={10}>
            <lineBasicMaterial color={luz.textoSobreOCeu === 'claro' ? '#ffffff' : '#0f172a'} depthTest={false} transparent />
          </lineSegments>
        </group>
      )}

      {cena.torres.map((t) => (
        <Html
          key={t.torreId}
          position={[((t.caixa.minX + t.caixa.maxX) / 2 - cx) * M, t.topoMm * M + raio * 0.04, -((t.caixa.minY + t.caixa.maxY) / 2 - cy) * M]}
          center
          zIndexRange={[10, 0]}
          style={{ pointerEvents: 'none' }}
        >
          <span aria-hidden="true" className="whitespace-nowrap rounded-[6px] bg-white/90 px-2 py-0.5 text-xs font-medium text-gray-900 shadow-sm border border-gray-200">
            {t.nome}
          </span>
        </Html>
      ))}

      <OrbitControls
        makeDefault
        target={alvo}
        enableDamping={!reduzMovimento()}
        maxPolarAngle={Math.PI / 2 - 0.04}
        minDistance={raio * 0.35}
        maxDistance={raio * 5}
        autoRotate={girando}
        autoRotateSpeed={1.2}
        onStart={() => setGirando(false)}
      />
    </>
  );
};

const Espelho3DCena: React.FC<Espelho3DCenaProps> = (props) => {
  const { raio } = medidasDaCena(props.cena);
  return (
    // `flat`: sem o mapa de tons do three, que escurecia as cores — a cor do prédio tem de ser a da legenda.
    <Canvas
      flat
      shadows={!!props.cena.entorno}
      frameloop="demand"
      dpr={[1, 1.5]}
      camera={{ position: [raio, raio, raio * 2], fov: 40, near: 0.1, far: raio * 40 }}
      onPointerMissed={() => props.onSelecionar(null)}
      gl={{ antialias: true, alpha: true }}
    >
      <CorpoDaCena {...props} />
    </Canvas>
  );
};

export default Espelho3DCena;
