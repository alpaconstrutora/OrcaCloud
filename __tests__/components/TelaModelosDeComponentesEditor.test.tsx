// @vitest-environment jsdom
/**
 * MÓVEIS, LOUÇAS E ESCADAS NA TELA DE MODELOS (frente 3c, 11/12/2026): nas abas Móveis e louças e Escadas, "Editar" e
 * "Novo modelo" abrem o editor com variações (não o drawer de propriedades), e "No desenho" conta as peças pelo NOME
 * do modelo gravado nelas.
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import TelaModelosDeComponentes from '../../components/blueprint/TelaModelosDeComponentes';
import { ConfirmProvider } from '../../components/ui/confirm';
import type { TipoDoCatalogo } from '../../utils/blueprintCatalogoDeTipos';

const nada = async () => {};
const VASO: TipoDoCatalogo = {
  id: 'v40',
  organizationId: 'o1',
  familia: 'COMPONENTE',
  nome: 'Vaso R · 40',
  propriedades: { familia: 'COMPONENTE', tipoId: 'VASO', familiaDoComponente: 'LOUCA', larguraMm: 400, profundidadeMm: 650, alturaMm: 400, grupo: 'Vaso R' },
  active: true,
};
const ESCADA: TipoDoCatalogo = { id: 'e1', organizationId: 'o1', familia: 'ESCADA', nome: 'E1 · 120', propriedades: { familia: 'ESCADA', tipo: 'ESCADA', larguraMm: 1200, alvoEspelhoMm: 175, grupo: 'E1' }, active: true };

function montar() {
  const usos = vi.fn((familia: string, nome: string) => (familia === 'COMPONENTE' && nome === 'Vaso R · 40' ? 2 : 0));
  const onGravar = vi.fn(nada);
  render(
    <ConfirmProvider>
      <TelaModelosDeComponentes
        catalogo={{
          tipos: [VASO, ESCADA],
          carregando: false, indisponivel: null, usos: new Map(), nomeDaOrg: () => 'Org', mostrarOrg: false,
          onRenomear: nada, onAtivar: nada, onExcluir: nada, onSemear: nada, onCopiar: nada, onCriar: nada, onEditarPropriedades: nada,
        }}
        esquadrias={{ tipos: [], usos: new Map(), carregando: false, onGravar: nada, onAtivar: nada, onExcluir: nada, onSemear: nada }}
        modelosDoCatalogo={{ usos, onGravar }}
      />
    </ConfirmProvider>,
  );
  return { usos, onGravar, user: userEvent.setup() };
}

describe('Modelos de móvel, louça e escada na tela', () => {
  it('Móveis e louças: "No desenho" conta pelo modelo; Editar abre o editor de componente', async () => {
    const { user } = montar();
    await user.click(screen.getByRole('tab', { name: /^Móveis e louças/ }));
    expect(screen.getByTestId('usos-v40').textContent).toBe('2');
    // Revisão final: renomear mora no editor (que atualiza as peças) — o lápis da linha não aparece (uma operação, um lugar).
    expect(screen.queryByRole('button', { name: 'Renomear Vaso R · 40' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Editar Vaso R · 40' }));
    expect(screen.getByTestId('modelo-de-componente')).toBeTruthy();
    expect(screen.getByLabelText('Nome do modelo')).toHaveValue('Vaso R');
  });

  it('Móveis e louças: "Novo modelo" abre o editor vazio', async () => {
    const { user } = montar();
    await user.click(screen.getByRole('tab', { name: /^Móveis e louças/ }));
    await user.click(screen.getByRole('button', { name: /Novo modelo/ }));
    expect(screen.getByTestId('modelo-de-componente')).toBeTruthy();
    expect(screen.getByLabelText('Nome do modelo')).toHaveValue('');
  });

  it('Escadas: Editar abre o editor de escada e o Gravar entrega a gravação', async () => {
    const { onGravar, user } = montar();
    await user.click(screen.getByRole('tab', { name: /^Escadas/ }));
    await user.click(screen.getByRole('button', { name: 'Editar E1 · 120' }));
    expect(screen.getByTestId('modelo-de-escada')).toBeTruthy();
    await user.click(screen.getByTestId('gravar-modelo-de-escada'));
    expect(onGravar).toHaveBeenCalledWith(expect.objectContaining({ familia: 'ESCADA', atualizar: [expect.objectContaining({ id: 'e1' })] }));
  });
});
