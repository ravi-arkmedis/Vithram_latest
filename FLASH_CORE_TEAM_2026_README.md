# Vithram Flash Reports — Core Team Unanimous Review & Closure

## Source and scope
Based on the user-provided `Vithram_ERP_Assembly_Add_Operation_Fixed_20261123(1).zip` (25 November 2026). Changes are limited to the Flash Report UI, Flash Report APIs, and the additive migration `scripts/202_flash_core_team_unanimous.sql`.

## Implemented
- **Three named Core Team seats**: Ragunath Sivasankaran, Rajagopal (Consultant), Technical Head. Exactly one distinct Supabase Auth account UUID must be assigned to each seat.
- **Review gate**: Coordinator records numbered meeting points, root cause (Supply/QC/Design), meeting mode (Friday meeting/phone/video/other), meeting date, and decision summary. Each configured member approves; 3/3 required before any **new corrective action** can be assigned.
- **Return review**: Member can return the proposed decision with a reason. New approval round; previous votes retained as immutable history.
- **Action tracking**: Existing assigned -> reported done -> coordinator confirmed lifecycle preserved. Assignment is blocked until review approval.
- **Closure gate**: Coordinator requests closure once actions are confirmed. Each member must approve; the *third approval* atomically marks the Flash Report Closed. Send-back requires a reason and starts a new closure approval round. Votes and events remain stored.
- **Weekly queue**: Filter open reports awaiting first-stage review, plus pending closure.
- **Basic yearly trend**: Counts by year and Supply/QC/Design/Unclassified.
- **Existing Flash Report numbering, PDF, notifications, associated JO/WO and prior history** preserved.

## Prerequisites
1. Back up database and app (user confirmed backup). **Test on non-production Supabase first.**
2. Confirm `scripts/056_flash_reports.sql` and `scripts/201_flash_workflow_on_nov13.sql` already applied. DO NOT rerun them blindly.
3. Deploy the updated application **together with** `scripts/202_flash_core_team_unanimous.sql` to prevent old/new schema mismatch.
4. Run `scripts/202_flash_core_team_unanimous.sql` in Supabase SQL Editor. It creates/ensures the **Core Team** entry in the existing `departments` table, creates **three new tables** (membership, meeting points, approval votes), adds **seven columns to flash_reports**, and replaces **one** existing SQL workflow function. It **does not** update or delete existing reports, actions, or stock.
5. Identify the exact auth user UUID for each reviewer. Query:
   ```sql
   SELECT id,name,email,department,role FROM public.profiles ORDER BY name;
   ```
   Then, after confirming IDs, execute with the actual UUID values (never guessed):
   ```sql
   UPDATE public.flash_core_team_members SET user_id='<RAGUNATH_UUID>' WHERE seat='Ragunath Sivasankaran';
   UPDATE public.flash_core_team_members SET user_id='<RAJAGOPAL_UUID>' WHERE seat='Rajagopal (Consultant)';
   UPDATE public.flash_core_team_members SET user_id='<TECH_HEAD_UUID>' WHERE seat='Technical Head';
   ```
   Each reviewer must also have Flash screen access and an explicit `/dashboard/flash-reports/approve` grant through Admin > Screen Access. Avoid assigning only by department label; backend checks exact UUID + permission.
6. Verify before allowing reviews:
   ```sql
   SELECT seat,user_id FROM public.flash_core_team_members ORDER BY seat;
   SELECT count(DISTINCT user_id) AS distinct_reviewers FROM public.flash_core_team_members;
   ```
   All three user IDs must be non-null and `distinct_reviewers=3`.

## How to test
- Create fresh Flash Report; numbered and date stamped; old reports still load.
- Try to assign an action **before review**: must fail.
- Add numbered meeting points; select category, meeting mode/date, decision summary; submit.
- First and second reviewers approve: assignment still blocked. Third approves: assignment allowed.
- Assignee reports done; coordinator confirms. Request closure.
- First and second closure approvals: report remains Awaiting Approval. Third closes: status Closed, three votes stored.
- Negative tests: unauthorized user cannot vote, same account cannot vote twice, return review resets current review round, return closure resets closure round, already-closed reports cannot be changed, existing open actions remain readable, PDF and historical reports unchanged.
- Verify Weekly Review and yearly trends, and test basic manufacturing modules for regression.

## Known limitations and design decisions
- This ZIP was **statically syntax-checked** with TypeScript transpilation and archive-tested, **not** live tested against Supabase; the full TypeScript build cannot run in this container because project npm dependencies are not installed.
- Review root cause is a **single primary category**. Mixed causes / additional categories aren't implemented.
- The weekly review queue is a **live filter**, not a recurring emailed meeting agenda or scheduled reminder.
- Historical reports retain their original status. Existing `Open` reports will require the new Core Team review to add further actions or request closure; existing `Closed` reports are not reopened or retroactively altered.
- Final approval requires all three **named configured** Core Team members, including the Technical Head's UUID; there is no generic owner override. An authorized database administrator still retains out-of-band database administration privileges.
- Urgent phone/video decisions use the **same 3/3 approval**, with meeting mode recorded.
- One-time configuration of user IDs and access rights is mandatory; without it approvals intentionally remain blocked.
