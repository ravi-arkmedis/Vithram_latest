# PO Customer Shortage Section 2 — Increment 210

Implemented: customer OC selector and read-only customer name preserved; exact multiple need selection from persisted Planning-confirmed needs; change-OC clears selected needs; draft persisted via selected_shortage_need_ids; new table and read-only endpoint; no global BOM-line free typing on Customer Shortage path. Direct/Manual source behavior retained.

**BLOCKED**: BOM Explosion currently saves revision confirmation but no Planning-confirmed Customer Shortage need events or reliable Qty-to-order based on active PO/WO. Therefore no trustworthy records populate the new need table. Release is intentionally blocked for Customer Shortage POs; do not release from this increment. An atomic release RPC with source revalidation, per-need linked Section 4 line rows, and duplicate claim prevention must be completed before acceptance testing. No stock changes are made.

Migration: scripts/210_purchase_order_customer_shortage_source_foundation.sql (after 204–209). Not run. TypeScript syntax verification only; no live application test.
