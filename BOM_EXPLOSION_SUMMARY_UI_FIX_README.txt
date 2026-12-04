VITHRAM ERP — BOM EXPLOSION SUMMARY UI FIX
Base: Vithram_Nov13_Advanced_FlashReports_BOM_Fixed.zip
Scope: BOM Explosion summary presentation only. All preceding BOM planning fixes retained.

Changed:
- components/screens/Phase2/BomExplosionScreen.tsx
- lib/bom-summary.ts (new quantity-grouping helper)
- tests/bom-summary-regression.mjs (new focused regression)

Four summary cards now present:
1. Total Required: BOM component quantity, with unit and number of component types.
2. Available Stock: sum of availability used by BOM planning, NOT a count of fully available types.
3. Total Shortage: quantity short, with number of component types short.
4. Shortage Fulfilment: separate to-manufacture and to-purchase quantities, plus unknown methods.

If multiple units (Nos, Kg, m, etc.) exist in a category, the card says 'Multiple UOMs' and lists quantities separately, never adding incompatible units.

Regression scenario: OC 2 pumps × BOM 5 shafts = 10 Nos required; 2 Nos available; 8 Nos shortage; 8 Nos to manufacture.

Validation:
PASS node --experimental-strip-types tests/bom-summary-regression.mjs
PASS node tests/bom-planning-regression.cjs
PASS TypeScript syntax/transpilation checks on modified files
No node_modules in source archive: full Next.js build and live Supabase verification not performed.

Important: Updating source ZIP does NOT change running app until you deploy it. No database contents were changed by this update.
