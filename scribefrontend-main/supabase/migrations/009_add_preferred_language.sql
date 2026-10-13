-- 009_add_preferred_language.sql
-- Adds preferred_language to patients table for intake multilingual support

ALTER TABLE public.patients ADD COLUMN IF NOT EXISTS preferred_language text default 'en';
