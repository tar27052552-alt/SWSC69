-- SWSC69 Mission Scoring System (/mission/)
-- Schema, seed data, RLS policies, and Realtime publication setup

-- 1. mission_groups
CREATE TABLE IF NOT EXISTS public.mission_groups (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  color TEXT NOT NULL,
  pin TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

-- 2. mission_completions
CREATE TABLE IF NOT EXISTS public.mission_completions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id INTEGER NOT NULL REFERENCES public.mission_groups(id) ON DELETE CASCADE,
  mission_id TEXT NOT NULL,
  completed BOOLEAN NOT NULL DEFAULT FALSE,
  note TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (group_id, mission_id)
);

CREATE INDEX IF NOT EXISTS idx_mission_completions_group_id
  ON public.mission_completions (group_id);

-- 3. mission_special_scores
CREATE TABLE IF NOT EXISTS public.mission_special_scores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id INTEGER NOT NULL REFERENCES public.mission_groups(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  points INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_mission_special_scores_group_id
  ON public.mission_special_scores (group_id);

-- 4. mission_settings (singleton row id = 1)
CREATE TABLE IF NOT EXISTS public.mission_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  admin_pin TEXT NOT NULL DEFAULT '9999',
  hide_scores BOOLEAN NOT NULL DEFAULT FALSE,
  is_locked BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Seed 5 default groups
INSERT INTO public.mission_groups (id, name, color, pin, sort_order) VALUES
  (1, 'กลุ่ม 1', '#2563eb', '1111', 1),
  (2, 'กลุ่ม 2', '#dc2626', '2222', 2),
  (3, 'กลุ่ม 3', '#16a34a', '3333', 3),
  (4, 'กลุ่ม 4', '#9333ea', '4444', 4),
  (5, 'กลุ่ม 5', '#ea580c', '5555', 5)
ON CONFLICT (id) DO NOTHING;

-- Seed default settings row
INSERT INTO public.mission_settings (id, admin_pin, hide_scores, is_locked)
VALUES (1, '9999', FALSE, FALSE)
ON CONFLICT (id) DO NOTHING;

-- Grant privileges to anon, authenticated, and service_role
GRANT ALL PRIVILEGES ON TABLE public.mission_groups TO anon, authenticated, service_role;
GRANT ALL PRIVILEGES ON TABLE public.mission_completions TO anon, authenticated, service_role;
GRANT ALL PRIVILEGES ON TABLE public.mission_special_scores TO anon, authenticated, service_role;
GRANT ALL PRIVILEGES ON TABLE public.mission_settings TO anon, authenticated, service_role;

-- Enable Row Level Security (permissive policies since PIN auth is app-level for camp house leaders)
ALTER TABLE public.mission_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mission_completions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mission_special_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.mission_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow all access to mission_groups" ON public.mission_groups;
CREATE POLICY "Allow all access to mission_groups"
  ON public.mission_groups
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all access to mission_completions" ON public.mission_completions;
CREATE POLICY "Allow all access to mission_completions"
  ON public.mission_completions
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all access to mission_special_scores" ON public.mission_special_scores;
CREATE POLICY "Allow all access to mission_special_scores"
  ON public.mission_special_scores
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Allow all access to mission_settings" ON public.mission_settings;
CREATE POLICY "Allow all access to mission_settings"
  ON public.mission_settings
  FOR ALL
  TO anon, authenticated
  USING (true)
  WITH CHECK (true);

-- Enable Realtime on all 4 tables (idempotent)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'mission_groups'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.mission_groups;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'mission_completions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.mission_completions;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'mission_special_scores'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.mission_special_scores;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'mission_settings'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.mission_settings;
  END IF;
END $$;
