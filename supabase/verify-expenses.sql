-- 1. Vérifier la présence des tables expenses et company_exchange_rates et leurs colonnes
select table_name, column_name, data_type
from information_schema.columns
where table_schema = 'public'
  and table_name in ('expenses', 'company_exchange_rates')
order by table_name, ordinal_position;

-- 2. Vérifier les policies RLS des deux tables (SELECT, INSERT, DELETE pour expenses, etc.)
select tablename, policyname, cmd
from pg_policies
where schemaname = 'public'
  and tablename in ('expenses', 'company_exchange_rates')
order by tablename, cmd;

-- 3. Vérifier le nombre d'utilisateurs avec create_expense et view_expenses
select permission_key, count(*) as total_users
from public.user_permissions
where permission_key in ('create_expense', 'view_expenses')
group by permission_key;
