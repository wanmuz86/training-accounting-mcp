# Participant Guide — BIPO Training Accounting (synthetic data)

1. **Add the connector.** Claude → Settings → Connectors → *Add custom connector*. Name: `BIPO Training Accounting`. URL: *(trainer gives you the URL)*. Save, then switch it on in your chat.
2. **Discover tools.** Prompt: `What tools does the BIPO Training Accounting connector give you? List each in one line.` (You should see 7.)
3. **Search history.** `Use the accounting connector to find approved historical invoices for AWS about cloud certification training. Show record ID, category and amount.`
   Also: `Find similar approved examples for "Microsoft 365 licences" from any supplier.`
4. **Verify a supplier.** `Is "Amazon Web Services" a known supplier? Use the supplier tool.` / `Check "Nusantara Digital Solutions". If it is not found, say so; do not invent an ID.`
5. **Check duplicates.** `Check whether invoice TNB-2026-001 from TNB already exists.` / `Check invoice AWS-NEW-999 from AWS.` If the answer is NOT_CHECKED, that is not "clear": read the reason.
6. **Combine with the Invoice Classification Skill.** `Using the Invoice Classification skill and the accounting connector (not the bundled CSV), classify this invoice: Nusantara Digital Solutions, NDS-2026-001, Cloud infrastructure monitoring, RM4,500. Cite only real record IDs, check for duplicates, and tell me what history you found.`
Reminders: all data is fictional; history is evidence, not policy; nothing here approves or pays anything.
