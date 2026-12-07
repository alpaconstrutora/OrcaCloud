import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AcaoDoHistorico } from './useBlueprintEditor';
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
  /** O Ctrl+Z trouxe de volta ambientes de um uso excluído, mas recriá-lo falhou (07/12/2026). */
  aviso: string | null;
  /** Fecha o aviso (07/12/2026: não tinha como). */
  dispensarAviso: () => void;
  /** Lança a mensagem do banco (nome repetido etc.) — quem chama mostra. */
  salvar: (u: UsoParaSalvar) => Promise<UsoDaOrganizacao>;
  excluir: (id: string) => Promise<void>;
}

/** Um ponto do histórico do desenho: o passo e a geração (ver `AcaoDoHistorico`). */
type PassoDoHistorico = Pick<AcaoDoHistorico, 'passo' | 'geracao'>;

const mensagem = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * `idsNoDesenho` (07/12/2026): os `usoDoCatalogo` das etiquetas do desenho aberto. Um uso excluído NESTA sessão que
 * some do desenho e volta PELO CTRL+Z para um passo do histórico ANTERIOR ao sumiço (`ultimaAcao`: DESFAZER e o
 * `passo`) é recriado com o mesmo id. Só depois de ter sumido — o desenho que ainda aponta para ele na hora de excluir
 * não desfaz a exclusão sozinho — e só pelo Ctrl+Z: colar um cômodo que tinha o uso não recria (o cômodo fica com
 * "uso excluído — escolha o uso"), nem o Ctrl+Z que só desfaz o "apagar o colado".
 * O Ctrl+Y (REFAZER) que tira do desenho um uso que ESTE hook recriou apaga a linha de novo (o lote da exclusão
 * voltou). Qualquer edição depois do Ctrl+Z encerra isso: não há mais o que refazer, e reclassificar os cômodos à
 * mão nunca apaga um uso da organização.
 */
