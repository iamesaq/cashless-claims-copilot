create table public.policy_clauses (
  policy_uin text not null,
  section text not null,
  page integer not null check (page > 0),
  excerpt text not null,
  primary key (policy_uin, section)
);
insert into public.policy_clauses (policy_uin, section, page, excerpt)
select 'HDFHLIP20175V011920', section, page, excerpt from (values
  ('Section E.5', 20, 'Co-payment of 5%'),
  ('Section C.2.5 (Excl08)', 11, 'Cosmetic or plastic Surgery'),
  ('Section C.1.1 (Excl01)', 9, '36months of continuous coverage'),
  ('Section C.1.3 (Excl02)', 10, '24/36 months'),
  ('Section C.1.2 (Excl03)', 9, 'any illness within 30 days'),
  ('Section B.1.1, item i and note 2', 7, 'Rs.5000/-, per day'),
  ('Annexure A · List I, item 24', 22, 'ATTENDANT CHARGES')
) as catalog(section, page, excerpt);
alter table public.policy_clauses enable row level security;
revoke all on public.policy_clauses from anon, authenticated;
grant select on public.policy_clauses to service_role;

create table public.claim_profiles (
  user_id uuid primary key references auth.users on delete cascade,
  role text not null check (role in ('hospital', 'reviewer', 'patient'))
);

create table public.claim_records (
  id text primary key,
  hospital_user uuid not null references public.claim_profiles(user_id),
  reviewer_user uuid references public.claim_profiles(user_id),
  patient_user uuid references public.claim_profiles(user_id),
  payload jsonb not null,
  files jsonb not null default '[]',
  pending_extraction boolean not null default false,
  revision integer not null default 0,
  analysis_token uuid,
  analysis_started timestamptz,
  analysis_stage integer,
  created_at timestamptz not null default now()
);

create table public.claim_audit_events (
  event_id bigint generated always as identity primary key,
  claim_id text not null references public.claim_records(id),
  actor_id uuid not null references public.claim_profiles(user_id),
  action text not null,
  detail text not null,
  happened_at timestamptz not null default now()
);
create index claim_records_hospital_idx on public.claim_records(hospital_user);
create index claim_records_reviewer_idx on public.claim_records(reviewer_user);
create index claim_records_patient_idx on public.claim_records(patient_user);
create index claim_audit_events_claim_idx on public.claim_audit_events(claim_id, event_id);

create table public.claim_analysis_runs (
  claim_id text not null references public.claim_records(id),
  revision integer not null,
  result jsonb not null,
  source_files jsonb not null,
  completed_at timestamptz not null default now(),
  primary key (claim_id, revision)
);
alter table public.claim_analysis_runs enable row level security;
revoke all on public.claim_analysis_runs from anon, authenticated;
revoke update, delete, truncate on public.claim_analysis_runs from service_role;
grant select, insert on public.claim_analysis_runs to service_role;

create function public.audit_claim_creation() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into public.claim_audit_events (claim_id, actor_id, action, detail)
  values (new.id, new.hospital_user, 'Claim created', new.payload->>'name');
  return new;
end;
$$;
create trigger audit_new_claim after insert on public.claim_records
for each row execute function public.audit_claim_creation();

alter table public.claim_profiles enable row level security;
alter table public.claim_records enable row level security;
alter table public.claim_audit_events enable row level security;
revoke all on public.claim_profiles, public.claim_records, public.claim_audit_events from anon, authenticated;
revoke update, delete, truncate on public.claim_audit_events from service_role;
grant select on public.claim_profiles to service_role;
grant select, insert, update on public.claim_records to service_role;
grant select, insert on public.claim_audit_events to service_role;
grant usage, select on sequence public.claim_audit_events_event_id_seq to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('claim-documents', 'claim-documents', false, 20971520, array['application/pdf','image/png','image/jpeg'])
on conflict (id) do nothing;

create function public.commit_claim(
  claim_id text, expected_revision integer, expected_token uuid,
  next_payload jsonb, next_files jsonb, extract_pending boolean,
  actor uuid, audit_action text, audit_detail text
) returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  update public.claim_records
  set payload = next_payload, files = next_files, pending_extraction = extract_pending,
      revision = revision + 1, analysis_token = null, analysis_started = null, analysis_stage = null
  where id = claim_id and revision = expected_revision
    and analysis_token is not distinct from expected_token;
  if not found then return false; end if;
  if audit_action = 'Pre-check complete' then
    insert into public.claim_analysis_runs (claim_id, revision, result, source_files)
    values (claim_id, expected_revision + 1, next_payload->'analysis', next_files);
  end if;
  insert into public.claim_audit_events (claim_id, actor_id, action, detail)
  values (claim_id, actor, audit_action, audit_detail);
  return true;
end;
$$;
revoke execute on function public.commit_claim(text, integer, uuid, jsonb, jsonb, boolean, uuid, text, text) from public, anon, authenticated;
grant execute on function public.commit_claim(text, integer, uuid, jsonb, jsonb, boolean, uuid, text, text) to service_role;
