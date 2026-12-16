export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      ai_feedback: {
        Row: {
          attempt_id: string
          generated_at: string
          generation_run_id: string | null
          id: string
          model: string | null
          recommended_question_ids: string[]
          recommended_topics: string[]
          strengths: NonNullable<Json>
          summary: string
          weaknesses: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          attempt_id: string
          generated_at?: string
          generation_run_id?: string | null
          id?: string
          model?: string | null
          recommended_question_ids?: string[]
          recommended_topics?: string[]
          strengths?: NonNullable<Json>
          summary: string
          weaknesses?: NonNullable<Json>
        }
        Update: {
          attempt_id?: string
          generated_at?: string
          generation_run_id?: string | null
          id?: string
          model?: string | null
          recommended_question_ids?: string[]
          recommended_topics?: string[]
          strengths?: NonNullable<Json>
          summary?: string
          weaknesses?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "ai_feedback_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: true
            referencedRelation: "attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "ai_feedback_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: true
            referencedRelation: "invigilator_monitor"
            referencedColumns: ["attempt_id"]
          },
          {
            foreignKeyName: "ai_feedback_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: true
            referencedRelation: "student_progress"
            referencedColumns: ["attempt_id"]
          },
          {
            foreignKeyName: "ai_feedback_generation_run_id_fkey"
            columns: ["generation_run_id"]
            isOneToOne: false
            referencedRelation: "generation_runs"
            referencedColumns: ["id"]
          },
        ]
      }
      attempt_heartbeats: {
        Row: {
          attempt_id: string
          avg_latency_ms: number | null
          interval_seconds: number
          is_alive: boolean
          last_received_at: string
          last_sent_at: string | null
          last_seq: number
          max_gap_seconds: number
          missed_count: number
          total_missed: number
        }
        ComputedFields: never
        Insert: {
          attempt_id: string
          avg_latency_ms?: number | null
          interval_seconds?: number
          is_alive?: boolean
          last_received_at?: string
          last_sent_at?: string | null
          last_seq?: number
          max_gap_seconds?: number
          missed_count?: number
          total_missed?: number
        }
        Update: {
          attempt_id?: string
          avg_latency_ms?: number | null
          interval_seconds?: number
          is_alive?: boolean
          last_received_at?: string
          last_sent_at?: string | null
          last_seq?: number
          max_gap_seconds?: number
          missed_count?: number
          total_missed?: number
        }
        Relationships: [
          {
            foreignKeyName: "attempt_heartbeats_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: true
            referencedRelation: "attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attempt_heartbeats_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: true
            referencedRelation: "invigilator_monitor"
            referencedColumns: ["attempt_id"]
          },
          {
            foreignKeyName: "attempt_heartbeats_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: true
            referencedRelation: "student_progress"
            referencedColumns: ["attempt_id"]
          },
        ]
      }
      attempt_question_states: {
        Row: {
          attempt_id: string
          first_viewed_at: string | null
          last_viewed_at: string | null
          state: Database["public"]["Enums"]["palette_state"]
          test_question_id: string
          time_spent_ms: number
          updated_at: string
          visit_count: number
        }
        ComputedFields: never
        Insert: {
          attempt_id: string
          first_viewed_at?: string | null
          last_viewed_at?: string | null
          state?: Database["public"]["Enums"]["palette_state"]
          test_question_id: string
          time_spent_ms?: number
          updated_at?: string
          visit_count?: number
        }
        Update: {
          attempt_id?: string
          first_viewed_at?: string | null
          last_viewed_at?: string | null
          state?: Database["public"]["Enums"]["palette_state"]
          test_question_id?: string
          time_spent_ms?: number
          updated_at?: string
          visit_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "attempt_question_states_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attempt_question_states_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "invigilator_monitor"
            referencedColumns: ["attempt_id"]
          },
          {
            foreignKeyName: "attempt_question_states_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "student_progress"
            referencedColumns: ["attempt_id"]
          },
          {
            foreignKeyName: "attempt_question_states_test_question_id_fkey"
            columns: ["test_question_id"]
            isOneToOne: false
            referencedRelation: "question_performance"
            referencedColumns: ["test_question_id"]
          },
          {
            foreignKeyName: "attempt_question_states_test_question_id_fkey"
            columns: ["test_question_id"]
            isOneToOne: false
            referencedRelation: "test_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      attempt_sync_state: {
        Row: {
          attempt_id: string
          last_confirmed_seq: number
          last_device_id: string | null
          last_packet_at: string | null
          last_received_seq: number
          missing_seqs: number[]
          pending_count: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempt_id: string
          last_confirmed_seq?: number
          last_device_id?: string | null
          last_packet_at?: string | null
          last_received_seq?: number
          missing_seqs?: number[]
          pending_count?: number
          updated_at?: string
        }
        Update: {
          attempt_id?: string
          last_confirmed_seq?: number
          last_device_id?: string | null
          last_packet_at?: string | null
          last_received_seq?: number
          missing_seqs?: number[]
          pending_count?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "attempt_sync_state_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: true
            referencedRelation: "attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attempt_sync_state_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: true
            referencedRelation: "invigilator_monitor"
            referencedColumns: ["attempt_id"]
          },
          {
            foreignKeyName: "attempt_sync_state_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: true
            referencedRelation: "student_progress"
            referencedColumns: ["attempt_id"]
          },
        ]
      }
      attempt_topic_scores: {
        Row: {
          attempt_id: string
          difficulty: Database["public"]["Enums"]["difficulty"]
          marks_awarded: number
          marks_possible: number
          questions_correct: number
          questions_total: number
          topic: string
        }
        ComputedFields: never
        Insert: {
          attempt_id: string
          difficulty: Database["public"]["Enums"]["difficulty"]
          marks_awarded?: number
          marks_possible?: number
          questions_correct?: number
          questions_total?: number
          topic: string
        }
        Update: {
          attempt_id?: string
          difficulty?: Database["public"]["Enums"]["difficulty"]
          marks_awarded?: number
          marks_possible?: number
          questions_correct?: number
          questions_total?: number
          topic?: string
        }
        Relationships: [
          {
            foreignKeyName: "attempt_topic_scores_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attempt_topic_scores_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "invigilator_monitor"
            referencedColumns: ["attempt_id"]
          },
          {
            foreignKeyName: "attempt_topic_scores_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "student_progress"
            referencedColumns: ["attempt_id"]
          },
        ]
      }
      attempts: {
        Row: {
          attempt_number: number
          created_at: string
          delivery_mode: Database["public"]["Enums"]["delivery_mode"]
          device_id: string | null
          graded_at: string | null
          grading_status: Database["public"]["Enums"]["grading_status"]
          id: string
          integrity_risk: Database["public"]["Enums"]["risk_level"]
          ip_address: unknown
          is_preview: boolean
          last_seen_at: string
          max_score: number | null
          option_order: NonNullable<Json>
          percentage: number | null
          question_order: string[]
          score: number | null
          server_deadline_at: string | null
          server_started_at: string
          status: Database["public"]["Enums"]["attempt_status"]
          student_id: string
          submitted_at: string | null
          test_id: string
          time_spent_seconds: number
          updated_at: string
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          attempt_number?: number
          created_at?: string
          delivery_mode?: Database["public"]["Enums"]["delivery_mode"]
          device_id?: string | null
          graded_at?: string | null
          grading_status?: Database["public"]["Enums"]["grading_status"]
          id?: string
          integrity_risk?: Database["public"]["Enums"]["risk_level"]
          ip_address?: unknown
          is_preview?: boolean
          last_seen_at?: string
          max_score?: number | null
          option_order?: NonNullable<Json>
          percentage?: number | null
          question_order?: string[]
          score?: number | null
          server_deadline_at?: string | null
          server_started_at?: string
          status?: Database["public"]["Enums"]["attempt_status"]
          student_id: string
          submitted_at?: string | null
          test_id: string
          time_spent_seconds?: number
          updated_at?: string
          user_agent?: string | null
        }
        Update: {
          attempt_number?: number
          created_at?: string
          delivery_mode?: Database["public"]["Enums"]["delivery_mode"]
          device_id?: string | null
          graded_at?: string | null
          grading_status?: Database["public"]["Enums"]["grading_status"]
          id?: string
          integrity_risk?: Database["public"]["Enums"]["risk_level"]
          ip_address?: unknown
          is_preview?: boolean
          last_seen_at?: string
          max_score?: number | null
          option_order?: NonNullable<Json>
          percentage?: number | null
          question_order?: string[]
          score?: number | null
          server_deadline_at?: string | null
          server_started_at?: string
          status?: Database["public"]["Enums"]["attempt_status"]
          student_id?: string
          submitted_at?: string | null
          test_id?: string
          time_spent_seconds?: number
          updated_at?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "attempts_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attempts_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "test_analytics"
            referencedColumns: ["test_id"]
          },
          {
            foreignKeyName: "attempts_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "tests"
            referencedColumns: ["id"]
          },
        ]
      }
      class_sections: {
        Row: {
          course_id: string
          created_at: string
          id: string
          is_open: boolean
          join_code: string | null
          name: string
          term: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          course_id: string
          created_at?: string
          id?: string
          is_open?: boolean
          join_code?: string | null
          name: string
          term?: string | null
          updated_at?: string
        }
        Update: {
          course_id?: string
          created_at?: string
          id?: string
          is_open?: boolean
          join_code?: string | null
          name?: string
          term?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "class_sections_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      code_submissions: {
        Row: {
          attempt_id: string | null
          compile_output: string | null
          created_at: string
          id: string
          is_final: boolean
          judge_output: NonNullable<Json>
          judged_at: string | null
          language: string
          memory_kb: number | null
          passed_count: number
          question_id: string
          runtime_ms: number | null
          source_code: string
          status: string
          total_count: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attempt_id?: string | null
          compile_output?: string | null
          created_at?: string
          id?: string
          is_final?: boolean
          judge_output?: NonNullable<Json>
          judged_at?: string | null
          language: string
          memory_kb?: number | null
          passed_count?: number
          question_id: string
          runtime_ms?: number | null
          source_code: string
          status?: string
          total_count?: number
          user_id: string
        }
        Update: {
          attempt_id?: string | null
          compile_output?: string | null
          created_at?: string
          id?: string
          is_final?: boolean
          judge_output?: NonNullable<Json>
          judged_at?: string | null
          language?: string
          memory_kb?: number | null
          passed_count?: number
          question_id?: string
          runtime_ms?: number | null
          source_code?: string
          status?: string
          total_count?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "code_submissions_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "code_submissions_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "invigilator_monitor"
            referencedColumns: ["attempt_id"]
          },
          {
            foreignKeyName: "code_submissions_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "student_progress"
            referencedColumns: ["attempt_id"]
          },
          {
            foreignKeyName: "code_submissions_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "question_performance"
            referencedColumns: ["question_id"]
          },
          {
            foreignKeyName: "code_submissions_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "code_submissions_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      coding_problems: {
        Row: {
          allowed_languages: string[]
          constraints_text: string | null
          created_at: string
          input_format: string | null
          memory_limit_mb: number
          output_format: string | null
          question_id: string
          slug: string | null
          starter_code: NonNullable<Json>
          time_limit_ms: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allowed_languages?: string[]
          constraints_text?: string | null
          created_at?: string
          input_format?: string | null
          memory_limit_mb?: number
          output_format?: string | null
          question_id: string
          slug?: string | null
          starter_code?: NonNullable<Json>
          time_limit_ms?: number
          updated_at?: string
        }
        Update: {
          allowed_languages?: string[]
          constraints_text?: string | null
          created_at?: string
          input_format?: string | null
          memory_limit_mb?: number
          output_format?: string | null
          question_id?: string
          slug?: string | null
          starter_code?: NonNullable<Json>
          time_limit_ms?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "coding_problems_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: true
            referencedRelation: "question_performance"
            referencedColumns: ["question_id"]
          },
          {
            foreignKeyName: "coding_problems_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: true
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
        ]
      }
      coding_reference_solutions: {
        Row: {
          language: string
          question_id: string
          source_code: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          language: string
          question_id: string
          source_code: string
          updated_at?: string
        }
        Update: {
          language?: string
          question_id?: string
          source_code?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "coding_reference_solutions_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: true
            referencedRelation: "coding_problems"
            referencedColumns: ["question_id"]
          },
        ]
      }
      coding_test_cases: {
        Row: {
          expected_output: string
          explanation: string | null
          id: string
          input: string
          is_sample: boolean
          position: number
          question_id: string
          weight: number
        }
        ComputedFields: never
        Insert: {
          expected_output?: string
          explanation?: string | null
          id?: string
          input?: string
          is_sample?: boolean
          position: number
          question_id: string
          weight?: number
        }
        Update: {
          expected_output?: string
          explanation?: string | null
          id?: string
          input?: string
          is_sample?: boolean
          position?: number
          question_id?: string
          weight?: number
        }
        Relationships: [
          {
            foreignKeyName: "coding_test_cases_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "coding_problems"
            referencedColumns: ["question_id"]
          },
        ]
      }
      course_teachers: {
        Row: {
          added_at: string
          can_edit: boolean
          can_grade: boolean
          course_id: string
          teacher_id: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          can_edit?: boolean
          can_grade?: boolean
          course_id: string
          teacher_id: string
        }
        Update: {
          added_at?: string
          can_edit?: boolean
          can_grade?: boolean
          course_id?: string
          teacher_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_teachers_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_teachers_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      courses: {
        Row: {
          code: string | null
          created_at: string
          description: string | null
          id: string
          institution_id: string | null
          is_archived: boolean
          name: string
          owner_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          code?: string | null
          created_at?: string
          description?: string | null
          id?: string
          institution_id?: string | null
          is_archived?: boolean
          name: string
          owner_id: string
          updated_at?: string
        }
        Update: {
          code?: string | null
          created_at?: string
          description?: string | null
          id?: string
          institution_id?: string | null
          is_archived?: boolean
          name?: string
          owner_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "courses_institution_id_fkey"
            columns: ["institution_id"]
            isOneToOne: false
            referencedRelation: "institutions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "courses_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      enrollments: {
        Row: {
          enrolled_at: string
          id: string
          section_id: string
          status: string
          student_id: string
        }
        ComputedFields: never
        Insert: {
          enrolled_at?: string
          id?: string
          section_id: string
          status?: string
          student_id: string
        }
        Update: {
          enrolled_at?: string
          id?: string
          section_id?: string
          status?: string
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "enrollments_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "class_sections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enrollments_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_server_nodes: {
        Row: {
          app_version: string | null
          created_at: string
          id: string
          institution_id: string | null
          label: string
          last_seen_at: string | null
          network_id: string
          public_key: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          app_version?: string | null
          created_at?: string
          id?: string
          institution_id?: string | null
          label: string
          last_seen_at?: string | null
          network_id: string
          public_key?: string | null
          status?: string
        }
        Update: {
          app_version?: string | null
          created_at?: string
          id?: string
          institution_id?: string | null
          label?: string
          last_seen_at?: string | null
          network_id?: string
          public_key?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "exam_server_nodes_institution_id_fkey"
            columns: ["institution_id"]
            isOneToOne: false
            referencedRelation: "institutions"
            referencedColumns: ["id"]
          },
        ]
      }
      folders: {
        Row: {
          color: string | null
          created_at: string
          id: string
          institution_id: string | null
          name: string
          owner_id: string
          parent_id: string | null
          position: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          color?: string | null
          created_at?: string
          id?: string
          institution_id?: string | null
          name: string
          owner_id: string
          parent_id?: string | null
          position?: number
          updated_at?: string
        }
        Update: {
          color?: string | null
          created_at?: string
          id?: string
          institution_id?: string | null
          name?: string
          owner_id?: string
          parent_id?: string | null
          position?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "folders_institution_id_fkey"
            columns: ["institution_id"]
            isOneToOne: false
            referencedRelation: "institutions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "folders_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "folders_parent_id_fkey"
            columns: ["parent_id"]
            isOneToOne: false
            referencedRelation: "folders"
            referencedColumns: ["id"]
          },
        ]
      }
      generation_runs: {
        Row: {
          created_at: string
          error_message: string | null
          finished_at: string | null
          id: string
          input_tokens: number | null
          kind: string
          latency_ms: number | null
          material_ids: string[]
          model: string | null
          output_tokens: number | null
          params: NonNullable<Json>
          prompt_version: string | null
          requested_by: string
          retrieved_chunk_ids: string[]
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_message?: string | null
          finished_at?: string | null
          id?: string
          input_tokens?: number | null
          kind?: string
          latency_ms?: number | null
          material_ids?: string[]
          model?: string | null
          output_tokens?: number | null
          params?: NonNullable<Json>
          prompt_version?: string | null
          requested_by: string
          retrieved_chunk_ids?: string[]
          status?: string
        }
        Update: {
          created_at?: string
          error_message?: string | null
          finished_at?: string | null
          id?: string
          input_tokens?: number | null
          kind?: string
          latency_ms?: number | null
          material_ids?: string[]
          model?: string | null
          output_tokens?: number | null
          params?: NonNullable<Json>
          prompt_version?: string | null
          requested_by?: string
          retrieved_chunk_ids?: string[]
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "generation_runs_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      grades: {
        Row: {
          attempt_id: string
          auto_graded: boolean
          awarded_marks: number
          feedback: string | null
          graded_at: string | null
          graded_by: string | null
          id: string
          is_correct: boolean | null
          max_marks: number
          rubric_scores: Json | null
          status: Database["public"]["Enums"]["grading_status"]
          test_question_id: string
        }
        ComputedFields: never
        Insert: {
          attempt_id: string
          auto_graded?: boolean
          awarded_marks?: number
          feedback?: string | null
          graded_at?: string | null
          graded_by?: string | null
          id?: string
          is_correct?: boolean | null
          max_marks?: number
          rubric_scores?: Json | null
          status?: Database["public"]["Enums"]["grading_status"]
          test_question_id: string
        }
        Update: {
          attempt_id?: string
          auto_graded?: boolean
          awarded_marks?: number
          feedback?: string | null
          graded_at?: string | null
          graded_by?: string | null
          id?: string
          is_correct?: boolean | null
          max_marks?: number
          rubric_scores?: Json | null
          status?: Database["public"]["Enums"]["grading_status"]
          test_question_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "grades_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grades_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "invigilator_monitor"
            referencedColumns: ["attempt_id"]
          },
          {
            foreignKeyName: "grades_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "student_progress"
            referencedColumns: ["attempt_id"]
          },
          {
            foreignKeyName: "grades_graded_by_fkey"
            columns: ["graded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "grades_test_question_id_fkey"
            columns: ["test_question_id"]
            isOneToOne: false
            referencedRelation: "question_performance"
            referencedColumns: ["test_question_id"]
          },
          {
            foreignKeyName: "grades_test_question_id_fkey"
            columns: ["test_question_id"]
            isOneToOne: false
            referencedRelation: "test_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      ingestion_jobs: {
        Row: {
          attempts: number
          created_at: string
          finished_at: string | null
          id: string
          last_error: string | null
          material_id: string
          max_attempts: number
          started_at: string | null
          status: Database["public"]["Enums"]["ingest_status"]
          updated_at: string
          worker_id: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          created_at?: string
          finished_at?: string | null
          id?: string
          last_error?: string | null
          material_id: string
          max_attempts?: number
          started_at?: string | null
          status?: Database["public"]["Enums"]["ingest_status"]
          updated_at?: string
          worker_id?: string | null
        }
        Update: {
          attempts?: number
          created_at?: string
          finished_at?: string | null
          id?: string
          last_error?: string | null
          material_id?: string
          max_attempts?: number
          started_at?: string | null
          status?: Database["public"]["Enums"]["ingest_status"]
          updated_at?: string
          worker_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "ingestion_jobs_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materials"
            referencedColumns: ["id"]
          },
        ]
      }
      institutions: {
        Row: {
          created_at: string
          id: string
          name: string
          settings: NonNullable<Json>
          slug: string
          timezone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          settings?: NonNullable<Json>
          slug: string
          timezone?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          settings?: NonNullable<Json>
          slug?: string
          timezone?: string
          updated_at?: string
        }
        Relationships: []
      }
      integrity_reports: {
        Row: {
          attempt_id: string
          context_menu_attempts: number
          copy_attempts: number
          environment_capabilities: NonNullable<Json>
          fullscreen_exits: number
          generated_at: string
          longest_blur_ms: number
          missed_heartbeats: number
          paste_attempts: number
          reviewed_at: string | null
          reviewed_by: string | null
          reviewer_notes: string | null
          risk: Database["public"]["Enums"]["risk_level"]
          tab_switches: number
          total_blur_ms: number
          unenforceable_controls: string[]
          warnings_issued: number
        }
        ComputedFields: never
        Insert: {
          attempt_id: string
          context_menu_attempts?: number
          copy_attempts?: number
          environment_capabilities?: NonNullable<Json>
          fullscreen_exits?: number
          generated_at?: string
          longest_blur_ms?: number
          missed_heartbeats?: number
          paste_attempts?: number
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewer_notes?: string | null
          risk?: Database["public"]["Enums"]["risk_level"]
          tab_switches?: number
          total_blur_ms?: number
          unenforceable_controls?: string[]
          warnings_issued?: number
        }
        Update: {
          attempt_id?: string
          context_menu_attempts?: number
          copy_attempts?: number
          environment_capabilities?: NonNullable<Json>
          fullscreen_exits?: number
          generated_at?: string
          longest_blur_ms?: number
          missed_heartbeats?: number
          paste_attempts?: number
          reviewed_at?: string | null
          reviewed_by?: string | null
          reviewer_notes?: string | null
          risk?: Database["public"]["Enums"]["risk_level"]
          tab_switches?: number
          total_blur_ms?: number
          unenforceable_controls?: string[]
          warnings_issued?: number
        }
        Relationships: [
          {
            foreignKeyName: "integrity_reports_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: true
            referencedRelation: "attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "integrity_reports_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: true
            referencedRelation: "invigilator_monitor"
            referencedColumns: ["attempt_id"]
          },
          {
            foreignKeyName: "integrity_reports_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: true
            referencedRelation: "student_progress"
            referencedColumns: ["attempt_id"]
          },
          {
            foreignKeyName: "integrity_reports_reviewed_by_fkey"
            columns: ["reviewed_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      live_answers: {
        Row: {
          answer_text: string | null
          answered_at: string
          id: string
          is_correct: boolean | null
          participant_id: string
          points_awarded: number
          response_time_ms: number | null
          selected_option_ids: string[]
          session_id: string
          test_question_id: string
        }
        ComputedFields: never
        Insert: {
          answer_text?: string | null
          answered_at?: string
          id?: string
          is_correct?: boolean | null
          participant_id: string
          points_awarded?: number
          response_time_ms?: number | null
          selected_option_ids?: string[]
          session_id: string
          test_question_id: string
        }
        Update: {
          answer_text?: string | null
          answered_at?: string
          id?: string
          is_correct?: boolean | null
          participant_id?: string
          points_awarded?: number
          response_time_ms?: number | null
          selected_option_ids?: string[]
          session_id?: string
          test_question_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "live_answers_participant_id_fkey"
            columns: ["participant_id"]
            isOneToOne: false
            referencedRelation: "live_leaderboard"
            referencedColumns: ["participant_id"]
          },
          {
            foreignKeyName: "live_answers_participant_id_fkey"
            columns: ["participant_id"]
            isOneToOne: false
            referencedRelation: "live_participants"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "live_answers_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "live_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "live_answers_test_question_id_fkey"
            columns: ["test_question_id"]
            isOneToOne: false
            referencedRelation: "question_performance"
            referencedColumns: ["test_question_id"]
          },
          {
            foreignKeyName: "live_answers_test_question_id_fkey"
            columns: ["test_question_id"]
            isOneToOne: false
            referencedRelation: "test_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      live_participants: {
        Row: {
          answered_count: number
          best_streak: number
          correct_count: number
          display_name: string
          id: string
          is_connected: boolean
          join_token: string
          joined_at: string
          last_seen_at: string
          rank: number | null
          score: number
          session_id: string
          streak: number
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          answered_count?: number
          best_streak?: number
          correct_count?: number
          display_name: string
          id?: string
          is_connected?: boolean
          join_token?: string
          joined_at?: string
          last_seen_at?: string
          rank?: number | null
          score?: number
          session_id: string
          streak?: number
          user_id?: string | null
        }
        Update: {
          answered_count?: number
          best_streak?: number
          correct_count?: number
          display_name?: string
          id?: string
          is_connected?: boolean
          join_token?: string
          joined_at?: string
          last_seen_at?: string
          rank?: number | null
          score?: number
          session_id?: string
          streak?: number
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "live_participants_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "live_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "live_participants_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      live_sessions: {
        Row: {
          adaptive_difficulty: boolean
          allow_anonymous: boolean
          allow_late_join: boolean
          base_points: number
          created_at: string
          current_position: number
          current_test_question_id: string | null
          default_question_seconds: number
          ended_at: string | null
          host_id: string
          id: string
          question_ends_at: string | null
          question_started_at: string | null
          room_code: string
          scoring_mode: string
          settings: NonNullable<Json>
          show_leaderboard_between: boolean
          started_at: string | null
          status: Database["public"]["Enums"]["live_session_status"]
          test_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          adaptive_difficulty?: boolean
          allow_anonymous?: boolean
          allow_late_join?: boolean
          base_points?: number
          created_at?: string
          current_position?: number
          current_test_question_id?: string | null
          default_question_seconds?: number
          ended_at?: string | null
          host_id: string
          id?: string
          question_ends_at?: string | null
          question_started_at?: string | null
          room_code: string
          scoring_mode?: string
          settings?: NonNullable<Json>
          show_leaderboard_between?: boolean
          started_at?: string | null
          status?: Database["public"]["Enums"]["live_session_status"]
          test_id: string
          updated_at?: string
        }
        Update: {
          adaptive_difficulty?: boolean
          allow_anonymous?: boolean
          allow_late_join?: boolean
          base_points?: number
          created_at?: string
          current_position?: number
          current_test_question_id?: string | null
          default_question_seconds?: number
          ended_at?: string | null
          host_id?: string
          id?: string
          question_ends_at?: string | null
          question_started_at?: string | null
          room_code?: string
          scoring_mode?: string
          settings?: NonNullable<Json>
          show_leaderboard_between?: boolean
          started_at?: string | null
          status?: Database["public"]["Enums"]["live_session_status"]
          test_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "live_sessions_current_test_question_id_fkey"
            columns: ["current_test_question_id"]
            isOneToOne: false
            referencedRelation: "question_performance"
            referencedColumns: ["test_question_id"]
          },
          {
            foreignKeyName: "live_sessions_current_test_question_id_fkey"
            columns: ["current_test_question_id"]
            isOneToOne: false
            referencedRelation: "test_questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "live_sessions_host_id_fkey"
            columns: ["host_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "live_sessions_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "test_analytics"
            referencedColumns: ["test_id"]
          },
          {
            foreignKeyName: "live_sessions_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "tests"
            referencedColumns: ["id"]
          },
        ]
      }
      manual_grading_queue: {
        Row: {
          assigned_to: string | null
          attempt_id: string
          claimed_at: string | null
          completed_at: string | null
          created_at: string
          id: string
          priority: number
          status: string
          test_id: string
          test_question_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          attempt_id: string
          claimed_at?: string | null
          completed_at?: string | null
          created_at?: string
          id?: string
          priority?: number
          status?: string
          test_id: string
          test_question_id: string
        }
        Update: {
          assigned_to?: string | null
          attempt_id?: string
          claimed_at?: string | null
          completed_at?: string | null
          created_at?: string
          id?: string
          priority?: number
          status?: string
          test_id?: string
          test_question_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "manual_grading_queue_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manual_grading_queue_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manual_grading_queue_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "invigilator_monitor"
            referencedColumns: ["attempt_id"]
          },
          {
            foreignKeyName: "manual_grading_queue_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "student_progress"
            referencedColumns: ["attempt_id"]
          },
          {
            foreignKeyName: "manual_grading_queue_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "test_analytics"
            referencedColumns: ["test_id"]
          },
          {
            foreignKeyName: "manual_grading_queue_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "tests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "manual_grading_queue_test_question_id_fkey"
            columns: ["test_question_id"]
            isOneToOne: false
            referencedRelation: "question_performance"
            referencedColumns: ["test_question_id"]
          },
          {
            foreignKeyName: "manual_grading_queue_test_question_id_fkey"
            columns: ["test_question_id"]
            isOneToOne: false
            referencedRelation: "test_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      material_chunks: {
        Row: {
          chunk_index: number
          content: string
          content_tsv: unknown
          created_at: string
          embedding: string | null
          embedding_model: string | null
          id: string
          material_id: string
          metadata: NonNullable<Json>
          page_from: number | null
          page_to: number | null
          section_heading: string | null
          token_count: number | null
        }
        ComputedFields: never
        Insert: {
          chunk_index: number
          content: string
          content_tsv?: never
          created_at?: string
          embedding?: string | null
          embedding_model?: string | null
          id?: string
          material_id: string
          metadata?: NonNullable<Json>
          page_from?: number | null
          page_to?: number | null
          section_heading?: string | null
          token_count?: number | null
        }
        Update: {
          chunk_index?: number
          content?: string
          content_tsv?: never
          created_at?: string
          embedding?: string | null
          embedding_model?: string | null
          id?: string
          material_id?: string
          metadata?: NonNullable<Json>
          page_from?: number | null
          page_to?: number | null
          section_heading?: string | null
          token_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "material_chunks_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materials"
            referencedColumns: ["id"]
          },
        ]
      }
      materials: {
        Row: {
          checksum_sha256: string | null
          chunk_count: number
          course_id: string | null
          created_at: string
          description: string | null
          error_message: string | null
          folder_id: string | null
          id: string
          institution_id: string | null
          language: string | null
          mime_type: string | null
          owner_id: string
          page_count: number | null
          size_bytes: number | null
          source_type: string
          source_url: string | null
          status: Database["public"]["Enums"]["ingest_status"]
          storage_bucket: string
          storage_path: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          checksum_sha256?: string | null
          chunk_count?: number
          course_id?: string | null
          created_at?: string
          description?: string | null
          error_message?: string | null
          folder_id?: string | null
          id?: string
          institution_id?: string | null
          language?: string | null
          mime_type?: string | null
          owner_id: string
          page_count?: number | null
          size_bytes?: number | null
          source_type?: string
          source_url?: string | null
          status?: Database["public"]["Enums"]["ingest_status"]
          storage_bucket?: string
          storage_path?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          checksum_sha256?: string | null
          chunk_count?: number
          course_id?: string | null
          created_at?: string
          description?: string | null
          error_message?: string | null
          folder_id?: string | null
          id?: string
          institution_id?: string | null
          language?: string | null
          mime_type?: string | null
          owner_id?: string
          page_count?: number | null
          size_bytes?: number | null
          source_type?: string
          source_url?: string | null
          status?: Database["public"]["Enums"]["ingest_status"]
          storage_bucket?: string
          storage_path?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "materials_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "materials_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "folders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "materials_institution_id_fkey"
            columns: ["institution_id"]
            isOneToOne: false
            referencedRelation: "institutions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "materials_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      mesh_devices: {
        Row: {
          app_version: string | null
          ble_role: string
          created_at: string
          device_uuid: string
          id: string
          institution_id: string | null
          last_seen_at: string | null
          model: string | null
          os_version: string | null
          platform: string | null
          student_id: string | null
        }
        ComputedFields: never
        Insert: {
          app_version?: string | null
          ble_role?: string
          created_at?: string
          device_uuid: string
          id?: string
          institution_id?: string | null
          last_seen_at?: string | null
          model?: string | null
          os_version?: string | null
          platform?: string | null
          student_id?: string | null
        }
        Update: {
          app_version?: string | null
          ble_role?: string
          created_at?: string
          device_uuid?: string
          id?: string
          institution_id?: string | null
          last_seen_at?: string | null
          model?: string | null
          os_version?: string | null
          platform?: string | null
          student_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "mesh_devices_institution_id_fkey"
            columns: ["institution_id"]
            isOneToOne: false
            referencedRelation: "institutions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mesh_devices_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      mesh_link_metrics: {
        Row: {
          ack_success_pct: number | null
          batch_id: string | null
          from_device_id: string | null
          id: string
          latency_ms: number | null
          packet_loss_pct: number | null
          rssi_dbm: number | null
          samples: number | null
          to_device_id: string | null
          window_end: string | null
          window_start: string | null
        }
        ComputedFields: never
        Insert: {
          ack_success_pct?: number | null
          batch_id?: string | null
          from_device_id?: string | null
          id?: string
          latency_ms?: number | null
          packet_loss_pct?: number | null
          rssi_dbm?: number | null
          samples?: number | null
          to_device_id?: string | null
          window_end?: string | null
          window_start?: string | null
        }
        Update: {
          ack_success_pct?: number | null
          batch_id?: string | null
          from_device_id?: string | null
          id?: string
          latency_ms?: number | null
          packet_loss_pct?: number | null
          rssi_dbm?: number | null
          samples?: number | null
          to_device_id?: string | null
          window_end?: string | null
          window_start?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "mesh_link_metrics_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "mesh_batch_reconciliation"
            referencedColumns: ["batch_id"]
          },
          {
            foreignKeyName: "mesh_link_metrics_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "mesh_sync_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mesh_link_metrics_from_device_id_fkey"
            columns: ["from_device_id"]
            isOneToOne: false
            referencedRelation: "mesh_devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mesh_link_metrics_to_device_id_fkey"
            columns: ["to_device_id"]
            isOneToOne: false
            referencedRelation: "mesh_devices"
            referencedColumns: ["id"]
          },
        ]
      }
      mesh_node_snapshots: {
        Row: {
          backup_next_hop: string | null
          batch_id: string | null
          battery_pct: number | null
          device_id: string | null
          hop_count: number | null
          id: string
          neighbor_count: number | null
          pending_packets: number | null
          primary_next_hop: string | null
          queue_depth: number | null
          recorded_at: string
          route_changes: number
          route_cost: number | null
        }
        ComputedFields: never
        Insert: {
          backup_next_hop?: string | null
          batch_id?: string | null
          battery_pct?: number | null
          device_id?: string | null
          hop_count?: number | null
          id?: string
          neighbor_count?: number | null
          pending_packets?: number | null
          primary_next_hop?: string | null
          queue_depth?: number | null
          recorded_at: string
          route_changes?: number
          route_cost?: number | null
        }
        Update: {
          backup_next_hop?: string | null
          batch_id?: string | null
          battery_pct?: number | null
          device_id?: string | null
          hop_count?: number | null
          id?: string
          neighbor_count?: number | null
          pending_packets?: number | null
          primary_next_hop?: string | null
          queue_depth?: number | null
          recorded_at?: string
          route_changes?: number
          route_cost?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "mesh_node_snapshots_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "mesh_batch_reconciliation"
            referencedColumns: ["batch_id"]
          },
          {
            foreignKeyName: "mesh_node_snapshots_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "mesh_sync_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mesh_node_snapshots_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "mesh_devices"
            referencedColumns: ["id"]
          },
        ]
      }
      mesh_packets: {
        Row: {
          attempt_id: string | null
          auth_verified: boolean
          batch_id: string
          device_timestamp: string | null
          exam_id: string | null
          hop_count: number | null
          id: string
          ingest_note: string | null
          ingest_status: Database["public"]["Enums"]["packet_ingest_status"]
          ingested_at: string | null
          origin_device_id: string | null
          packet_id: string
          packet_type: string
          payload: NonNullable<Json>
          payload_ciphertext: string | null
          question_ref: string | null
          relay_path: string[]
          seq: number | null
          server_received_at: string | null
          student_ref: string | null
          ttl_remaining: number | null
        }
        ComputedFields: never
        Insert: {
          attempt_id?: string | null
          auth_verified?: boolean
          batch_id: string
          device_timestamp?: string | null
          exam_id?: string | null
          hop_count?: number | null
          id?: string
          ingest_note?: string | null
          ingest_status?: Database["public"]["Enums"]["packet_ingest_status"]
          ingested_at?: string | null
          origin_device_id?: string | null
          packet_id: string
          packet_type: string
          payload?: NonNullable<Json>
          payload_ciphertext?: string | null
          question_ref?: string | null
          relay_path?: string[]
          seq?: number | null
          server_received_at?: string | null
          student_ref?: string | null
          ttl_remaining?: number | null
        }
        Update: {
          attempt_id?: string | null
          auth_verified?: boolean
          batch_id?: string
          device_timestamp?: string | null
          exam_id?: string | null
          hop_count?: number | null
          id?: string
          ingest_note?: string | null
          ingest_status?: Database["public"]["Enums"]["packet_ingest_status"]
          ingested_at?: string | null
          origin_device_id?: string | null
          packet_id?: string
          packet_type?: string
          payload?: NonNullable<Json>
          payload_ciphertext?: string | null
          question_ref?: string | null
          relay_path?: string[]
          seq?: number | null
          server_received_at?: string | null
          student_ref?: string | null
          ttl_remaining?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "mesh_packets_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mesh_packets_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "invigilator_monitor"
            referencedColumns: ["attempt_id"]
          },
          {
            foreignKeyName: "mesh_packets_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "student_progress"
            referencedColumns: ["attempt_id"]
          },
          {
            foreignKeyName: "mesh_packets_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "mesh_batch_reconciliation"
            referencedColumns: ["batch_id"]
          },
          {
            foreignKeyName: "mesh_packets_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "mesh_sync_batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mesh_packets_origin_device_id_fkey"
            columns: ["origin_device_id"]
            isOneToOne: false
            referencedRelation: "mesh_devices"
            referencedColumns: ["id"]
          },
        ]
      }
      mesh_simulation_runs: {
        Row: {
          avg_hops: number | null
          avg_latency_ms: number | null
          avg_recovery_ms: number | null
          created_at: string
          created_by: string | null
          duration_seconds: number | null
          id: string
          label: string | null
          max_hops: number | null
          max_latency_ms: number | null
          node_count: number
          packet_delivery_pct: number | null
          params: NonNullable<Json>
          raw_results: Json | null
          route_changes: number | null
          topology: string | null
        }
        ComputedFields: never
        Insert: {
          avg_hops?: number | null
          avg_latency_ms?: number | null
          avg_recovery_ms?: number | null
          created_at?: string
          created_by?: string | null
          duration_seconds?: number | null
          id?: string
          label?: string | null
          max_hops?: number | null
          max_latency_ms?: number | null
          node_count: number
          packet_delivery_pct?: number | null
          params?: NonNullable<Json>
          raw_results?: Json | null
          route_changes?: number | null
          topology?: string | null
        }
        Update: {
          avg_hops?: number | null
          avg_latency_ms?: number | null
          avg_recovery_ms?: number | null
          created_at?: string
          created_by?: string | null
          duration_seconds?: number | null
          id?: string
          label?: string | null
          max_hops?: number | null
          max_latency_ms?: number | null
          node_count?: number
          packet_delivery_pct?: number | null
          params?: NonNullable<Json>
          raw_results?: Json | null
          route_changes?: number | null
          topology?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "mesh_simulation_runs_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      mesh_sync_batches: {
        Row: {
          accepted_count: number
          batch_uuid: string
          checksum_sha256: string | null
          duplicate_count: number
          error_message: string | null
          exam_ended_at: string | null
          exam_server_node_id: string | null
          exam_started_at: string | null
          id: string
          manifest: NonNullable<Json>
          network_id: string | null
          packet_count: number
          processed_at: string | null
          processing_started_at: string | null
          rejected_count: number
          signature: string | null
          status: string
          test_id: string
          uploaded_at: string
        }
        ComputedFields: never
        Insert: {
          accepted_count?: number
          batch_uuid: string
          checksum_sha256?: string | null
          duplicate_count?: number
          error_message?: string | null
          exam_ended_at?: string | null
          exam_server_node_id?: string | null
          exam_started_at?: string | null
          id?: string
          manifest?: NonNullable<Json>
          network_id?: string | null
          packet_count?: number
          processed_at?: string | null
          processing_started_at?: string | null
          rejected_count?: number
          signature?: string | null
          status?: string
          test_id: string
          uploaded_at?: string
        }
        Update: {
          accepted_count?: number
          batch_uuid?: string
          checksum_sha256?: string | null
          duplicate_count?: number
          error_message?: string | null
          exam_ended_at?: string | null
          exam_server_node_id?: string | null
          exam_started_at?: string | null
          id?: string
          manifest?: NonNullable<Json>
          network_id?: string | null
          packet_count?: number
          processed_at?: string | null
          processing_started_at?: string | null
          rejected_count?: number
          signature?: string | null
          status?: string
          test_id?: string
          uploaded_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "mesh_sync_batches_exam_server_node_id_fkey"
            columns: ["exam_server_node_id"]
            isOneToOne: false
            referencedRelation: "exam_server_nodes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "mesh_sync_batches_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "test_analytics"
            referencedColumns: ["test_id"]
          },
          {
            foreignKeyName: "mesh_sync_batches_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "tests"
            referencedColumns: ["id"]
          },
        ]
      }
      proctor_events: {
        Row: {
          attempt_id: string
          client_seq: number | null
          details: NonNullable<Json>
          duration_ms: number | null
          id: number
          occurred_at: string
          received_at: string
          severity: Database["public"]["Enums"]["severity"]
          type: Database["public"]["Enums"]["proctor_event_type"]
        }
        ComputedFields: never
        Insert: {
          attempt_id: string
          client_seq?: number | null
          details?: NonNullable<Json>
          duration_ms?: number | null
          id?: never
          occurred_at: string
          received_at?: string
          severity?: Database["public"]["Enums"]["severity"]
          type: Database["public"]["Enums"]["proctor_event_type"]
        }
        Update: {
          attempt_id?: string
          client_seq?: number | null
          details?: NonNullable<Json>
          duration_ms?: number | null
          id?: never
          occurred_at?: string
          received_at?: string
          severity?: Database["public"]["Enums"]["severity"]
          type?: Database["public"]["Enums"]["proctor_event_type"]
        }
        Relationships: [
          {
            foreignKeyName: "proctor_events_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proctor_events_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "invigilator_monitor"
            referencedColumns: ["attempt_id"]
          },
          {
            foreignKeyName: "proctor_events_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "student_progress"
            referencedColumns: ["attempt_id"]
          },
        ]
      }
      proctor_warnings: {
        Row: {
          acknowledged_at: string | null
          attempt_id: string
          auto_submitted: boolean
          id: string
          issued_at: string
          level: number
          reason: string
          triggered_by: Database["public"]["Enums"]["proctor_event_type"] | null
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          attempt_id: string
          auto_submitted?: boolean
          id?: string
          issued_at?: string
          level: number
          reason: string
          triggered_by?:
            | Database["public"]["Enums"]["proctor_event_type"]
            | null
        }
        Update: {
          acknowledged_at?: string | null
          attempt_id?: string
          auto_submitted?: boolean
          id?: string
          issued_at?: string
          level?: number
          reason?: string
          triggered_by?:
            | Database["public"]["Enums"]["proctor_event_type"]
            | null
        }
        Relationships: [
          {
            foreignKeyName: "proctor_warnings_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proctor_warnings_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "invigilator_monitor"
            referencedColumns: ["attempt_id"]
          },
          {
            foreignKeyName: "proctor_warnings_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "student_progress"
            referencedColumns: ["attempt_id"]
          },
        ]
      }
      proctoring_profiles: {
        Row: {
          auto_submit_on_exit: boolean
          block_context_menu: boolean
          block_copy_paste: boolean
          block_text_selection: boolean
          created_at: string
          degrade_gracefully: boolean
          extra_config: NonNullable<Json>
          heartbeat_interval_sec: number
          id: string
          institution_id: string | null
          max_tab_switches: number
          missed_heartbeat_limit: number
          name: string
          owner_id: string | null
          require_camera: boolean
          require_fullscreen: boolean
          updated_at: string
          warnings_before_submit: number
        }
        ComputedFields: never
        Insert: {
          auto_submit_on_exit?: boolean
          block_context_menu?: boolean
          block_copy_paste?: boolean
          block_text_selection?: boolean
          created_at?: string
          degrade_gracefully?: boolean
          extra_config?: NonNullable<Json>
          heartbeat_interval_sec?: number
          id?: string
          institution_id?: string | null
          max_tab_switches?: number
          missed_heartbeat_limit?: number
          name: string
          owner_id?: string | null
          require_camera?: boolean
          require_fullscreen?: boolean
          updated_at?: string
          warnings_before_submit?: number
        }
        Update: {
          auto_submit_on_exit?: boolean
          block_context_menu?: boolean
          block_copy_paste?: boolean
          block_text_selection?: boolean
          created_at?: string
          degrade_gracefully?: boolean
          extra_config?: NonNullable<Json>
          heartbeat_interval_sec?: number
          id?: string
          institution_id?: string | null
          max_tab_switches?: number
          missed_heartbeat_limit?: number
          name?: string
          owner_id?: string | null
          require_camera?: boolean
          require_fullscreen?: boolean
          updated_at?: string
          warnings_before_submit?: number
        }
        Relationships: [
          {
            foreignKeyName: "proctoring_profiles_institution_id_fkey"
            columns: ["institution_id"]
            isOneToOne: false
            referencedRelation: "institutions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "proctoring_profiles_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          department: string | null
          display_name: string | null
          full_name: string | null
          id: string
          institution_id: string | null
          is_active: boolean
          locale: string
          metadata: NonNullable<Json>
          role: Database["public"]["Enums"]["user_role"]
          roll_number: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string
          department?: string | null
          display_name?: string | null
          full_name?: string | null
          id: string
          institution_id?: string | null
          is_active?: boolean
          locale?: string
          metadata?: NonNullable<Json>
          role?: Database["public"]["Enums"]["user_role"]
          roll_number?: string | null
          updated_at?: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          department?: string | null
          display_name?: string | null
          full_name?: string | null
          id?: string
          institution_id?: string | null
          is_active?: boolean
          locale?: string
          metadata?: NonNullable<Json>
          role?: Database["public"]["Enums"]["user_role"]
          roll_number?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "profiles_institution_id_fkey"
            columns: ["institution_id"]
            isOneToOne: false
            referencedRelation: "institutions"
            referencedColumns: ["id"]
          },
        ]
      }
      question_import_errors: {
        Row: {
          created_at: string
          error_code: string
          hint: string | null
          id: string
          import_id: string
          line_number: number
          message: string
          raw_line: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          error_code: string
          hint?: string | null
          id?: string
          import_id: string
          line_number: number
          message: string
          raw_line?: string | null
        }
        Update: {
          created_at?: string
          error_code?: string
          hint?: string | null
          id?: string
          import_id?: string
          line_number?: number
          message?: string
          raw_line?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "question_import_errors_import_id_fkey"
            columns: ["import_id"]
            isOneToOne: false
            referencedRelation: "question_imports"
            referencedColumns: ["id"]
          },
        ]
      }
      question_imports: {
        Row: {
          created_at: string
          failed_count: number
          filename: string | null
          folder_id: string | null
          format: Database["public"]["Enums"]["import_format"]
          id: string
          owner_id: string
          raw_text: string | null
          status: string
          succeeded_count: number
          total_records: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          failed_count?: number
          filename?: string | null
          folder_id?: string | null
          format: Database["public"]["Enums"]["import_format"]
          id?: string
          owner_id: string
          raw_text?: string | null
          status?: string
          succeeded_count?: number
          total_records?: number
          updated_at?: string
        }
        Update: {
          created_at?: string
          failed_count?: number
          filename?: string | null
          folder_id?: string | null
          format?: Database["public"]["Enums"]["import_format"]
          id?: string
          owner_id?: string
          raw_text?: string | null
          status?: string
          succeeded_count?: number
          total_records?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "question_imports_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "folders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "question_imports_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      question_keys: {
        Row: {
          accepted_answers: string[]
          case_sensitive: boolean
          correct_option_ids: string[]
          match_pairs: Json | null
          numeric_tolerance: number | null
          numeric_value: number | null
          question_id: string
          regex_pattern: string | null
          rubric: Json | null
          trim_whitespace: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accepted_answers?: string[]
          case_sensitive?: boolean
          correct_option_ids?: string[]
          match_pairs?: Json | null
          numeric_tolerance?: number | null
          numeric_value?: number | null
          question_id: string
          regex_pattern?: string | null
          rubric?: Json | null
          trim_whitespace?: boolean
          updated_at?: string
        }
        Update: {
          accepted_answers?: string[]
          case_sensitive?: boolean
          correct_option_ids?: string[]
          match_pairs?: Json | null
          numeric_tolerance?: number | null
          numeric_value?: number | null
          question_id?: string
          regex_pattern?: string | null
          rubric?: Json | null
          trim_whitespace?: boolean
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "question_keys_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: true
            referencedRelation: "question_performance"
            referencedColumns: ["question_id"]
          },
          {
            foreignKeyName: "question_keys_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: true
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
        ]
      }
      question_options: {
        Row: {
          content: string
          created_at: string
          id: string
          label: string | null
          media_url: string | null
          position: number
          question_id: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          id?: string
          label?: string | null
          media_url?: string | null
          position: number
          question_id: string
        }
        Update: {
          content?: string
          created_at?: string
          id?: string
          label?: string | null
          media_url?: string | null
          position?: number
          question_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "question_options_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "question_performance"
            referencedColumns: ["question_id"]
          },
          {
            foreignKeyName: "question_options_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
        ]
      }
      question_stats: {
        Row: {
          avg_time_ms: number | null
          discrimination: number | null
          distractor_counts: NonNullable<Json>
          facility_index: number | null
          last_computed_at: string | null
          question_id: string
          times_answered: number
          times_correct: number
          times_used: number
        }
        ComputedFields: never
        Insert: {
          avg_time_ms?: number | null
          discrimination?: number | null
          distractor_counts?: NonNullable<Json>
          facility_index?: number | null
          last_computed_at?: string | null
          question_id: string
          times_answered?: number
          times_correct?: number
          times_used?: number
        }
        Update: {
          avg_time_ms?: number | null
          discrimination?: number | null
          distractor_counts?: NonNullable<Json>
          facility_index?: number | null
          last_computed_at?: string | null
          question_id?: string
          times_answered?: number
          times_correct?: number
          times_used?: number
        }
        Relationships: [
          {
            foreignKeyName: "question_stats_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: true
            referencedRelation: "question_performance"
            referencedColumns: ["question_id"]
          },
          {
            foreignKeyName: "question_stats_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: true
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
        ]
      }
      questions: {
        Row: {
          ai_meta: NonNullable<Json>
          bloom: Database["public"]["Enums"]["bloom_level"] | null
          course_id: string | null
          created_at: string
          default_marks: number
          default_negative: number
          difficulty: Database["public"]["Enums"]["difficulty"]
          explanation: string | null
          folder_id: string | null
          generation_run_id: string | null
          grounding_chunk_ids: string[]
          id: string
          import_id: string | null
          institution_id: string | null
          is_active: boolean
          is_latest: boolean
          is_public: boolean
          material_id: string | null
          media: NonNullable<Json>
          owner_id: string
          review_status: string
          root_question_id: string | null
          search_vector: unknown
          source: Database["public"]["Enums"]["authoring_source"]
          stem: string
          stem_format: string
          subtopic: string | null
          tags: string[]
          time_estimate_sec: number | null
          topic: string | null
          type: Database["public"]["Enums"]["question_type"]
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          ai_meta?: NonNullable<Json>
          bloom?: Database["public"]["Enums"]["bloom_level"] | null
          course_id?: string | null
          created_at?: string
          default_marks?: number
          default_negative?: number
          difficulty?: Database["public"]["Enums"]["difficulty"]
          explanation?: string | null
          folder_id?: string | null
          generation_run_id?: string | null
          grounding_chunk_ids?: string[]
          id?: string
          import_id?: string | null
          institution_id?: string | null
          is_active?: boolean
          is_latest?: boolean
          is_public?: boolean
          material_id?: string | null
          media?: NonNullable<Json>
          owner_id: string
          review_status?: string
          root_question_id?: string | null
          search_vector?: never
          source?: Database["public"]["Enums"]["authoring_source"]
          stem: string
          stem_format?: string
          subtopic?: string | null
          tags?: string[]
          time_estimate_sec?: number | null
          topic?: string | null
          type: Database["public"]["Enums"]["question_type"]
          updated_at?: string
          version?: number
        }
        Update: {
          ai_meta?: NonNullable<Json>
          bloom?: Database["public"]["Enums"]["bloom_level"] | null
          course_id?: string | null
          created_at?: string
          default_marks?: number
          default_negative?: number
          difficulty?: Database["public"]["Enums"]["difficulty"]
          explanation?: string | null
          folder_id?: string | null
          generation_run_id?: string | null
          grounding_chunk_ids?: string[]
          id?: string
          import_id?: string | null
          institution_id?: string | null
          is_active?: boolean
          is_latest?: boolean
          is_public?: boolean
          material_id?: string | null
          media?: NonNullable<Json>
          owner_id?: string
          review_status?: string
          root_question_id?: string | null
          search_vector?: never
          source?: Database["public"]["Enums"]["authoring_source"]
          stem?: string
          stem_format?: string
          subtopic?: string | null
          tags?: string[]
          time_estimate_sec?: number | null
          topic?: string | null
          type?: Database["public"]["Enums"]["question_type"]
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "questions_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "questions_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "folders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "questions_generation_run_id_fkey"
            columns: ["generation_run_id"]
            isOneToOne: false
            referencedRelation: "generation_runs"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "questions_import_fk"
            columns: ["import_id"]
            isOneToOne: false
            referencedRelation: "question_imports"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "questions_institution_id_fkey"
            columns: ["institution_id"]
            isOneToOne: false
            referencedRelation: "institutions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "questions_material_id_fkey"
            columns: ["material_id"]
            isOneToOne: false
            referencedRelation: "materials"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "questions_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "questions_root_question_id_fkey"
            columns: ["root_question_id"]
            isOneToOne: false
            referencedRelation: "question_performance"
            referencedColumns: ["question_id"]
          },
          {
            foreignKeyName: "questions_root_question_id_fkey"
            columns: ["root_question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
        ]
      }
      regrade_jobs: {
        Row: {
          affected_count: number
          before_snapshot: Json | null
          completed_at: string | null
          created_at: string
          id: string
          question_id: string | null
          reason: string
          requested_by: string | null
          scope: string
          status: string
          test_id: string
        }
        ComputedFields: never
        Insert: {
          affected_count?: number
          before_snapshot?: Json | null
          completed_at?: string | null
          created_at?: string
          id?: string
          question_id?: string | null
          reason: string
          requested_by?: string | null
          scope?: string
          status?: string
          test_id: string
        }
        Update: {
          affected_count?: number
          before_snapshot?: Json | null
          completed_at?: string | null
          created_at?: string
          id?: string
          question_id?: string | null
          reason?: string
          requested_by?: string | null
          scope?: string
          status?: string
          test_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "regrade_jobs_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "question_performance"
            referencedColumns: ["question_id"]
          },
          {
            foreignKeyName: "regrade_jobs_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "regrade_jobs_requested_by_fkey"
            columns: ["requested_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "regrade_jobs_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "test_analytics"
            referencedColumns: ["test_id"]
          },
          {
            foreignKeyName: "regrade_jobs_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "tests"
            referencedColumns: ["id"]
          },
        ]
      }
      response_events: {
        Row: {
          applied: boolean
          attempt_id: string
          client_timestamp: string | null
          event_type: string
          hop_count: number | null
          id: string
          origin_device_id: string | null
          packet_id: string
          payload: NonNullable<Json>
          received_at: string
          relay_path: string[] | null
          seq: number
          test_question_id: string | null
          transport: Database["public"]["Enums"]["transport_kind"]
        }
        ComputedFields: never
        Insert: {
          applied?: boolean
          attempt_id: string
          client_timestamp?: string | null
          event_type?: string
          hop_count?: number | null
          id?: string
          origin_device_id?: string | null
          packet_id: string
          payload?: NonNullable<Json>
          received_at?: string
          relay_path?: string[] | null
          seq: number
          test_question_id?: string | null
          transport?: Database["public"]["Enums"]["transport_kind"]
        }
        Update: {
          applied?: boolean
          attempt_id?: string
          client_timestamp?: string | null
          event_type?: string
          hop_count?: number | null
          id?: string
          origin_device_id?: string | null
          packet_id?: string
          payload?: NonNullable<Json>
          received_at?: string
          relay_path?: string[] | null
          seq?: number
          test_question_id?: string | null
          transport?: Database["public"]["Enums"]["transport_kind"]
        }
        Relationships: [
          {
            foreignKeyName: "response_events_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "response_events_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "invigilator_monitor"
            referencedColumns: ["attempt_id"]
          },
          {
            foreignKeyName: "response_events_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "student_progress"
            referencedColumns: ["attempt_id"]
          },
          {
            foreignKeyName: "response_events_test_question_id_fkey"
            columns: ["test_question_id"]
            isOneToOne: false
            referencedRelation: "question_performance"
            referencedColumns: ["test_question_id"]
          },
          {
            foreignKeyName: "response_events_test_question_id_fkey"
            columns: ["test_question_id"]
            isOneToOne: false
            referencedRelation: "test_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      responses: {
        Row: {
          answer_json: Json | null
          answer_text: string | null
          arrived_via: Database["public"]["Enums"]["transport_kind"]
          attempt_id: string
          client_seq: number
          client_updated_at: string | null
          id: string
          is_answered: boolean | null
          numeric_answer: number | null
          question_id: string
          selected_option_ids: string[]
          server_updated_at: string
          sync_state: Database["public"]["Enums"]["sync_state"]
          test_question_id: string
        }
        ComputedFields: never
        Insert: {
          answer_json?: Json | null
          answer_text?: string | null
          arrived_via?: Database["public"]["Enums"]["transport_kind"]
          attempt_id: string
          client_seq?: number
          client_updated_at?: string | null
          id?: string
          is_answered?: never
          numeric_answer?: number | null
          question_id: string
          selected_option_ids?: string[]
          server_updated_at?: string
          sync_state?: Database["public"]["Enums"]["sync_state"]
          test_question_id: string
        }
        Update: {
          answer_json?: Json | null
          answer_text?: string | null
          arrived_via?: Database["public"]["Enums"]["transport_kind"]
          attempt_id?: string
          client_seq?: number
          client_updated_at?: string | null
          id?: string
          is_answered?: never
          numeric_answer?: number | null
          question_id?: string
          selected_option_ids?: string[]
          server_updated_at?: string
          sync_state?: Database["public"]["Enums"]["sync_state"]
          test_question_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "responses_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "attempts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "responses_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "invigilator_monitor"
            referencedColumns: ["attempt_id"]
          },
          {
            foreignKeyName: "responses_attempt_id_fkey"
            columns: ["attempt_id"]
            isOneToOne: false
            referencedRelation: "student_progress"
            referencedColumns: ["attempt_id"]
          },
          {
            foreignKeyName: "responses_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "question_performance"
            referencedColumns: ["question_id"]
          },
          {
            foreignKeyName: "responses_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "responses_test_question_id_fkey"
            columns: ["test_question_id"]
            isOneToOne: false
            referencedRelation: "question_performance"
            referencedColumns: ["test_question_id"]
          },
          {
            foreignKeyName: "responses_test_question_id_fkey"
            columns: ["test_question_id"]
            isOneToOne: false
            referencedRelation: "test_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      teacher_invites: {
        Row: {
          code: string
          created_at: string
          created_by: string | null
          email: string | null
          expires_at: string | null
          institution_id: string | null
          max_uses: number
          used_count: number
        }
        ComputedFields: never
        Insert: {
          code: string
          created_at?: string
          created_by?: string | null
          email?: string | null
          expires_at?: string | null
          institution_id?: string | null
          max_uses?: number
          used_count?: number
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string | null
          email?: string | null
          expires_at?: string | null
          institution_id?: string | null
          max_uses?: number
          used_count?: number
        }
        Relationships: [
          {
            foreignKeyName: "teacher_invites_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "teacher_invites_institution_id_fkey"
            columns: ["institution_id"]
            isOneToOne: false
            referencedRelation: "institutions"
            referencedColumns: ["id"]
          },
        ]
      }
      test_accommodations: {
        Row: {
          closes_at_override: string | null
          created_at: string
          created_by: string | null
          extra_attempts: number
          extra_time_seconds: number
          id: string
          note: string | null
          opens_at_override: string | null
          relax_proctoring: boolean
          skip_password: boolean
          student_id: string
          test_id: string
          time_multiplier: number
        }
        ComputedFields: never
        Insert: {
          closes_at_override?: string | null
          created_at?: string
          created_by?: string | null
          extra_attempts?: number
          extra_time_seconds?: number
          id?: string
          note?: string | null
          opens_at_override?: string | null
          relax_proctoring?: boolean
          skip_password?: boolean
          student_id: string
          test_id: string
          time_multiplier?: number
        }
        Update: {
          closes_at_override?: string | null
          created_at?: string
          created_by?: string | null
          extra_attempts?: number
          extra_time_seconds?: number
          id?: string
          note?: string | null
          opens_at_override?: string | null
          relax_proctoring?: boolean
          skip_password?: boolean
          student_id?: string
          test_id?: string
          time_multiplier?: number
        }
        Relationships: [
          {
            foreignKeyName: "test_accommodations_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "test_accommodations_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "test_accommodations_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "test_analytics"
            referencedColumns: ["test_id"]
          },
          {
            foreignKeyName: "test_accommodations_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "tests"
            referencedColumns: ["id"]
          },
        ]
      }
      test_audiences: {
        Row: {
          section_id: string
          test_id: string
        }
        ComputedFields: never
        Insert: {
          section_id: string
          test_id: string
        }
        Update: {
          section_id?: string
          test_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "test_audiences_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "class_sections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "test_audiences_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "test_analytics"
            referencedColumns: ["test_id"]
          },
          {
            foreignKeyName: "test_audiences_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "tests"
            referencedColumns: ["id"]
          },
        ]
      }
      test_participants: {
        Row: {
          invited_at: string
          student_id: string
          test_id: string
        }
        ComputedFields: never
        Insert: {
          invited_at?: string
          student_id: string
          test_id: string
        }
        Update: {
          invited_at?: string
          student_id?: string
          test_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "test_participants_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "test_participants_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "test_analytics"
            referencedColumns: ["test_id"]
          },
          {
            foreignKeyName: "test_participants_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "tests"
            referencedColumns: ["id"]
          },
        ]
      }
      test_questions: {
        Row: {
          created_at: string
          id: string
          is_required: boolean
          marks: number
          negative_marks: number
          position: number
          question_id: string
          section_id: string | null
          test_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          is_required?: boolean
          marks?: number
          negative_marks?: number
          position: number
          question_id: string
          section_id?: string | null
          test_id: string
        }
        Update: {
          created_at?: string
          id?: string
          is_required?: boolean
          marks?: number
          negative_marks?: number
          position?: number
          question_id?: string
          section_id?: string | null
          test_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "test_questions_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "question_performance"
            referencedColumns: ["question_id"]
          },
          {
            foreignKeyName: "test_questions_question_id_fkey"
            columns: ["question_id"]
            isOneToOne: false
            referencedRelation: "questions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "test_questions_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "test_sections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "test_questions_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "test_analytics"
            referencedColumns: ["test_id"]
          },
          {
            foreignKeyName: "test_questions_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "tests"
            referencedColumns: ["id"]
          },
        ]
      }
      test_sections: {
        Row: {
          duration_seconds: number | null
          id: string
          instructions: string | null
          pick_count: number | null
          position: number
          test_id: string
          title: string
        }
        ComputedFields: never
        Insert: {
          duration_seconds?: number | null
          id?: string
          instructions?: string | null
          pick_count?: number | null
          position: number
          test_id: string
          title: string
        }
        Update: {
          duration_seconds?: number | null
          id?: string
          instructions?: string | null
          pick_count?: number | null
          position?: number
          test_id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "test_sections_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "test_analytics"
            referencedColumns: ["test_id"]
          },
          {
            foreignKeyName: "test_sections_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "tests"
            referencedColumns: ["id"]
          },
        ]
      }
      tests: {
        Row: {
          access_scope: string
          allow_free_navigation: boolean
          allow_mark_for_review: boolean
          closes_at: string | null
          course_id: string | null
          created_at: string
          delivery_mode: Database["public"]["Enums"]["delivery_mode"]
          description: string | null
          duration_seconds: number | null
          folder_id: string | null
          id: string
          institution_id: string | null
          instructions: string | null
          late_entry_cutoff_sec: number
          max_attempts: number
          negative_marking: boolean
          opens_at: string | null
          owner_id: string
          passing_marks: number | null
          password_hash: string | null
          proctoring_profile_id: string | null
          published_at: string | null
          questions_per_page: number
          require_password: boolean
          results_visibility: Database["public"]["Enums"]["results_visibility"]
          show_correct_answers: boolean
          show_explanations: boolean
          show_palette: boolean
          shuffle_options: boolean
          shuffle_questions: boolean
          status: Database["public"]["Enums"]["test_status"]
          submit_grace_sec: number
          title: string
          total_marks: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          access_scope?: string
          allow_free_navigation?: boolean
          allow_mark_for_review?: boolean
          closes_at?: string | null
          course_id?: string | null
          created_at?: string
          delivery_mode?: Database["public"]["Enums"]["delivery_mode"]
          description?: string | null
          duration_seconds?: number | null
          folder_id?: string | null
          id?: string
          institution_id?: string | null
          instructions?: string | null
          late_entry_cutoff_sec?: number
          max_attempts?: number
          negative_marking?: boolean
          opens_at?: string | null
          owner_id: string
          passing_marks?: number | null
          password_hash?: string | null
          proctoring_profile_id?: string | null
          published_at?: string | null
          questions_per_page?: number
          require_password?: boolean
          results_visibility?: Database["public"]["Enums"]["results_visibility"]
          show_correct_answers?: boolean
          show_explanations?: boolean
          show_palette?: boolean
          shuffle_options?: boolean
          shuffle_questions?: boolean
          status?: Database["public"]["Enums"]["test_status"]
          submit_grace_sec?: number
          title: string
          total_marks?: number
          updated_at?: string
        }
        Update: {
          access_scope?: string
          allow_free_navigation?: boolean
          allow_mark_for_review?: boolean
          closes_at?: string | null
          course_id?: string | null
          created_at?: string
          delivery_mode?: Database["public"]["Enums"]["delivery_mode"]
          description?: string | null
          duration_seconds?: number | null
          folder_id?: string | null
          id?: string
          institution_id?: string | null
          instructions?: string | null
          late_entry_cutoff_sec?: number
          max_attempts?: number
          negative_marking?: boolean
          opens_at?: string | null
          owner_id?: string
          passing_marks?: number | null
          password_hash?: string | null
          proctoring_profile_id?: string | null
          published_at?: string | null
          questions_per_page?: number
          require_password?: boolean
          results_visibility?: Database["public"]["Enums"]["results_visibility"]
          show_correct_answers?: boolean
          show_explanations?: boolean
          show_palette?: boolean
          shuffle_options?: boolean
          shuffle_questions?: boolean
          status?: Database["public"]["Enums"]["test_status"]
          submit_grace_sec?: number
          title?: string
          total_marks?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "tests_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tests_folder_id_fkey"
            columns: ["folder_id"]
            isOneToOne: false
            referencedRelation: "folders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tests_institution_id_fkey"
            columns: ["institution_id"]
            isOneToOne: false
            referencedRelation: "institutions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tests_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tests_proctoring_profile_id_fkey"
            columns: ["proctoring_profile_id"]
            isOneToOne: false
            referencedRelation: "proctoring_profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      folder_paths: {
        Row: {
          depth: number | null
          id: string | null
          name: string | null
          owner_id: string | null
          parent_id: string | null
          path: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      invigilator_monitor: {
        Row: {
          answered_count: number | null
          attempt_id: string | null
          full_name: string | null
          fullscreen_exits: number | null
          is_alive: boolean | null
          last_received_at: string | null
          missed_count: number | null
          risk: Database["public"]["Enums"]["risk_level"] | null
          roll_number: string | null
          seconds_remaining: number | null
          server_deadline_at: string | null
          server_started_at: string | null
          status: Database["public"]["Enums"]["attempt_status"] | null
          student_id: string | null
          tab_switches: number | null
          test_id: string | null
          warnings_issued: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "attempts_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attempts_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "test_analytics"
            referencedColumns: ["test_id"]
          },
          {
            foreignKeyName: "attempts_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "tests"
            referencedColumns: ["id"]
          },
        ]
      }
      live_leaderboard: {
        Row: {
          answered_count: number | null
          best_streak: number | null
          correct_count: number | null
          display_name: string | null
          participant_id: string | null
          position: number | null
          score: number | null
          session_id: string | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "live_participants_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "live_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "live_participants_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      live_question_stats: {
        Row: {
          answers_received: number | null
          avg_response_ms: number | null
          correct_count: number | null
          option_distribution: Json | null
          session_id: string | null
          test_question_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "live_answers_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "live_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "live_answers_test_question_id_fkey"
            columns: ["test_question_id"]
            isOneToOne: false
            referencedRelation: "question_performance"
            referencedColumns: ["test_question_id"]
          },
          {
            foreignKeyName: "live_answers_test_question_id_fkey"
            columns: ["test_question_id"]
            isOneToOne: false
            referencedRelation: "test_questions"
            referencedColumns: ["id"]
          },
        ]
      }
      mesh_batch_reconciliation: {
        Row: {
          accepted: number | null
          attempts_touched: number | null
          batch_id: string | null
          duplicates: number | null
          first_packet_at: string | null
          last_packet_at: string | null
          packet_count: number | null
          rejected: number | null
          status: string | null
          test_id: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "mesh_sync_batches_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "test_analytics"
            referencedColumns: ["test_id"]
          },
          {
            foreignKeyName: "mesh_sync_batches_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "tests"
            referencedColumns: ["id"]
          },
        ]
      }
      question_performance: {
        Row: {
          avg_marks: number | null
          bloom: Database["public"]["Enums"]["bloom_level"] | null
          correct_count: number | null
          difficulty: Database["public"]["Enums"]["difficulty"] | null
          facility_index: number | null
          graded_count: number | null
          marks: number | null
          position: number | null
          question_id: string | null
          stem: string | null
          test_id: string | null
          test_question_id: string | null
          topic: string | null
          type: Database["public"]["Enums"]["question_type"] | null
          unattempted: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "test_questions_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "test_analytics"
            referencedColumns: ["test_id"]
          },
          {
            foreignKeyName: "test_questions_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "tests"
            referencedColumns: ["id"]
          },
        ]
      }
      student_progress: {
        Row: {
          attempt_id: string | null
          course_id: string | null
          grading_status: Database["public"]["Enums"]["grading_status"] | null
          max_score: number | null
          percentage: number | null
          score: number | null
          status: Database["public"]["Enums"]["attempt_status"] | null
          student_id: string | null
          submitted_at: string | null
          test_id: string | null
          title: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "attempts_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attempts_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "test_analytics"
            referencedColumns: ["test_id"]
          },
          {
            foreignKeyName: "attempts_test_id_fkey"
            columns: ["test_id"]
            isOneToOne: false
            referencedRelation: "tests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tests_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      student_topic_mastery: {
        Row: {
          correct: number | null
          last_assessed_at: string | null
          mastery_pct: number | null
          student_id: string | null
          topic: string | null
          total: number | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "attempts_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      test_analytics: {
        Row: {
          avg_percentage: number | null
          avg_seconds: number | null
          flagged: number | null
          highest: number | null
          in_progress: number | null
          lowest: number | null
          owner_id: string | null
          passed: number | null
          submissions: number | null
          test_id: string | null
          title: string | null
        }
        ComputedFields: never
        Relationships: [
          {
            foreignKeyName: "tests_owner_id_fkey"
            columns: ["owner_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      acknowledge_warning: {
        Args: { p_warning_id: string }
        Returns: undefined
      }
      add_questions_to_test: {
        Args: {
          p_question_ids: string[]
          p_section_id?: string
          p_test_id: string
        }
        Returns: number
      }
      archive_question: { Args: { p_question_id: string }; Returns: undefined }
      arrays_equal_unordered: {
        Args: { a: string[]; b: string[] }
        Returns: boolean
      }
      can_edit_course: { Args: { p_course_id: string }; Returns: boolean }
      can_see_results: { Args: { p_attempt_id: string }; Returns: boolean }
      can_take_test: { Args: { p_test_id: string }; Returns: boolean }
      check_teacher_invite: {
        Args: { p_code: string; p_email?: string }
        Returns: boolean
      }
      claim_ingestion_job: {
        Args: { p_stale_after?: string; p_worker_id: string }
        Returns: {
          attempt: number
          job_id: string
          material_id: string
          mime_type: string
          owner_id: string
          size_bytes: number
          source_type: string
          storage_bucket: string
          storage_path: string
          title: string
        }[]
      }
      commit_question_import: {
        Args: {
          p_errors: Json
          p_filename: string
          p_folder_id: string
          p_format: Database["public"]["Enums"]["import_format"]
          p_questions: Json
          p_raw_text: string
        }
        Returns: Json
      }
      correct_answer_key: {
        Args: {
          p_key: Json
          p_reason?: string
          p_test_id: string
          p_test_question_id: string
        }
        Returns: Json
      }
      create_teacher_invite: {
        Args: { p_email?: string; p_expires_days?: number; p_max_uses?: number }
        Returns: string
      }
      current_role_of: {
        Args: Record<PropertyKey, never>
        Returns: Database["public"]["Enums"]["user_role"]
      }
      effective_test_window: {
        Args: { p_student_id: string; p_test_id: string }
        Returns: {
          closes_at: string
          duration_seconds: number
          extra_attempts: number
          opens_at: string
          skip_password: boolean
        }[]
      }
      generate_room_code: { Args: Record<PropertyKey, never>; Returns: string }
      get_attempt_paper: { Args: { p_attempt_id: string }; Returns: Json }
      get_attempt_result: { Args: { p_attempt_id: string }; Returns: Json }
      get_test_preflight: { Args: { p_test_id: string }; Returns: Json }
      grade_attempt: { Args: { p_attempt_id: string }; Returns: undefined }
      grade_response_manual: {
        Args: {
          p_attempt_id: string
          p_feedback?: string
          p_marks: number
          p_test_question_id: string
        }
        Returns: Json
      }
      grading_workspace: { Args: { p_test_id: string }; Returns: Json }
      ingest_mesh_packet: {
        Args: {
          p_attempt_id: string
          p_auth_verified?: boolean
          p_batch_id: string
          p_device_ts?: string
          p_hop_count?: number
          p_origin_device?: string
          p_packet_id: string
          p_packet_type: string
          p_payload: Json
          p_question_ref: string
          p_received_at?: string
          p_seq: number
        }
        Returns: Database["public"]["Enums"]["packet_ingest_status"]
      }
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean }
      is_enrolled: { Args: { p_section_id: string }; Returns: boolean }
      is_teacher: { Args: Record<PropertyKey, never>; Returns: boolean }
      issue_warning: {
        Args: { p_attempt_id: string; p_reason: string }
        Returns: undefined
      }
      join_section: { Args: { p_code: string }; Returns: Json }
      list_my_tests: { Args: Record<PropertyKey, never>; Returns: Json }
      log_proctor_events: {
        Args: { p_attempt_id: string; p_events: Json }
        Returns: Json
      }
      match_chunks: {
        Args: {
          p_match_count?: number
          p_material_ids?: string[]
          p_min_similarity?: number
          p_query_embedding: string
        }
        Returns: {
          chunk_id: string
          content: string
          material_id: string
          page_from: number
          page_to: number
          section_heading: string
          similarity: number
        }[]
      }
      match_chunks_hybrid: {
        Args: {
          p_candidates?: number
          p_match_count?: number
          p_material_ids?: string[]
          p_query_embedding: string
          p_query_text: string
          p_rrf_k?: number
        }
        Returns: {
          chunk_id: string
          chunk_index: number
          content: string
          dense_rank: number
          keyword_rank: number
          material_id: string
          material_title: string
          page_from: number
          page_to: number
          rrf_score: number
          section_heading: string
          similarity: number
        }[]
      }
      my_institution: { Args: Record<PropertyKey, never>; Returns: string }
      normalize_answer: {
        Args: { p_case_sensitive: boolean; p_trim: boolean; t: string }
        Returns: string
      }
      owns_attempt: { Args: { p_attempt_id: string }; Returns: boolean }
      owns_test: { Args: { p_test_id: string }; Returns: boolean }
      publish_test: { Args: { p_test_id: string }; Returns: Json }
      question_discrimination: {
        Args: { p_test_id: string }
        Returns: {
          discrimination: number
          test_question_id: string
        }[]
      }
      record_heartbeat: {
        Args: { p_attempt_id: string; p_seq?: number }
        Returns: Json
      }
      regrade_test: {
        Args: { p_question_id?: string; p_reason: string; p_test_id: string }
        Returns: Json
      }
      remove_test_questions: {
        Args: { p_ids: string[]; p_test_id: string }
        Returns: undefined
      }
      reorder_test_questions: {
        Args: { p_items: Json; p_test_id: string }
        Returns: undefined
      }
      reorder_test_sections: {
        Args: { p_section_ids: string[]; p_test_id: string }
        Returns: undefined
      }
      retry_material_ingestion: {
        Args: { p_material_id: string }
        Returns: undefined
      }
      save_generated_question: {
        Args: {
          p_ai_meta?: Json
          p_chunk_ids: string[]
          p_draft: Json
          p_material_id: string
          p_needs_review: boolean
          p_run_id: string
        }
        Returns: string
      }
      save_question: {
        Args: { p_draft: Json; p_question_id?: string }
        Returns: Json
      }
      save_response: {
        Args: {
          p_answer_json?: Json
          p_answer_text?: string
          p_attempt_id: string
          p_client_seq?: number
          p_numeric_answer?: number
          p_packet_id?: string
          p_palette_state?: Database["public"]["Enums"]["palette_state"]
          p_selected_options?: string[]
          p_test_question_id: string
        }
        Returns: {
          answer_json: Json | null
          answer_text: string | null
          arrived_via: Database["public"]["Enums"]["transport_kind"]
          attempt_id: string
          client_seq: number
          client_updated_at: string | null
          id: string
          is_answered: boolean | null
          numeric_answer: number | null
          question_id: string
          selected_option_ids: string[]
          server_updated_at: string
          sync_state: Database["public"]["Enums"]["sync_state"]
          test_question_id: string
        }
        SetofOptions: {
          from: "*"
          to: "responses"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      set_test_password: {
        Args: { p_password: string; p_test_id: string }
        Returns: undefined
      }
      start_attempt: {
        Args: {
          p_device_id?: string
          p_password?: string
          p_preview?: boolean
          p_test_id: string
        }
        Returns: {
          attempt_number: number
          created_at: string
          delivery_mode: Database["public"]["Enums"]["delivery_mode"]
          device_id: string | null
          graded_at: string | null
          grading_status: Database["public"]["Enums"]["grading_status"]
          id: string
          integrity_risk: Database["public"]["Enums"]["risk_level"]
          ip_address: unknown
          is_preview: boolean
          last_seen_at: string
          max_score: number | null
          option_order: NonNullable<Json>
          percentage: number | null
          question_order: string[]
          score: number | null
          server_deadline_at: string | null
          server_started_at: string
          status: Database["public"]["Enums"]["attempt_status"]
          student_id: string
          submitted_at: string | null
          test_id: string
          time_spent_seconds: number
          updated_at: string
          user_agent: string | null
        }
        SetofOptions: {
          from: "*"
          to: "attempts"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      submit_attempt: {
        Args: { p_attempt_id: string; p_auto?: boolean }
        Returns: {
          attempt_number: number
          created_at: string
          delivery_mode: Database["public"]["Enums"]["delivery_mode"]
          device_id: string | null
          graded_at: string | null
          grading_status: Database["public"]["Enums"]["grading_status"]
          id: string
          integrity_risk: Database["public"]["Enums"]["risk_level"]
          ip_address: unknown
          is_preview: boolean
          last_seen_at: string
          max_score: number | null
          option_order: NonNullable<Json>
          percentage: number | null
          question_order: string[]
          score: number | null
          server_deadline_at: string | null
          server_started_at: string
          status: Database["public"]["Enums"]["attempt_status"]
          student_id: string
          submitted_at: string | null
          test_id: string
          time_spent_seconds: number
          updated_at: string
          user_agent: string | null
        }
        SetofOptions: {
          from: "*"
          to: "attempts"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      teaches_attempt: { Args: { p_attempt_id: string }; Returns: boolean }
      test_gradebook: { Args: { p_test_id: string }; Returns: Json }
      test_monitor: { Args: { p_test_id: string }; Returns: Json }
      test_publish_problems: { Args: { p_test_id: string }; Returns: Json }
      test_score_distribution: {
        Args: { p_test_id: string }
        Returns: {
          bucket: number
          students: number
        }[]
      }
      unpublish_test: { Args: { p_test_id: string }; Returns: undefined }
      update_ingestion_job: {
        Args: {
          p_chunk_count?: number
          p_error?: string
          p_job_id: string
          p_page_count?: number
          p_retryable?: boolean
          p_status: Database["public"]["Enums"]["ingest_status"]
        }
        Returns: Database["public"]["Enums"]["ingest_status"]
      }
    }
    Enums: {
      attempt_status:
        | "not_started"
        | "in_progress"
        | "submitted"
        | "auto_submitted"
        | "abandoned"
        | "voided"
      authoring_source: "manual" | "ai_generated" | "imported"
      bloom_level:
        | "remember"
        | "understand"
        | "apply"
        | "analyze"
        | "evaluate"
        | "create"
      delivery_mode: "online" | "offline_mesh" | "live_session" | "practice"
      difficulty: "easy" | "medium" | "hard"
      grading_status:
        | "pending"
        | "auto_graded"
        | "needs_manual"
        | "manually_graded"
        | "regraded"
      import_format: "aiken" | "gift" | "csv"
      ingest_status:
        | "queued"
        | "extracting"
        | "chunking"
        | "embedding"
        | "ready"
        | "failed"
      live_session_status:
        | "lobby"
        | "question_open"
        | "question_closed"
        | "paused"
        | "ended"
      packet_ingest_status:
        | "accepted"
        | "duplicate"
        | "superseded"
        | "rejected_auth"
        | "rejected_stale"
        | "rejected_unknown_attempt"
        | "rejected_malformed"
      palette_state:
        | "not_visited"
        | "not_answered"
        | "answered"
        | "marked"
        | "answered_and_marked"
      proctor_event_type:
        | "fullscreen_enter"
        | "fullscreen_exit"
        | "tab_blur"
        | "tab_focus"
        | "visibility_hidden"
        | "visibility_visible"
        | "copy_attempt"
        | "paste_attempt"
        | "context_menu"
        | "devtools_suspected"
        | "resize_suspicious"
        | "heartbeat_missed"
        | "heartbeat_resumed"
        | "network_lost"
        | "network_restored"
        | "warning_issued"
        | "forced_submit"
        | "unsupported_environment"
      question_type:
        | "mcq_single"
        | "mcq_multi"
        | "true_false"
        | "fill_blank"
        | "numeric"
        | "short_answer"
        | "long_answer"
        | "match"
        | "coding"
      results_visibility: "immediate" | "after_close" | "manual" | "never"
      risk_level: "none" | "low" | "medium" | "high"
      severity: "info" | "warning" | "critical"
      sync_state: "local_only" | "pending" | "forwarded" | "server_acknowledged"
      test_status: "draft" | "published" | "archived"
      transport_kind: "http" | "websocket" | "ble_mesh" | "manual_import"
      user_role: "student" | "teacher" | "admin"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      attempt_status: [
        "not_started",
        "in_progress",
        "submitted",
        "auto_submitted",
        "abandoned",
        "voided",
      ],
      authoring_source: ["manual", "ai_generated", "imported"],
      bloom_level: [
        "remember",
        "understand",
        "apply",
        "analyze",
        "evaluate",
        "create",
      ],
      delivery_mode: ["online", "offline_mesh", "live_session", "practice"],
      difficulty: ["easy", "medium", "hard"],
      grading_status: [
        "pending",
        "auto_graded",
        "needs_manual",
        "manually_graded",
        "regraded",
      ],
      import_format: ["aiken", "gift", "csv"],
      ingest_status: [
        "queued",
        "extracting",
        "chunking",
        "embedding",
        "ready",
        "failed",
      ],
      live_session_status: [
        "lobby",
        "question_open",
        "question_closed",
        "paused",
        "ended",
      ],
      packet_ingest_status: [
        "accepted",
        "duplicate",
        "superseded",
        "rejected_auth",
        "rejected_stale",
        "rejected_unknown_attempt",
        "rejected_malformed",
      ],
      palette_state: [
        "not_visited",
        "not_answered",
        "answered",
        "marked",
        "answered_and_marked",
      ],
      proctor_event_type: [
        "fullscreen_enter",
        "fullscreen_exit",
        "tab_blur",
        "tab_focus",
        "visibility_hidden",
        "visibility_visible",
        "copy_attempt",
        "paste_attempt",
        "context_menu",
        "devtools_suspected",
        "resize_suspicious",
        "heartbeat_missed",
        "heartbeat_resumed",
        "network_lost",
        "network_restored",
        "warning_issued",
        "forced_submit",
        "unsupported_environment",
      ],
      question_type: [
        "mcq_single",
        "mcq_multi",
        "true_false",
        "fill_blank",
        "numeric",
        "short_answer",
        "long_answer",
        "match",
        "coding",
      ],
      results_visibility: ["immediate", "after_close", "manual", "never"],
      risk_level: ["none", "low", "medium", "high"],
      severity: ["info", "warning", "critical"],
      sync_state: ["local_only", "pending", "forwarded", "server_acknowledged"],
      test_status: ["draft", "published", "archived"],
      transport_kind: ["http", "websocket", "ble_mesh", "manual_import"],
      user_role: ["student", "teacher", "admin"],
    },
  },
} as const