export function useUsosDoAmbiente(
  organizationId: string | null,
  idsNoDesenho?: ReadonlySet<string>,
  ultimaAcao?: AcaoDoHistorico | null,
): UsosDoAmbiente {
  const [linhas, setLinhas] = useState<UsoDaOrganizacao[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  // Excluídos nesta sessão: a linha (para recriar) e o PRIMEIRO passo do histórico em que o desenho já não apontava
  // para ela (`sumiuEm`). Só o Ctrl+Z que volta para ANTES desse passo desfaz a exclusão (07/12/2026: colar um cômodo
  // com o uso, apagar o colado e dar Ctrl+Z trazia o colado de volta — e recriava o uso).
  // `apagando`: o DELETE em curso — o Ctrl+Z dado antes de ele terminar espera, senão o INSERT disputaria com ele.
  // `apagou` resolve `false` se o DELETE falhou: a linha segue no banco e não há o que recriar.
  const excluidos = useRef(new Map<string, { linha: UsoDaOrganizacao; sumiuEm: PassoDoHistorico | null; apagou: Promise<boolean> }>());
  const [versaoDosExcluidos, setVersaoDosExcluidos] = useState(0);
  // Recriados pelo Ctrl+Z, enquanto o Ctrl+Y ainda pode refazer a exclusão. Registrado NA HORA do Ctrl+Z, com a
  // promessa da recriação (revisão de 07/12/2026): o Ctrl+Y dado antes de o banco responder espera por ela, e a
  // edição feita nesse meio tempo tira o uso daqui antes de a resposta chegar.
  const recriados = useRef(new Map<string, { linha: UsoDaOrganizacao; recriou: Promise<boolean> }>());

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

  const excluir = useCallback(
    async (id: string) => {
      const linha = linhas.find((l) => l.id === id);
      const apagando = blueprintUsoDoAmbienteService.excluir(id);
      // Registrado ANTES de o banco responder (revisão de 07/12/2026): o Ctrl+Z dado nessa janela também conta.
      if (linha && !linha.padrao) {
        excluidos.current.set(id, { linha, sumiuEm: null, apagou: apagando.then(() => true, () => false) });
        setVersaoDosExcluidos((v) => v + 1);
      }
      try {
        await apagando;
      } catch (e) {
        excluidos.current.delete(id);
        throw e;
      }
      setLinhas((atual) => atual.filter((l) => l.id !== id));
    },
    [linhas],
  );

  useEffect(() => {
    if (!idsNoDesenho || !organizationId) return;
    const tipo = ultimaAcao?.tipo;
    const agora: PassoDoHistorico | null = ultimaAcao ? { passo: ultimaAcao.passo, geracao: ultimaAcao.geracao } : null;
    // Edição depois do Ctrl+Z: o Ctrl+Y não refaz mais a exclusão.
    if (tipo !== 'DESFAZER' && tipo !== 'REFAZER') recriados.current.clear();
    for (const [id, e] of excluidos.current) {
      // Histórico recriado (recarregou): o passo antigo não se compara com os novos.
      if (e.sumiuEm && e.sumiuEm.geracao !== agora?.geracao) e.sumiuEm = null;
      if (!idsNoDesenho.has(id)) {
        // O passo MAIS ANTIGO sem o uso: o colado que se apaga depois não move a marca para frente.
        if (agora && (!e.sumiuEm || agora.passo < e.sumiuEm.passo)) e.sumiuEm = agora;
        continue;
      }
      // Está no desenho. Só recria o Ctrl+Z que voltou para antes de o uso sumir — colar (EDITAR) ou o Ctrl+Z que só
      // desfaz o "apagar o colado" (passo depois do sumiço) deixam o cômodo com "uso excluído — escolha o uso".
      if (tipo !== 'DESFAZER' || !agora || !e.sumiuEm || agora.passo >= e.sumiuEm.passo) continue;
      // Voltou ao desenho pelo Ctrl+Z. Uma tentativa só — falhando, o aviso explica.
      excluidos.current.delete(id);
      const recriou = e.apagou
        .then((apagou) => (apagou ? blueprintUsoDoAmbienteService.restaurar(organizationId, e.linha) : null))
        .then((salvo) => {
          if (!salvo) return false;
          setLinhas((atual) => [...atual.filter((l) => l.id !== salvo.id), salvo]);
          setAviso(null);
          return true;
        })
        .catch((err: unknown) => {
          setAviso(`O Ctrl+Z trouxe de volta ambientes do uso "${e.linha.rotulo}", mas não foi possível recriá-lo: ${mensagem(err)}. Escolha o uso desses ambientes de novo.`);
          return false;
        });
      recriados.current.set(id, { linha: e.linha, recriou });
    }
    if (tipo !== 'REFAZER') return;
    for (const [id, { linha, recriou }] of recriados.current) {
      if (idsNoDesenho.has(id)) continue;
      // O Ctrl+Y refez o lote da exclusão: a linha sai do banco de novo (depois de a recriação terminar), e outro
      // Ctrl+Z a recria. Recriação que falhou: não há linha para apagar.
      recriados.current.delete(id);
      const apagando = recriou.then(async (ok) => {
        if (!ok) return false;
        await blueprintUsoDoAmbienteService.excluir(id);
        setLinhas((atual) => atual.filter((l) => l.id !== id));
        return true;
      });
      excluidos.current.set(id, { linha, sumiuEm: agora, apagou: apagando.catch(() => false) });
      apagando.catch((err: unknown) => {
        excluidos.current.delete(id);
        setAviso(`O Ctrl+Y refez a exclusão do uso "${linha.rotulo}", mas não foi possível apagá-lo de novo: ${mensagem(err)}. Ele continua na lista de usos.`);
      });
    }
  }, [idsNoDesenho, organizationId, versaoDosExcluidos, ultimaAcao]);

  // Sem o catálogo lido (carregando ou erro), o id desconhecido segue a base — não "uso excluído".
  const completo = !carregando && !erro;
  const catalogo = useMemo(() => catalogoDeUsos(linhas, { completo }), [linhas, completo]);
  const dispensarAviso = useCallback(() => setAviso(null), []);
  return { catalogo, carregando, erro, aviso, dispensarAviso, salvar, excluir };
}
