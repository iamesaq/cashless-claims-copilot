-- Optional: catalogues the general "non-payable items" list used by the expanded billing check.
-- Without this row the pre-check still cites the list, using the rule engine's built-in quote and page.
insert into public.policy_clauses (policy_uin, section, page, excerpt)
values ('HDFHLIP20175V011920', 'Annexure A · List I', 22, 'Items for which coverage is not available in the policy')
on conflict (policy_uin, section) do nothing;
