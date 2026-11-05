export type Profile = {
  id: string
  full_name: string | null
  email: string | null
  avatar_url: string | null
  /** Medical council registration number, printed in the report sign-off (migration 017). */
  registration_number?: string | null
  role: 'doctor' | 'admin' | 'reception' | 'staff'
  platform_role: 'super_admin' | 'none'
  account_status: 'active' | 'suspended' | 'deactivated'
  created_at: string
  updated_at: string
}

export type Clinic = {
  id: string
  name: string
  code: string
  address: string | null
  phone: string | null
  status: 'active' | 'suspended'
  plan_tier?: 'starter' | 'professional' | 'enterprise'
  monthly_consultation_quota?: number
  storage_quota_mb?: number
  created_at: string
  updated_at: string
}

export type ClinicMember = {
  id: string
  clinic_id: string
  user_id: string
  role: 'doctor' | 'admin' | 'staff'
  created_at: string
  updated_at: string
}

export type Invitation = {
  id: string
  token_hash: string
  clinic_id: string
  email: string
  role: 'doctor' | 'admin' | 'staff'
  status: 'pending' | 'accepted' | 'expired' | 'cancelled'
  expires_at: string
  created_by: string | null
  accepted_by: string | null
  created_at: string
  updated_at: string
}

export type PatientIntakeLink = {
  id: string
  token: string
  clinic_id: string
  doctor_id: string | null
  is_active: boolean
  expires_at: string | null
  created_at: string
}

export type PatientMedia = {
  id: string
  clinic_id: string
  patient_id: string
  consultation_id: string | null
  uploaded_by: string | null
  storage_path: string
  file_name: string | null
  mime_type: string | null
  file_size: number | null
  document_type: 'clinical_image' | 'prescription' | 'report' | 'scan' | 'clinical_video' | 'other'
  source?: 'patient_intake' | 'doctor'
  content_sha256?: string | null
  duration_seconds?: number | null
  created_at: string
}

export type Patient = {
  id: string
  clinic_id: string | null
  doctor_id: string
  patient_number: number | null
  full_name: string
  age: number | null
  date_of_birth: string | null
  gender: 'male' | 'female' | 'other' | null
  phone: string | null
  email: string | null
  chief_complaint: string | null
  symptoms_description: string | null
  symptom_duration: string | null
  symptom_severity: string | null
  preferred_language: string | null
  address?: string | null
  emergency_contact?: string | null
  prior_treatment?: string | null
  reported_medications?: string | null
  known_allergies?: string | null
  abha_number: string | null
  abha_address: string | null
  erased_at: string | null
  erasure_reason: string | null
  created_at: string
  updated_at: string
}

export type ConsentPurpose = 'clinical_documentation' | 'ai_processing' | 'cross_border_ai'
export type ConsentType = 'PATIENT_DATA_COLLECTION' | 'CONSULTATION_RECORDING' | 'CLINICAL_DOCUMENTATION' | 'AI_PROCESSING'

export type Consent = {
  id: string
  patient_id: string
  doctor_id: string
  clinic_id: string | null
  consent_type: ConsentType
  purpose: ConsentPurpose
  notice_version: string
  scope: Record<string, unknown>
  status: 'active' | 'withdrawn'
  method: string
  granted_at: string
  withdrawn_at: string | null
}

/** Must match the audit_logs check constraints (migration 018). */
export type AuditAction =
  | 'view' | 'create' | 'update' | 'delete' | 'export' | 'ai_process' | 'login' | 'logout' | 'suspend' | 'activate'
  | 'invite' | 'invitation_accepted' | 'resend_invitation' | 'revoke_invitation' | 'send_password_reset'
export type AuditResourceType = 'patient' | 'consultation' | 'media' | 'consent' | 'data_request' | 'clinic' | 'invitation' | 'profile' | 'system'

export type AuditLog = {
  id: string
  actor_id: string | null
  actor_role: string | null
  action: AuditAction
  resource_type: AuditResourceType
  resource_id: string | null
  patient_id: string | null
  clinic_id: string | null
  metadata: Record<string, unknown>
  created_at: string
}

export type DataRequest = {
  id: string
  patient_id: string
  doctor_id: string
  type: 'access' | 'correction' | 'erasure'
  status: 'open' | 'fulfilled' | 'rejected'
  clinic_id: string | null
  requested_at: string
  handled_by: string | null
  handled_at: string | null
  notes: string | null
}

export type DataBreachIncident = {
  id: string
  created_by: string | null
  detected_at: string
  nature: string | null
  extent: string | null
  affected_count: number | null
  board_notified_at: string | null
  principals_notified_at: string | null
  status: 'open' | 'contained' | 'closed'
  notes: string | null
  created_at: string
}

export type ConsultationState =
  | 'CREATED'
  | 'CONSENT_PENDING'
  | 'CONSENT_GRANTED'
  | 'RECORDING'
  | 'PROCESSING'
  | 'AI_REVIEW'
  | 'DOCTOR_REVIEW'
  | 'CLINICAL_ENTRY'
  | 'COMPLETED'
  | 'CONSENT_DECLINED'
  | 'RECORDING_FAILED'
  | 'TRANSCRIPTION_FAILED'
  | 'AI_PROCESSING_FAILED'
  | 'CANCELLED'
  | 'draft'

