import { supabase } from '../lib/supabase';
import type { VerifiedCategory } from '../types/models';

export const CATEGORY_LABELS: Record<VerifiedCategory, string> = {
  creator: 'Creator',
  business: 'Business',
  public_figure: 'Public figure',
  organization: 'Organization',
};

export interface VerificationRequest {
  id: string;
  category: VerifiedCategory;
  details: string;
  links: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  decidedAt: string | null;
  decisionNote: string;
}

interface RequestRow {
  id: string;
  category: VerifiedCategory;
  details: string;
  links: string;
  status: VerificationRequest['status'];
  created_at: string;
  decided_at: string | null;
  decision_note: string;
}
const toRequest = (row: RequestRow): VerificationRequest => ({
  id: row.id,
  category: row.category,
  details: row.details,
  links: row.links,
  status: row.status,
  createdAt: row.created_at,
  decidedAt: row.decided_at,
  decisionNote: row.decision_note,
});

export async function fetchMyLatestRequest(userId: string): Promise<VerificationRequest | null> {
  const { data, error } = await supabase
    .from('verification_requests')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data ? toRequest(data as RequestRow) : null;
}

export async function requestVerification(category: VerifiedCategory, details: string, links: string): Promise<VerificationRequest> {
  const { data, error } = await supabase.rpc('request_verification', { p_category: category, p_details: details, p_links: links });
  if (error) throw error;
  return toRequest(data as RequestRow);
}

export interface PendingRequest {
  id: string;
  user_id: string;
  handle: string;
  display_name: string;
  avatar_url: string | null;
  category: VerifiedCategory;
  details: string;
  links: string;
  created_at: string;
  followers: number;
  posts: number;
}
export interface VerifiedAccount {
  user_id: string;
  handle: string;
  display_name: string;
  avatar_url: string | null;
  category: VerifiedCategory | null;
  verified_at: string | null;
}
export interface DecisionLogEntry {
  created_at: string;
  action: 'approved' | 'rejected' | 'granted' | 'revoked';
  category: VerifiedCategory | null;
  note: string;
  user_handle: string;
  admin_handle: string | null;
}
export interface VerificationOverview {
  pending: PendingRequest[];
  verified: VerifiedAccount[];
  log: DecisionLogEntry[];
}

export async function fetchVerificationOverview(): Promise<VerificationOverview> {
  const { data, error } = await supabase.rpc('admin_verification_overview');
  if (error) throw error;
  const raw = (data ?? {}) as Partial<VerificationOverview>;
  return { pending: raw.pending ?? [], verified: raw.verified ?? [], log: raw.log ?? [] };
}

export async function decideVerification(requestId: string, approve: boolean, note: string) {
  const { error } = await supabase.rpc('admin_decide_verification', { p_request: requestId, p_approve: approve, p_note: note });
  if (error) throw error;
}

export async function setVerified(userId: string, verified: boolean, category: VerifiedCategory | null, note: string) {
  const { error } = await supabase.rpc('admin_set_verified', { p_user: userId, p_verified: verified, p_category: category, p_note: note });
  if (error) throw error;
}
