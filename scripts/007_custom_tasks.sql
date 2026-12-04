-- Custom Tasks table
-- Allows any user to create ad-hoc tasks and assign them to any user.
-- These tasks appear in /dashboard/my-tasks for both the assignee and the creator.

CREATE TABLE IF NOT EXISTS custom_tasks (
  id           UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  title        VARCHAR(500) NOT NULL,
  description  TEXT,
  assigned_to  UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  created_by   UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  priority     VARCHAR(20) DEFAULT 'normal' CHECK (priority IN ('high', 'normal', 'low')),
  status       VARCHAR(50) DEFAULT 'pending' CHECK (status IN ('pending', 'in_progress', 'awaiting_information', 'approved')),
  due_date     DATE,
  created_at   TIMESTAMPTZ DEFAULT NOW(),
  updated_at   TIMESTAMPTZ DEFAULT NOW()
);

-- Indexes for fast lookup by assignee and creator
CREATE INDEX IF NOT EXISTS idx_custom_tasks_assigned_to ON custom_tasks(assigned_to);
CREATE INDEX IF NOT EXISTS idx_custom_tasks_created_by  ON custom_tasks(created_by);

-- Row Level Security
ALTER TABLE custom_tasks ENABLE ROW LEVEL SECURITY;

-- Users can see tasks assigned to them or created by them
CREATE POLICY "custom_tasks_select" ON custom_tasks
  FOR SELECT
  USING (
    assigned_to = auth.uid()
    OR created_by  = auth.uid()
  );

-- Any authenticated user can create a task
CREATE POLICY "custom_tasks_insert" ON custom_tasks
  FOR INSERT
  WITH CHECK (created_by = auth.uid());

-- Assignee or creator can update the task (e.g. change status)
CREATE POLICY "custom_tasks_update" ON custom_tasks
  FOR UPDATE
  USING (
    assigned_to = auth.uid()
    OR created_by  = auth.uid()
  );

-- Only the creator (or owner role) can delete a task
CREATE POLICY "custom_tasks_delete" ON custom_tasks
  FOR DELETE
  USING (created_by = auth.uid());