export type Consultation = {
  id: string
  clinic_id: string | null
  patient_id: string
  doctor_id: string
  chief_complaint: string | null
  history_text: string | null
  examination_text: string | null
  diagnosis_code: string | null
  diagnosis_name: string | null
  current_medications: string | null
  clinical_notes: string | null
  final_conclusion: string | null
  note_text: string | null
  transcript_text: string | null
  ai_summary: string | null
  professional_brief: string | null
  summary_provider: string | null
  region?: 'ear' | 'nose' | 'throat' | null
  follow_up?: FollowUpItem[] | null
  follow_up_meta?: FollowUpMeta | null
  diagnosis_source?: string | null
  diagnosis_status?: 'working' | 'confirmed' | null
  finalized_at?: string | null
  finalized_by?: string | null
  /** Structured SOP report (see features/report/sop.ts), migration 017. */
  report?: unknown
  status: ConsultationState
  consultation_date: string
  created_at: string
  updated_at: string
}

/** One transcript-grounded follow-up question and (optionally) the doctor's recorded answer. */
export type FollowUpItem = {
  id: string
  text: string
  gap: string
  rationale: string
  source: 'ai'
  generated_at: string
  answer: string | null
  answer_source: 'doctor' | null
  answered_by: string | null
  answered_at: string | null
}

export type FollowUpMeta = {
  input_hash: string
  provider: string
  model: string | null
  generated_at: string
  gaps: Array<{ category: string; description: string }>
}

export type ConsultationRecording = {
  id: string
  consultation_id: string
  clinic_id: string | null
  patient_id: string
  doctor_id: string
  mime_type: string | null
  duration_seconds: number | null
  byte_size: number | null
  transcript: string
  status: 'completed' | 'failed'
  created_at: string
}

export type ConsultationMedia = {
  id: string
  consultation_id: string
  storage_path: string
  file_name: string | null
  media_type: 'image' | 'video'
  uploaded_at: string
}

export type Database = {
  public: {
    Tables: {
      profiles: {
        Row: Profile
        Insert: Omit<Profile, 'created_at' | 'updated_at'>
        Update: Partial<Omit<Profile, 'id'>>
        Relationships: []
      }
      clinics: {
        Row: Clinic
        Insert: Omit<Clinic, 'id' | 'created_at' | 'updated_at'> & { id?: string }
        Update: Partial<Omit<Clinic, 'id'>>
        Relationships: []
      }
      clinic_members: {
        Row: ClinicMember
        Insert: Omit<ClinicMember, 'id' | 'created_at' | 'updated_at'> & { id?: string }
        Update: Partial<Omit<ClinicMember, 'id'>>
        Relationships: []
      }
      invitations: {
        Row: Invitation
        Insert: Omit<Invitation, 'id' | 'created_at' | 'updated_at'> & { id?: string }
        Update: Partial<Omit<Invitation, 'id'>>
        Relationships: []
      }
      patient_intake_links: {
        Row: PatientIntakeLink
        Insert: Omit<PatientIntakeLink, 'id' | 'created_at'> & { id?: string }
        Update: Partial<Omit<PatientIntakeLink, 'id'>>
        Relationships: []
      }
      patient_media: {
        Row: PatientMedia
        Insert: Omit<PatientMedia, 'id' | 'created_at'> & { id?: string }
        Update: Partial<Omit<PatientMedia, 'id'>>
        Relationships: []
      }
      patients: {
        Row: Patient
        Insert: Omit<Patient, 'id' | 'created_at' | 'updated_at'> & { id?: string }
        Update: Partial<Omit<Patient, 'id' | 'doctor_id' | 'created_at' | 'updated_at'>>
        Relationships: []
      }
      consultations: {
        Row: Consultation
        Insert: Omit<Consultation, 'id' | 'created_at' | 'updated_at'> & { id?: string }
        Update: Partial<Omit<Consultation, 'id' | 'patient_id' | 'doctor_id' | 'created_at' | 'updated_at'>>
        Relationships: []
      }
      consultation_media: {
        Row: ConsultationMedia
        Insert: Omit<ConsultationMedia, 'id' | 'uploaded_at'> & { id?: string }
        Update: Partial<Omit<ConsultationMedia, 'id' | 'consultation_id'>>
        Relationships: []
      }
      consultation_recordings: {
        Row: ConsultationRecording
        Insert: Omit<ConsultationRecording, 'id' | 'created_at'> & { id?: string; created_at?: string }
        Update: Partial<Omit<ConsultationRecording, 'id' | 'consultation_id' | 'patient_id' | 'doctor_id'>>
        Relationships: []
      }
      consents: {
        Row: Consent
        Insert: Omit<Consent, 'id' | 'granted_at'> & { id?: string; granted_at?: string }
        Update: Partial<Omit<Consent, 'id' | 'patient_id' | 'doctor_id'>>
        Relationships: []
      }
      audit_logs: {
        Row: AuditLog
        Insert: Omit<AuditLog, 'id' | 'created_at'> & { id?: string; created_at?: string }
        Update: never
        Relationships: []
      }
      data_requests: {
        Row: DataRequest
        Insert: Omit<DataRequest, 'id' | 'requested_at'> & { id?: string; requested_at?: string }
        Update: Partial<Omit<DataRequest, 'id' | 'patient_id' | 'doctor_id'>>
        Relationships: []
      }
      data_breach_incidents: {
        Row: DataBreachIncident
        Insert: Omit<DataBreachIncident, 'id' | 'created_at'> & { id?: string; created_at?: string }
        Update: Partial<Omit<DataBreachIncident, 'id' | 'created_by' | 'created_at'>>
        Relationships: []
      }
    }
    Views: Record<string, never>
    Functions: Record<string, never>
    Enums: Record<string, never>
  }
}
