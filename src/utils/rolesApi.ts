import { authHeaders } from './authApi';

export type CareerLevel = 'Beginner' | 'Intermediate' | 'Advanced' | 'Professional';

export interface RolePreset {
  role_name: string;
  description: string;
  levels: Record<CareerLevel, string[]>;
}

export interface UserRoleCard {
  id: number;
  user_id: number;
  role_name: string;
  current_level: CareerLevel;
  is_custom: boolean;
  roadmap: Record<CareerLevel, string[]>;
  total_topics: number;
  covered_topics: number;
  progress_percent: number;
  sessions_count: number;
  last_practiced_at: string | null;
  created_at: string;
}

export interface TopicProgressItem {
  id: number;
  level: CareerLevel;
  topic: string;
  covered: boolean;
  best_score: number;
}

export interface RoadmapLevelBlock {
  level: CareerLevel;
  status: 'Completed' | 'Current' | 'Locked';
  covered_count: number;
  total_count: number;
  recent_avg: number | null;
  topics: TopicProgressItem[];
}

export interface ScoreHistoryPoint {
  session_number: number;
  session_id: number;
  level: CareerLevel;
  topic: string;
  content_score: number;
  created_at: string;
}

export interface FacialHistoryPoint {
  session_id: number;
  level: CareerLevel;
  topic: string;
  created_at: string;
  facial_summary: {
    dominant_signal?: string;
    engaged_pct?: number;
    nervous_pct?: number;
    disengaged_pct?: number;
    frames_analyzed?: number;
  };
}

export interface UserRoleDetail extends UserRoleCard {
  topics: TopicProgressItem[];
  roadmap_levels: RoadmapLevelBlock[];
  score_history: ScoreHistoryPoint[];
  facial_history: FacialHistoryPoint[];
  facial_disclaimer: string;
  recent_sessions: Array<{
    id: number;
    level: CareerLevel;
    topic: string;
    content_score: number;
    rubric: Record<string, number>;
    facial_summary: Record<string, any>;
    created_at: string;
  }>;
  progression_rules: {
    topic_pass_score: number;
    level_completion_avg_score: number;
    level_avg_window_sessions: number;
    facial_affects_pass_fail: boolean;
  };
}

export interface SaveSessionResult {
  content_score: number;
  rubric_average: Record<string, number>;
  topic_covered: boolean;
  level_completed: boolean;
  unlocked_level: string | null;
  current_level_avg: number;
  facial_disclaimer: string;
  role: UserRoleDetail;
}

async function parseErr(res: Response, fallback: string): Promise<string> {
  try {
    const data = await res.json();
    if (typeof data?.detail === 'string' && data.detail.trim()) return data.detail;
  } catch {
    // ignore
  }
  return fallback;
}

export async function fetchRolePresets(): Promise<RolePreset[]> {
  const res = await fetch('/api/roles/presets', {
    headers: authHeaders(),
    credentials: 'include',
  });
  if (!res.ok) throw new Error('Could not load preset roles.');
  const data = await res.json();
  return data.presets || [];
}

export async function fetchMyRoles(): Promise<UserRoleCard[]> {
  const res = await fetch('/api/my-roles', {
    headers: authHeaders(),
    credentials: 'include',
  });
  if (!res.ok) throw new Error(await parseErr(res, 'Could not load your job roles.'));
  const data = await res.json();
  return data.roles || [];
}

export async function createMyRole(roleName: string): Promise<UserRoleDetail> {
  const res = await fetch('/api/my-roles', {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    credentials: 'include',
    body: JSON.stringify({ role_name: roleName }),
  });
  if (!res.ok) throw new Error(await parseErr(res, 'Could not add job role.'));
  const data = await res.json();
  return data.role;
}

export async function fetchMyRoleDetail(roleId: number | string): Promise<UserRoleDetail> {
  const res = await fetch(`/api/my-roles/${roleId}`, {
    headers: authHeaders(),
    credentials: 'include',
  });
  if (!res.ok) throw new Error(await parseErr(res, 'Could not load job role roadmap.'));
  const data = await res.json();
  return data.role;
}

export async function deleteMyRole(roleId: number): Promise<void> {
  const res = await fetch(`/api/my-roles/${roleId}`, {
    method: 'DELETE',
    headers: authHeaders(),
    credentials: 'include',
  });
  if (!res.ok) throw new Error(await parseErr(res, 'Could not delete job role.'));
}

export async function saveRoleSession(
  roleId: number,
  payload: {
    level: CareerLevel;
    topic: string;
    feedback_per_question: any[];
    facial_summary: Record<string, any>;
  }
): Promise<SaveSessionResult> {
  const res = await fetch(`/api/my-roles/${roleId}/sessions`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    credentials: 'include',
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(await parseErr(res, 'Could not save session progress.'));
  return res.json();
}
