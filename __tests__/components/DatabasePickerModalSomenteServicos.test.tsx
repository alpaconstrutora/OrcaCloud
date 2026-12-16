// @vitest-environment jsdom
/**
 * C3 de `docs/planos/2026-12-16-materiais-em-composicoes.md` (16/12/2026): a camada do modelo escolhe COMPOSIÇÃO ou
 * serviço, nunca insumo — `somenteServicos` trava o Tipo em "Serviços" (que busca SERVICE + COMPOSITION) e diz por quê.
 */
import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

const { buscar } = vi.hoisted(() => ({ buscar: vi.fn(async () => []) }));
vi.mock('../../services/sinapiService', () => ({ sinapiService: { search: buscar, getCategories: vi.fn(async () => []) } }));
vi.mock('../../services/customDatabaseService', () => ({ customDatabaseService: { listDatabases: vi.fn(async () => []), search: vi.fn(async () => []) } }));

import DatabasePickerModal from '../../components/DatabasePickerModal';

describe('DatabasePickerModal somenteServicos', () => {
  it('trava o Tipo em Serviços, diz o motivo e busca já filtrando', async () => {
    render(<DatabasePickerModal isOpen onClose={vi.fn()} onSelect={vi.fn()} somenteServicos termoInicial="Reboco" />);
    const tipo = screen.getByTitle('Aqui se escolhe composição ou serviço, não insumo') as HTMLSelectElement;
    expect(tipo).toBeDisabled();
    expect(tipo).toHaveValue('SERVICE');
    await waitFor(() => expect(buscar).toHaveBeenCalledWith('Reboco', expect.objectContaining({ type: 'SERVICE' })));
  });

  it('sem a opção, o Tipo continua livre (Todos)', () => {
    render(<DatabasePickerModal isOpen onClose={vi.fn()} onSelect={vi.fn()} />);
    expect(screen.queryByTitle('Aqui se escolhe composição ou serviço, não insumo')).toBeNull();
  });
});
