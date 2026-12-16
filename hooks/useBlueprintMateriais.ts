/**
 * BIBLIOTECA DE MATERIAIS da Planta — carrega uma vez por editor e entrega o índice por código a quem resolve
 * `itemCode` (camadas, acabamentos, guarda-corpos, quantitativos). Desde a C5 (16/12/2026) é o catálogo de
 * Engenharia › Composições (insumos da base própria), só leitura: editar é lá, e `recarregar` traz o que mudou.
 * Falha na leitura deixa a lista vazia e `indisponivel` diz por quê — nada quebra: o código opaco continua valendo.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { blueprintMaterialService } from '../services/blueprintMaterialService';
import { indicePorCodigo, type Material } from '../utils/blueprintMateriais';

export interface BibliotecaDeMateriais {
  materiais: Material[];
  porCodigo: Map<string, Material>;
  carregando: boolean;
  indisponivel: string | null;
  recarregar: () => void;
}

export function useBlueprintMateriais(organizationId: string | null): BibliotecaDeMateriais {
  const [materiais, setMateriais] = useState<Material[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [indisponivel, setIndisponivel] = useState<string | null>(null);
  const vivo = useRef(true);
  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
    };
  }, []);

  const recarregar = useCallback(() => {
    setCarregando(true);
    blueprintMaterialService
      .list(organizationId)
      .then((lista) => {
        if (!vivo.current) return;
        setMateriais(lista);
        setIndisponivel(null);
      })
      .catch((e: unknown) => {
        if (!vivo.current) return;
        console.warn('[materiais] catálogo indisponível:', e);
        setMateriais([]);
        setIndisponivel(e instanceof Error ? e.message : String(e));
      })
      .finally(() => vivo.current && setCarregando(false));
  }, [organizationId]);

  useEffect(() => {
    recarregar();
  }, [recarregar]);

  const porCodigo = useMemo(() => indicePorCodigo(materiais), [materiais]);

  return { materiais, porCodigo, carregando, indisponivel, recarregar };
}
