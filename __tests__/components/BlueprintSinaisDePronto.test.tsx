// @vitest-environment jsdom
/**
 * SINAIS DE "PRONTO" da Planta Inteligente (12/12/2026).
 *
 * Os roteiros de conferência esperavam 35–51 s em `waitForTimeout` fixo por não
 * saber quando o editor estava pronto. Estes atributos são o que eles esperam.
 * O 3D não roda no jsdom (sem WebGL): aqui se prova o `SinalDo3d` isolado — é
 * ele que o `useFrame` e o fallback do Suspense chamam no viewer. A costura com
 * o editor (raiz com `data-planta-estado`/`data-rascunho`) está em
 * `BlueprintEditor.test.tsx` › "sinais de pronto".
 */
import { describe, it, expect, vi } from 'vitest';
import {
  QUADROS_ATE_PRONTO,
  SinalDo3d,
  estadoDaPlanta,
  registrarSinalDo3d,
  sinalDo3dDoCanvas,
  sinalDoRascunho,
} from '../../utils/blueprintSinaisDePronto';

describe('sinalDoRascunho — o MESMO saveState do "Rascunho salvo" da barra', () => {
  it('pendente → sujo; salvando → salvando; erro → erro; limpo e salvo → salvo', () => {
    expect(sinalDoRascunho('pendente')).toBe('sujo');
    expect(sinalDoRascunho('salvando')).toBe('salvando');
    expect(sinalDoRascunho('erro')).toBe('erro');
    expect(sinalDoRascunho('limpo')).toBe('salvo');
    expect(sinalDoRascunho('salvo')).toBe('salvo');
  });
});

describe('estadoDaPlanta', () => {
  it('carregando enquanto o rascunho não chegou, em qualquer vista', () => {
    expect(estadoDaPlanta({ carregando: true, vistaUsaCanvas2d: true, canvasDesenhou: true })).toBe('carregando');
    expect(estadoDaPlanta({ carregando: true, vistaUsaCanvas2d: false, canvasDesenhou: false })).toBe('carregando');
  });
  it('na planta 2D, só fica pronta depois do primeiro desenho do canvas', () => {
    expect(estadoDaPlanta({ carregando: false, vistaUsaCanvas2d: true, canvasDesenhou: false })).toBe('carregando');
    expect(estadoDaPlanta({ carregando: false, vistaUsaCanvas2d: true, canvasDesenhou: true })).toBe('pronta');
  });
  it('em vista sem o canvas 2D (3D, fachada, corte), pronta assim que carregou', () => {
    expect(estadoDaPlanta({ carregando: false, vistaUsaCanvas2d: false, canvasDesenhou: false })).toBe('pronta');
  });
});

describe('SinalDo3d — escrito direto no contêiner, sem React', () => {
  function novo() {
    const el = document.createElement('div');
    const s = new SinalDo3d();
    s.ligar(el);
    return { el, s };
  }

  it('nasce "nao" na cena 0; a troca de modelo sobe a cena; pronto depois de QUADROS_ATE_PRONTO quadros', () => {
    const { el, s } = novo();
    expect(el.getAttribute('data-3d-pronto')).toBe('nao');
    expect(el.getAttribute('data-3d-cena')).toBe('0');
    s.trocarCena();
    expect(el.getAttribute('data-3d-cena')).toBe('1');
    for (let i = 1; i < QUADROS_ATE_PRONTO; i++) {
      s.quadro();
      expect(el.getAttribute('data-3d-pronto')).toBe('nao');
    }
    s.quadro();
    expect(el.getAttribute('data-3d-pronto')).toBe('sim');
    // Troca de modelo: nova cena, volta a "nao" até desenhar de novo.
    s.trocarCena();
    expect(el.getAttribute('data-3d-cena')).toBe('2');
    expect(el.getAttribute('data-3d-pronto')).toBe('nao');
  });

  it('um .glb pendente no Suspense segura o pronto; quando ele chega, conta de novo do zero', () => {
    const { el, s } = novo();
    s.trocarCena();
    s.suspender();
    for (let i = 0; i < 10; i++) s.quadro();
    expect(el.getAttribute('data-3d-pronto')).toBe('nao');
    s.retomar();
    s.quadro();
    expect(el.getAttribute('data-3d-pronto')).toBe(QUADROS_ATE_PRONTO <= 1 ? 'sim' : 'nao');
    for (let i = 1; i < QUADROS_ATE_PRONTO; i++) s.quadro();
    expect(el.getAttribute('data-3d-pronto')).toBe('sim');
  });

  it('peça nova carregando DEPOIS do pronto derruba para "nao" até chegar', () => {
    const { el, s } = novo();
    s.trocarCena();
    for (let i = 0; i < QUADROS_ATE_PRONTO; i++) s.quadro();
    expect(el.getAttribute('data-3d-pronto')).toBe('sim');
    s.suspender();
    expect(el.getAttribute('data-3d-pronto')).toBe('nao');
    s.retomar();
    for (let i = 0; i < QUADROS_ATE_PRONTO; i++) s.quadro();
    expect(el.getAttribute('data-3d-pronto')).toBe('sim');
  });

  it('custo zero depois do pronto: o quadro não toca mais no DOM', () => {
    const { el, s } = novo();
    s.trocarCena();
    for (let i = 0; i < QUADROS_ATE_PRONTO; i++) s.quadro();
    const espiao = vi.spyOn(el, 'setAttribute');
    for (let i = 0; i < 100; i++) s.quadro();
    expect(espiao).not.toHaveBeenCalled();
  });

  it('o fallback do Suspense, dentro do <Canvas>, acha o sinal pelo gl.domElement', () => {
    const canvas = document.createElement('canvas');
    const s = new SinalDo3d();
    expect(sinalDo3dDoCanvas(canvas)).toBeNull();
    registrarSinalDo3d(canvas, s);
    expect(sinalDo3dDoCanvas(canvas)).toBe(s);
    expect(sinalDo3dDoCanvas(null)).toBeNull();
  });
});
