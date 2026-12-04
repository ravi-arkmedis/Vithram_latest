-- Adds Drawing No and Revision No to job_orders (mirrors work_orders.drawing_no / revision_no)
-- so a Job Order can capture the component drawing/revision it is being outsourced against.
-- Run this manually against the database.

alter table job_orders
  add column if not exists drawing_no text,
  add column if not exists revision_no text;
