// lib/new-logos/study-store-supabase.ts — a study's consent and events over the existing Supabase project (server
// only): nl_study_participants (one row per person and study) and nl_study_events (what kind of action, when, how
// long; never content). Every query is scoped to the person; a database without the tables raises NlSetupError, and
// the study then simply is not running there.

import 'server-only';
import { supabaseAdmin } from '@/lib/supabase';
import { missingTable } from './store-supabase';
import { NlSetupError } from './store';
import { CONDITIONS, type Condition, type Participant } from './study';
import type { StudyStore } from './study-store';

function check(error: { code?: string; message?: string } | null, what: string) {
  if (!error) return;
  if (missingTable(error)) throw new NlSetupError();
  throw new Error(`${what}: ${error.message ?? error.code ?? 'database error'}`);
}

export function supabaseStudyStore(): StudyStore {
  const db = () => supabaseAdmin();
  return {
    async participant(userId, study) {
      const { data, error } = await db().from('nl_study_participants').select('study, condition, consent_version, consented_at, withdrawn_at').eq('user_id', userId).eq('study', study).maybeSingle();
      check(error, 'nl_study_participants select');
      if (!data) return null;
      const r = data as { study: string; condition: string; consent_version: number; consented_at: number; withdrawn_at: number | null };
      if (!(CONDITIONS as readonly string[]).includes(r.condition)) return null;
      return { study: r.study, condition: r.condition as Condition, consentVersion: Number(r.consent_version) || 0, consentedAt: Number(r.consented_at) || 0, withdrawnAt: r.withdrawn_at == null ? null : Number(r.withdrawn_at) };
    },
    async setParticipant(userId, p: Participant) {
      const { error } = await db()
        .from('nl_study_participants')
        .upsert({ user_id: userId, study: p.study, condition: p.condition, consent_version: p.consentVersion, consented_at: p.consentedAt, withdrawn_at: p.withdrawnAt }, { onConflict: 'user_id,study' });
      check(error, 'nl_study_participants upsert');
    },
    async addEvents(userId, study, condition, events) {
      if (!events.length) return;
      const rows = events.map((e) => ({ user_id: userId, study, condition, kind: e.kind, at: e.at, data: { ...(e.command ? { command: e.command } : {}), ...(e.task ? { task: e.task } : {}), ...(e.ms !== undefined ? { ms: e.ms } : {}), ...(e.n !== undefined ? { n: e.n } : {}) } }));
      const { error } = await db().from('nl_study_events').insert(rows);
      check(error, 'nl_study_events insert');
    },
    async countSince(userId, study, since) {
      const { count, error } = await db().from('nl_study_events').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('study', study).gte('at', since);
      check(error, 'nl_study_events count');
      return count ?? 0;
    },
    async deleteEvents(userId, study) {
      const { error } = await db().from('nl_study_events').delete().eq('user_id', userId).eq('study', study);
      check(error, 'nl_study_events delete');
    },
  };
}
