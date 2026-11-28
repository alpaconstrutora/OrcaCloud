// @vitest-environment jsdom
/**
 * E5 r1 do edital (docs/planos/2026-11-27-edital-assembleia-modelo.md) — decisão do usuário
 * (28/11): "Só o dela, e marcado". A validação pública (QR do PDF) mostra "Publicado por:
 * Portal do Síndico — <nome>" quando o banco devolve a marca (`doc_gen_validar.publicado_por`,
 * dos metadados do GED); sem a marca (publicado pela administradora), a linha não aparece.
 */
import React from 'react';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const sb = vi.hoisted(() => ({ rpc: vi.fn() }));
vi.mock('../lib/supabase', () => ({ supabase: { rpc: sb.rpc } }));

import { PublicDocumentoChecker } from '../components/public/PublicDocumentoChecker';

const ID = '99999999-8888-4777-8666-555555555555';
const base = { encontrado: true, tipo: 'Edital de assembleia', numero: 'ED-003/2026', situacao: 'EMITIDO', emitente: 'Administradora',
    destinatario: 'Condôminos', data: '2026-11-28', emitido_em: '2026-11-28T15:00:00Z', sha256: 'abc' };

beforeEach(() => {
    vi.clearAllMocks();
    window.history.pushState({}, '', `/publico/validar-documento/${ID}`);
});

describe('validação pública: publicado pelo Portal do Síndico', () => {
    it('com a marca: "Publicado por — Portal do Síndico — <nome>"', async () => {
        sb.rpc.mockResolvedValue({ data: { ...base, publicado_por: 'Portal do Síndico — Sara Souza' }, error: null });
        render(<PublicDocumentoChecker />);
        expect(await screen.findByText('Portal do Síndico — Sara Souza')).toBeInTheDocument();
        expect(screen.getByText('Publicado por')).toBeInTheDocument();
        expect(sb.rpc).toHaveBeenCalledWith('doc_gen_validar', { p_documento_id: ID });
    });

    it('sem a marca (administradora): a linha não aparece', async () => {
        sb.rpc.mockResolvedValue({ data: { ...base, publicado_por: null }, error: null });
        render(<PublicDocumentoChecker />);
        expect(await screen.findByText('Administradora')).toBeInTheDocument();
        expect(screen.queryByText('Publicado por')).not.toBeInTheDocument();
    });
});
