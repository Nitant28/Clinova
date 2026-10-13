# Personal Data Breach Runbook

Procedure for responding to a personal data breach, per the **DPDP Act 2023 s.8(6)**
and **DPDP Rules 2025 Rule 7**. A "personal data breach" is any unauthorised
processing, or accidental disclosure, acquisition, sharing, use, alteration,
destruction of, or loss of access to personal data (DPDP Act s.2(u)).

## On discovery

1. **Contain & record.** Create a row in `data_breach_incidents` with
   `detected_at`, `nature`, `extent`, `affected_count`, and `status = 'open'`.
   Preserve relevant `audit_logs` (append-only, retained ≥ 1 year).

2. **Notify each affected data principal — without delay** (Rule 7(1)), in clear,
   plain language, covering:
   - description of the breach (nature, extent, timing);
   - likely consequences for them;
   - mitigation measures taken / in progress;
   - safety measures they can take;
   - business contact for queries (the DPO — see `/privacy`).

3. **Notify the Data Protection Board** (Rule 7(2)):
   - **Without delay:** description — nature, extent, timing, location, likely impact.
   - **Within 72 hours** of becoming aware (or a longer period the Board allows
     in writing): updated details; facts on events/circumstances/causes; mitigation
     measures; findings on who caused it; remedial measures to prevent recurrence;
     and a report on the intimations given to affected principals.
   Record `board_notified_at` and `principals_notified_at` on the incident row.

4. **Remediate & close.** Apply fixes to prevent recurrence; set incident
   `status = 'contained'` then `'closed'` with notes.

## Contacts
- Data Protection Officer / Grievance Officer: configured via
  `NEXT_PUBLIC_DPO_NAME` / `NEXT_PUBLIC_DPO_EMAIL`, published at `/privacy`.
- Data Protection Board of India: via the official DPDP grievance portal.

## Notes
- This MVP provides the incident **register** and this **procedure**; automated
  breach detection is a future enhancement.
- Erasure/retention: clinical records under statutory retention are not deleted
  during breach handling (DPDP s.12(3)).
