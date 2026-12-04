# Flash Report update 212 — implementation and pending checks

- Retained existing Flash report paper layout and download, FR number allocator (201), requester from session, Coordinator selector, searchable Job Order and parent WO context, creation notifications (201), action records, task notifications, history and JO links.
- Removed new-report Core Team unanimity gate from action creation and closure. Historical Core Team records still accessible in the detail history expander.
- Coordinator adds actions immediately to saved Open Flash, assignee reports done, coordinator confirms. Coordinator selects one specifically entitled approver after at least one confirmed action. Approver may send back with mandatory reason or approve and close. Saved `approved_by` is derived from the authenticated approving user, never typed.
- Database migration 212 overrides workflow function from 202. Run after 201 and 202; do not apply 201/202 again afterward. It does not erase historical approvals.
- Use selected approver's explicit `user_screen_access` entry for `/dashboard/flash-reports/approve`. Owners without that grant are not automatically entitled.
- No live Supabase migrations or browser acceptance tests were run. Existing reports already awaiting the earlier three-person closure should be reviewed before migration because their pending workflow will now require a selected single approver.
- Full runtime typecheck may require dependency installation; modified TS/TSX syntax checked independently.
