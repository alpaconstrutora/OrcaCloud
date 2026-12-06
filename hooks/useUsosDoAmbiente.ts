import { useCallback, useEffect, useMemo, useState } from 'react';
import { blueprintUsoDoAmbienteService, type UsoParaSalvar } from '../services/blueprintUsoDoAmbienteService';
import { catalogoDeUsos, type CatalogoDeUsos, type UsoDaOrganizacao } from '../utils/blueprintUsosDaOrganizacao';

/**
 * OS USOS DE AMBIENTE DA ORGANIZAÇÃO (06/12/2026) — do ESTUDO (`study.organization_id`): a etiqueta guarda o id
 * de um uso criado, e ele só se lê no catálogo onde nasceu. Sem a tabela, ou com a leitura falhando, valem os 13
 * usos do app (o desenho continua classificável) e o erro fica à vista.
 */
export interface UsosDoAmbiente {
  catalogo: CatalogoDeUsos;
  carregando: boolean;
  erro: string | null;
  /** Lança a mensagem do banco (nome repetido etc.) — quem chama mostra. */
  salvar: (u: UsoParaSalvar) => Promise<UsoDaOrganizacao>;
  excluir: (id: string) => Promise<void>;
}

const mensagem = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function useUsosDoAmbiente(organizationId: string | null): UsosDoAmbiente {
  const [linhas, setLinhas] = useState<UsoDaOrganizacao[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!organizationId) {
      setLinhas([]);
      setCarregando(false);
      return;
    }
    let vivo = true;
    setCarregando(true);
    blueprintUsoDoAmbienteService
      .listar(organizationId)
      .then((r) => {
        if (!vivo) return;
        setLinhas(r);
        setErro(null);
      })
      .catch((e: unknown) => {
        if (!vivo) return;
        setLinhas([]);
        setErro(`Não foi possível ler os usos da organização — valem os usos padrão. (${mensagem(e)})`);
      })
      .finally(() => {
        if (vivo) setCarregando(false);
      });
    return () => {
      vivo = false;
    };
  }, [organizationId]);

  const salvar = useCallback(
    async (u: UsoParaSalvar) => {
      if (!organizationId) throw new Error('Estudo sem organização: não há onde guardar o uso.');
      const salvo = await blueprintUsoDoAmbienteService.salvar(organizationId, u);
      setLinhas((atual) => [...atual.filter((l) => l.id !== salvo.id), salvo]);
      return salvo;
    },
    [organizationId],
  );

  const excluir = useCallback(async (id: string) => {
    await blueprintUsoDoAmbienteService.excluir(id);
    setLinhas((atual) => atual.filter((l) => l.id !== id));
  }, []);

  // Sem o catálogo lido (carregando ou erro), o id desconhecido segue a base — não "uso excluído".
  const completo = !carregando && !erro;
  const catalogo = useMemo(() => catalogoDeUsos(linhas, { completo }), [linhas, completo]);
  return { catalogo, carregando, erro, salvar, excluir };
}
