-- CONSULTA SOMENTE LEITURA / HOMOLOGAÇÃO.
-- Gera sugestões para revisão; não cria, altera ou remove políticas.
-- Antes de aplicar qualquer sugestão, aprovar o plano, confirmar backup e testar no staging.
select n.nspname as schema_name,
       c.relname as relation_name,
       c.relrowsecurity as rls_enabled,
       case when c.relrowsecurity and c.relkind in ('r','p')
         then format(
           'CREATE POLICY habitar_first_party_only ON %I.%I AS RESTRICTIVE FOR ALL TO authenticated USING (coalesce(auth.jwt() ? ''client_id'', true) = false) WITH CHECK (coalesce(auth.jwt() ? ''client_id'', true) = false);',
           n.nspname,c.relname
         )
         else 'REVISAR: view ou relação sem RLS; não executar automaticamente'
       end as candidate_for_review
from pg_class c
join pg_namespace n on n.oid=c.relnamespace
where n.nspname in ('public','storage')
  and c.relkind in ('r','p','v','m')
  and (has_table_privilege('authenticated',c.oid,'SELECT')
       or has_table_privilege('authenticated',c.oid,'INSERT,UPDATE,DELETE'))
order by 1,2;
-- Não assumir que uma lista estática de tabelas garante isolamento futuro.
-- Avaliar também RPCs SECURITY DEFINER e funções de Edge com service_role.
-- Verificar que a restrição não exclui tokens nativos válidos e impede acesso
-- de cliente OAuth mesmo se houver outra política permissiva.
