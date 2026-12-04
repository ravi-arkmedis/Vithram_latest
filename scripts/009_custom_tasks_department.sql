-- Add department column to custom_tasks so tasks are scoped to a department.
-- Safe to run multiple times — uses IF NOT EXISTS / DO $$ blocks.

-- 1. Add the department column if it doesn't already exist
ALTER TABLE custom_tasks
  ADD COLUMN IF NOT EXISTS department VARCHAR(100);

-- 2. Index for fast department-scoped queries
CREATE INDEX IF NOT EXISTS idx_custom_tasks_department ON custom_tasks(department);
