# Run the claims copilot

Use Node.js 24 and npm. From the repository root:

```bash
npm ci
npm test
npm run dev
```

Open http://localhost:3000. With an empty environment, the role switcher runs a synthetic demo in browser storage. Choose CLM-002 and run the pre-check to see the missing document. Choose CLM-005, run the pre-check, and submit to the insurer. Open Reviewer Workbench, inspect the room-rent finding, and choose Partial approve. Enter ₹1,42,000 as 142000 and give a rationale and patient-facing explanation. Open Patient Portal to see the decision and ₹13,000 patient share.

The sample picker supplies normalized packets to the rule engine. CLM-010 uses a checked transcript. Live PDF and image extraction requires the hosted configuration. The demo zero-co-pay wording is synthetic. Retail-policy examples use HDFC ERGO UIN HDFHLIP20175V011920. The 5% co-payment applies to admissible expenses. A reviewer sets the final amount. The dengue duration and optional bill benchmarks are illustrative.

The patient portal answers English and Hindi questions about status and costs using the assigned claim. The microphone and read-aloud controls depend on browser speech support. Typed questions work in either language.

## Supabase Free

1. Create a Supabase Free project. Run the SQL in `supabase/migrations/202611270001_claim_workspace.sql` once in its SQL editor. Optionally also run `supabase/migrations/202611290001_non_payable_list.sql`, which catalogues the general non-payable items list. It creates a private document bucket, claim records, role profiles, an audit table, and the transactional update function.
2. In Authentication, create and confirm three separate synthetic demo users. Use their UUIDs in the following SQL. Each claim belongs to its creating hospital account and the configured demo reviewer and patient accounts.
3. Copy `.env.example` to `.env.local`. Set the project URL and publishable key from the Supabase dashboard, then set the service-role key, reviewer UUID, and patient UUID. Supply `GEMINI_API_KEY` for PDF/image extraction. Set `GEMINI_MODEL` to a free multimodal model available to your AI Studio project. Optionally set `GEMINI_FALLBACK_MODEL` as a second Gemini model for "high demand" (HTTP 503) periods. For a second provider, set `OPENROUTER_API_KEY` (free at openrouter.ai) and optionally `OPENROUTER_MODEL` (default `openrouter/free`) and `OPENROUTER_PDF_ENGINE`. Gemini is tried first. OpenRouter runs only if Gemini fails, and it is used on its own when no Gemini key is set. Free models are slower and less accurate, and both providers receive the uploaded documents, so use synthetic data only. Keep server secrets in local or deployment environment settings.
4. Restart Next.js and sign in. Use separate browser profiles for the three roles during a live walkthrough.

```sql
insert into public.claim_profiles (user_id, role) values
  ('<hospital-uuid>', 'hospital'),
  ('<reviewer-uuid>', 'reviewer'),
  ('<patient-uuid>', 'patient');
```

## Vercel Hobby

For a personal, noncommercial demo, import this repository into a Vercel Hobby project. Select the Next.js preset, repository root, Node 24, and the default build command. Set the same environment values in Vercel before building. Deploy, then check each role at the generated URL. Leaving all provider values empty deploys the browser-local demo. The hosted workflow sends PDF/image bytes directly to private Supabase Storage using a signed upload. Test a PDF above 4.5 MB and below 20 MB to exercise this path.

Run `npm run build` and `npm run typecheck` to verify a production build locally. Before a live presentation, check that the Supabase project is active, exercise the seeded path, and time a synthetic 5–10 page upload on the deployed URL. The under-20-second extraction target depends on actual provider latency.

[Supabase pricing](https://supabase.com/pricing) · [Vercel Hobby](https://vercel.com/docs/plans/hobby) · [Gemini pricing](https://ai.google.dev/gemini-api/docs/pricing)

## Packet imports

JSON uses the packet fields defined in `lib/claims.ts`. Monetary inputs are integer paise, dates use YYYY-MM-DD, and document names match the checklist. Export a selected synthetic sample from Hospital Desk to get a valid starting file. Import a corrected packet after a hospital action request. To replace bill lines on an existing packet, use a CSV with the header below. The claim's declared bill total remains available for independent comparison.

```csv
name,date,amount_paise
Surgery package,2026-11-12,4800000
```

The hosted API at `/api/claims` verifies a Supabase bearer token before loading or updating a claim. The patient response contains status and costs. A claim revision check and database transaction protect the decision and audit entry against concurrent writes. Browser-local demo records are editable on the device and should contain synthetic information only.
