/**
 * O arquivo do DESENHO ATUAL (18/12/2026) diz que não é versão publicada — nunca "versão 0" nem "vnull" — em todo
 * lugar que cita a revisão: nome do arquivo, cobertura, IFC e COLLADA. Com versão, tudo como sempre.
 */
import { describe, expect, it } from 'vitest';
import { applyBatch, emptyModel } from '../utils/blueprintKernel';
import { nomeArquivo, PAPEIS } from '../utils/blueprintExport';
import { gerarIfc } from '../utils/blueprintIfc';
import { gerarCollada } from '../utils/blueprintCollada';
import { montarDxf } from '../services/blueprintExportService';

const base = applyBatch(emptyModel(), [{ type: 'AddLevel', name: 'Térreo', elevationMm: 0, defaultHeightMm: 2800 }]).model;
const m = applyBatch(base, [{ type: 'AddWall', levelId: base.levels[0].id, a: { x: 0, y: 0 }, b: { x: 3000, y: 0 }, thicknessMm: 150, heightMm: 2800 }]).model;
const opc = (revisao: number | null) => ({ titulo: 'Casa', revisao, hash: 'abc', denominador: 100, papel: PAPEIS[0] });

describe('revisão citada nos arquivos exportados', () => {
  it('desenho atual: nome, cobertura, IFC e COLLADA dizem "não publicado"', async () => {
    expect(nomeArquivo(opc(null), 'pdf')).toBe('casa-desenho-atual-1_100.pdf');
    const [dxf, cobertura] = montarDxf(m, opc(null));
    expect(dxf.nome).toBe('casa-desenho-atual.dxf');
    expect(await cobertura.blob.text()).toContain('Casa — desenho atual (não publicado)');
    const ifc = gerarIfc(m, opc(null));
    expect(ifc).not.toContain('SnapshotRevision');
    expect(ifc).not.toMatch(/vnull|vers\S+ null|vers\S+ 0/);
    const dae = gerarCollada(m, { titulo: 'Casa', revisao: null, hash: 'abc' });
    expect(dae).toContain('desenho atual (não publicado)');
  });

  it('versão publicada: o número, como sempre', () => {
    expect(nomeArquivo(opc(3), 'pdf')).toBe('casa-v3-1_100.pdf');
    expect(gerarIfc(m, opc(3))).toContain('SnapshotRevision');
  });
});
