// @vitest-environment jsdom
/**
 * Menu em gaveta abaixo de `lg` (04/12/2026, plano `docs/planos/2026-12-04-tablet-responsivo.md`).
 *
 * Antes: a barra fixa de 260 px aparecia a partir de 768 px (num tablet em pé sobravam 500 px
 * para a tela) e o celular tinha uma lista PRÓPRIA, sem Financeiro, Comercial nem Engenharia.
 * Agora há um menu só: barra fixa a partir de 1024 px, a mesma barra em gaveta abaixo disso.
 * Molde: LayoutMenuSemMotorDeAreas.test.tsx.
 */
import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { vi, describe, it, expect, afterEach } from 'vitest';

vi.mock('../../lib/supabase', () => ({
  supabase: {
    from: vi.fn(() => ({ select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), order: vi.fn().mockReturnThis(), limit: vi.fn().mockResolvedValue({ data: [], error: null }) })),
    rpc: vi.fn().mockResolvedValue({ data: [], error: null }),
    channel: vi.fn(() => ({ on: vi.fn().mockReturnThis(), subscribe: vi.fn().mockReturnThis() })),
    removeChannel: vi.fn(),
    auth: { getUser: vi.fn().mockResolvedValue({ data: { user: null } }) },
    functions: { invoke: vi.fn() },
  },
}));
vi.mock('../../components/NotificationPanel', () => ({ default: () => null }));
vi.mock('../../components/PreferencesSheet', () => ({ default: () => null }));
vi.mock('../../components/MyAccountSheet', () => ({ default: () => null }));
vi.mock('../../components/ContextSelector', () => ({ default: () => null }));
vi.mock('../../services/notificationService', () => ({
  notificationService: new Proxy({}, {
    get: (_alvo, nome) => (String(nome).startsWith('subscribe') ? vi.fn(() => () => {}) : vi.fn().mockResolvedValue([])),
  }),
}));
vi.mock('../../services/taskService', () => ({
  taskService: new Proxy({}, { get: () => vi.fn().mockResolvedValue([]) }),
}));
vi.mock('../../services/academyService', () => ({
  academyService: new Proxy({}, { get: () => vi.fn().mockResolvedValue([]) }),
}));

import Layout from '../../components/Layout';

/** Janela de `largura` px: responde às consultas `(min-width: N px)` de verdade. */
function janela(largura: number) {
  window.matchMedia = vi.fn((consulta: string) => {
    const m = /min-width:\s*(\d+)px/.exec(consulta);
    return {
      matches: m ? largura >= Number(m[1]) : false,
      media: consulta,
      onchange: null,
      addEventListener: vi.fn(), removeEventListener: vi.fn(),
      addListener: vi.fn(), removeListener: vi.fn(), dispatchEvent: vi.fn(),
    } as unknown as MediaQueryList;
  });
}

function montar() {
  render(
    <Layout
      activeView="opura-processos"
      onChangeView={() => {}}
      projectName=""
      onEditProject={() => {}}
      onSaveProject={() => {}}
      onDeleteProject={() => {}}
      profile={{ group: 'DESENVOLVEDOR', role: 'PERFIL_USUARIO', email: 'pessoa@exemplo.com.br' }}
    >
      <div />
    </Layout>,
  );
  return document.querySelector('aside') as HTMLElement;
}

const original = window.matchMedia;
afterEach(() => { window.matchMedia = original; });

describe('menu: barra fixa no computador, gaveta no tablet e no celular', () => {
  it('tablet em pé (768): menu fechado não ocupa a tela; o botão abre o MESMO menu do computador', () => {
    janela(768);
    const menu = montar();
    expect(menu.className).toMatch(/(^|\s)hidden(\s|$)/);

    fireEvent.click(screen.getByTitle('Abrir menu'));
    expect(menu.className).toMatch(/(^|\s)fixed(\s|$)/);
    // Grupos que a lista antiga do celular não tinha.
    expect(screen.getAllByRole('button', { name: /^Engenharia$/ }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole('button', { name: /^Incorporação$/ }).length).toBeGreaterThan(0);
    // Na gaveta não há "recolher": ela fecha.
    expect(screen.queryByTitle('Recolher menu')).toBeNull();

    fireEvent.click(screen.getByTitle('Fechar menu'));
    expect(menu.className).toMatch(/(^|\s)hidden(\s|$)/);
  });

  it('só existe um menu na página (a lista própria do celular saiu)', () => {
    janela(390);
    montar();
    fireEvent.click(screen.getByTitle('Abrir menu'));
    expect(document.querySelectorAll('aside')).toHaveLength(1);
  });

  it('computador (1280): barra fixa com o botão de recolher, sem o de fechar', () => {
    janela(1280);
    montar();
    expect(screen.getByTitle('Recolher menu')).toBeTruthy();
    expect(screen.queryByTitle('Fechar menu')).toBeNull();
  });
});
