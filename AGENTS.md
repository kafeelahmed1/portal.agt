<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules

- Both financial pages share `ProfitLossChart`, using existing record calculations for date-grouped bars and a nonnegative donut; negative net results remain signed in bars and totals. Why: charts stay consistent without changing financial formulas or persistence.

- Profit & Loss screens use `profit-loss-cloud.ts` for shared, approved-member RLS storage; `profit-loss.ts` retains pure calculations and legacy browser helpers only for migration compatibility. Verify legacy IDs against the database (including deleted rows), not browser import markers; import missing original IDs without overwriting shared rows, retain browser backups, soft-delete to prevent re-import resurrection, paginate reads, and clear identity-scoped financial queries on account changes. Why: every approved user sees the same records without stale browser markers losing local entries or exposing them after sign-out.

- Invoice and delivery-note persistence goes through authenticated Cloud RPCs behind `store.ts`; quotations, customers, settings and PO data remain local. Why: preserve the existing editor/import pipeline and untouched local records while adding durable protected document history.
- Cloud serial assignment and soft deletion are transactional, and direct browser writes to document/registry/counter tables are denied. Why: only the database can reserve numbers safely under concurrent saves.
- Each Cloud document stores a company-settings snapshot alongside full JSON; existing PDF generation uses that snapshot. Why: PDF downloads remain reliable across devices.
- Workspace access lives in `user_roles` (single owner) and `workspace_members` (pending/approved/rejected/revoked); every document read policy and RPC requires an approved member, and only owner RPCs change status. Why: the hidden owner page and the UI gate are display only; the database enforces access.
- A single AccountProvider owns identity changes and clears document queries; Cloud history reads are shared across approved members and paginated. Why: avoid stale-account data and the Data API row limit.
- PDFs are generated client-side with pdf-lib on top of the original letterhead template asset, and previewed with pdfjs-dist. Why: the preview must equal the downloaded file.
- PDF design is an optional `pdf_template` presentation field in the existing document JSON; absent values use corporate, and minimalist shares assets, totals and pagination. Why: selectable designs persist through existing saves without schema, numbering or calculation changes.
- All PDF types share a compact document-identity and page-number rail above the original footer artwork, drawn after pagination. Why: consistent footer identification without modifying letterhead assets or document contents.
- PDF continuation pages use the header-free frame with a slim document-title strip above item rows, without repeating table headings or company/customer details. Why: all three templates retain context without repeating the full first-page header.
- AI JSON Import lives in `src/lib/json-import.ts` (templates use the real DocumentRecord field names per type; blank/missing JSON fields keep current form values; totals are always recalculated, never imported) and `src/components/app/JsonImportDialog.tsx`, which only calls the editor's `setDoc`. Why: the import must stay additive and reuse the existing form state, preview and PDF pipeline.
- Import Data from Image: `po-extract.functions.ts` (server-side Gemini call via the Lovable AI gateway, only on an explicit Extract click) → `po-schema.ts` (validated, document-neutral PO record) → `po-store.ts` (`PoRepository`, Local Storage today) → `po-map.ts` (maps a PO through the existing JSON import). Documents keep only `po_record_id` and their own copy. Why: one extraction feeds all three document types without repeat AI calls, and the store can be swapped later.
- The signature/stamp block is page 3 of the letterhead template asset (one image); change it by editing that image and re-uploading the template. Why: the PDF draws that page as-is.
- Pages use `src/components/app/PageHeader.tsx` for their title block and `Section` (fields.tsx) for cards; navy hero, gold accent rule and card shadows are tokens/utilities in `src/styles.css`. Why: one place to keep every screen consistent.
- Email compose generates a fresh immutable document/settings PDF snapshot on each opening, never cached preview bytes; direct Hostinger sending is an approved-member server action through the secured workspace connector, with sales for quotations and finance for invoices/delivery notes; webmail and portable EML remain manual alternatives. Why: avoid stale attachments, exposed credentials and false draft/delivery claims.
