-- 011_add_consultation_summary_and_medications.sql
-- Adds ai_summary, professional_brief, summary_provider, and current_medications to consultations table

ALTER TABLE public.consultations ADD COLUMN IF NOT EXISTS ai_summary text;
ALTER TABLE public.consultations ADD COLUMN IF NOT EXISTS professional_brief text;
ALTER TABLE public.consultations ADD COLUMN IF NOT EXISTS summary_provider text;
ALTER TABLE public.consultations ADD COLUMN IF NOT EXISTS current_medications text;
