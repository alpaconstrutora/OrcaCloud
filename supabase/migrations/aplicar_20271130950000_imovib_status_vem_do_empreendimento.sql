-- Status das unidades: Comercial › Venda de Ativos → Empreendimento → espelho do Imovib (30/11/2026).
-- Decisão do usuário: "A fonte do status é o Comercial › Venda de Ativos. Venda de ativos já sincroniza com
-- Incorporação › Empreendimentos. O caminho agora é sincronizar empreendimento com Imovib."
-- Antes, o espelho do Imovib tinha status próprio, sem ligação: no Garden, 5 unidades permutadas só no Imovib e 4
-- reservadas só no Comercial — e a Oportunidade mostrava os números do Imovib ao lado do Espelho de vendas do Comercial.
--
-- 1. fn_propagate_unit_status_to_imovib: quando o status (ou o vínculo) da unidade do empreendimento muda, a unidade do
--    espelho ligada a ela (empreendimento_units.imovib_instance_id) recebe o mesmo status. Mesmo vocabulário, só o
--    acento muda (DISPONIVEL → DISPONÍVEL). O Comercial já chega aqui por fn_propagate_commercial_status_to_unit.
-- 2. Alinhamento inicial das unidades já ligadas (conferido antes: só o Garden muda, 9 unidades).
-- Na tela do Imovib, o status da unidade ligada fica só leitura (ImovibSalesMapTab).

CREATE OR REPLACE FUNCTION public.fn_propagate_unit_status_to_imovib()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
    v_status text := CASE NEW.status
        WHEN 'DISPONIVEL' THEN U&'DISPON\00CDVEL'
        WHEN 'RESERVADO' THEN 'RESERVADO'
        WHEN 'VENDIDO' THEN 'VENDIDO'
        WHEN 'PERMUTADO' THEN 'PERMUTADO'
        ELSE NULL END;
BEGIN
    IF NEW.imovib_instance_id IS NULL OR v_status IS NULL THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'UPDATE'
       AND NEW.status IS NOT DISTINCT FROM OLD.status
       AND NEW.imovib_instance_id IS NOT DISTINCT FROM OLD.imovib_instance_id THEN
        RETURN NEW;
    END IF;
    UPDATE public.imovib_unit_instances
       SET status = v_status
     WHERE id = NEW.imovib_instance_id
       AND status IS DISTINCT FROM v_status;
    RETURN NEW;
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.fn_propagate_unit_status_to_imovib() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_propagate_unit_status_to_imovib ON public.empreendimento_units;
CREATE TRIGGER trg_propagate_unit_status_to_imovib
    AFTER INSERT OR UPDATE OF status, imovib_instance_id ON public.empreendimento_units
    FOR EACH ROW EXECUTE FUNCTION public.fn_propagate_unit_status_to_imovib();

UPDATE public.imovib_unit_instances ui
   SET status = CASE u.status WHEN 'DISPONIVEL' THEN U&'DISPON\00CDVEL' ELSE u.status END
  FROM public.empreendimento_units u
 WHERE u.imovib_instance_id = ui.id
   AND u.status IN ('DISPONIVEL', 'RESERVADO', 'VENDIDO', 'PERMUTADO')
   AND ui.status IS DISTINCT FROM CASE u.status WHEN 'DISPONIVEL' THEN U&'DISPON\00CDVEL' ELSE u.status END;
