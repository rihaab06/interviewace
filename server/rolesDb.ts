import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI, Type } from '@google/genai';
import { sharedDb } from './authDb';

export type CareerLevel = 'Beginner' | 'Intermediate' | 'Advanced' | 'Professional';
export const LEVELS: CareerLevel[] = ['Beginner', 'Intermediate', 'Advanced', 'Professional'];

export const PROGRESSION_CONFIG = {
  topic_pass_score: 60.0,
  level_completion_avg_score: 70.0,
  level_avg_window_sessions: 3,
  allow_immediate_unlock_below_window: true,
  store_transcripts: false,
  facial_affects_pass_fail: false,
  rubric_dimensions: ['relevance', 'structure', 'specificity', 'clarity'] as const,
  rubric_scale_max: 5,
};

export const FACIAL_SIGNAL_DISCLAIMER =
  'Facial reaction signal - from our own trained model, a heuristic proxy for delivery, not an emotion or psychological assessment.';

interface RoadmapsData {
  levels: string[];
  roles: Record<string, { description: string; levels: Record<string, string[]> }>;
  generic_template: Record<string, string[]>;
}

let cachedRoadmaps: RoadmapsData | null = null;
export function loadRoadmapsData(): RoadmapsData {
  if (cachedRoadmaps) return cachedRoadmaps;
  const p = path.resolve(process.cwd(), 'app/data/roadmaps.json');
  if (fs.existsSync(p)) {
    cachedRoadmaps = JSON.parse(fs.readFileSync(p, 'utf-8'));
    return cachedRoadmaps!;
  }
  return {
    levels: LEVELS,
    roles: {},
    generic_template: {
      Beginner: [
        'Core Domain Terminology',
        'Foundational Workflows & Tools',
        'Problem Solving Basics',
        'Intro Behavioral Questions',
      ],
      Intermediate: [
        'Applied Scenarios & Execution',
        'Quality, Testing & Metrics',
        'Cross-Functional Collaboration',
        'Handling Day-to-Day Trade-offs',
      ],
      Advanced: [
        'Complex Troubleshooting & Optimization',
        'Architecture & Process Design',
        'Stakeholder Conflict Resolution',
        'Risk & Edge-Case Management',
      ],
      Professional: [
        'Long-Term Strategy & Vision',
        'Cross-Organization Leadership',
        'High-Stakes Decision Trade-offs',
        'Mentorship & Operational Excellence',
      ],
    },
  };
}

let cachedQuestionsBank: any = null;
export function loadQuestionsBank(): any {
  if (cachedQuestionsBank) return cachedQuestionsBank;
  const p = path.resolve(process.cwd(), 'app/data/fallback_questions.json');
  if (fs.existsSync(p)) {
    cachedQuestionsBank = JSON.parse(fs.readFileSync(p, 'utf-8'));
    return cachedQuestionsBank;
  }
  return { roles: {}, generic_levels: {} };
}

export function getPresetRoles() {
  const data = loadRoadmapsData();
  return Object.entries(data.roles || {}).map(([role_name, info]) => ({
    role_name,
    description: info.description || '',
    levels: info.levels || {},
  }));
}

function buildDomainAwareFallbackRoadmap(roleName: string): Record<CareerLevel, string[]> {
  const lower = roleName.trim().toLowerCase();
  if (lower.includes('python')) {
    return {
      Beginner: [
        'Python Data Types (Tuples, Lists, Dicts)',
        'Control Flow & Basic Functions',
        'Strings, Loops & Exception Basics',
        'Intro Behavioral Questions',
      ],
      Intermediate: [
        'Comprehensions, Iterators & Shallow vs Deep Copy',
        'Object-Oriented Python & Unit Testing',
        'APIs, File I/O & Virtual Environments',
        'Code Reviews & Team Collaboration',
      ],
      Advanced: [
        'Generators, Decorators & Memory Management',
        'Concurrency, Asyncio & CPython GIL',
        'Performance Profiling & Backend Design',
        'Technical Conflict Resolution',
      ],
      Professional: [
        'Distributed Python Services Architecture',
        'Platform Reliability & Incident Postmortems',
        'Cross-Team Technical Strategy',
        'Engineering Leadership & Mentorship',
      ],
    };
  }

  const data = loadRoadmapsData();
  const generic = data.generic_template;
  const cleanRole = roleName.trim() || 'Specialist';
  if (generic && LEVELS.every((l) => Array.isArray(generic[l]) && generic[l].length === 4)) {
    return {
      Beginner: [...generic.Beginner],
      Intermediate: [...generic.Intermediate],
      Advanced: [...generic.Advanced],
      Professional: [...generic.Professional],
    };
  }
  return {
    Beginner: [
      `${cleanRole} Core Terminology`,
      `${cleanRole} Foundational Workflows`,
      'Problem Solving Basics',
      'Intro Behavioral Questions',
    ],
    Intermediate: [
      `Applied ${cleanRole} Execution`,
      `${cleanRole} Quality & Metrics`,
      'Cross-Functional Collaboration',
      'Handling Day-to-Day Trade-offs',
    ],
    Advanced: [
      `${cleanRole} Systems & Optimization`,
      `Complex ${cleanRole} Problem Solving`,
      'Stakeholder Conflict Resolution',
      'Risk & Edge-Case Management',
    ],
    Professional: [
      `${cleanRole} Multi-Quarter Strategy`,
      'Cross-Organization Leadership',
      'High-Stakes Decision Trade-offs',
      'Mentorship & Operational Excellence',
    ],
  };
}

function validateRoadmap(raw: any): Record<CareerLevel, string[]> | null {
  if (!raw || typeof raw !== 'object') return null;
  const cleaned: any = {};
  for (const lvl of LEVELS) {
    const items = raw[lvl];
    if (!Array.isArray(items) || items.length !== 4) return null;
    const trimmed = items.map((s) => String(s || '').trim()).filter(Boolean);
    if (trimmed.length !== 4) return null;
    cleaned[lvl] = trimmed;
  }
  return cleaned as Record<CareerLevel, string[]>;
}

export async function resolveRoadmapForRole(
  roleName: string,
  ai: GoogleGenAI | null
): Promise<{ canonicalName: string; isCustom: boolean; roadmap: Record<CareerLevel, string[]> }> {
  const cleanInput = roleName.trim();
  const data = loadRoadmapsData();
  const presets = data.roles || {};

  for (const [presetName, info] of Object.entries(presets)) {
    if (presetName.toLowerCase() === cleanInput.toLowerCase()) {
      const valid = validateRoadmap(info.levels);
      if (valid) {
        return { canonicalName: presetName, isCustom: false, roadmap: valid };
      }
    }
  }

  // Custom role: generate once with Gemini if available
  if (ai) {
    try {
      const prompt = `You are designing a structured 4-level interview preparation roadmap for the job role: "${cleanInput}".

Generate EXACTLY 4 concise, practical interview topics for EACH of the 4 progression levels:
- "Beginner" (very foundational concepts, basic terminology, entry-level skills)
- "Intermediate" (applied workflows, trade-offs, testing, collaboration)
- "Advanced" (architecture, optimization, complex troubleshooting, conflict resolution)
- "Professional" (multi-quarter strategy, org leadership, incident governance, mentorship)

Each topic string must be 2-6 words long, specific to "${cleanInput}". Respond strictly with valid JSON.`;

      const generatePromise = ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              Beginner: { type: Type.ARRAY, items: { type: Type.STRING } },
              Intermediate: { type: Type.ARRAY, items: { type: Type.STRING } },
              Advanced: { type: Type.ARRAY, items: { type: Type.STRING } },
              Professional: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
            required: ['Beginner', 'Intermediate', 'Advanced', 'Professional'],
          },
        },
      });

      let timer: NodeJS.Timeout | undefined;
      const response = await Promise.race([
        generatePromise,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error('Custom roadmap Gemini timeout')), 6000);
        }),
      ]).finally(() => {
        if (timer) clearTimeout(timer);
      });

      const parsed = JSON.parse(response.text || '{}');
      const validated = validateRoadmap(parsed);
      if (validated) {
        return { canonicalName: cleanInput, isCustom: true, roadmap: validated };
      }
    } catch (err) {
      console.warn('Custom roadmap Gemini fallback triggered:', err);
    }
  }

  return {
    canonicalName: cleanInput,
    isCustom: true,
    roadmap: buildDomainAwareFallbackRoadmap(cleanInput),
  };
}

export function listUserRoles(userId: number) {
  const rows = sharedDb
    .prepare('SELECT * FROM user_roles WHERE user_id = ? ORDER BY created_at DESC, id DESC')
    .all(userId) as any[];

  return rows.map((r) => {
    const topics = sharedDb
      .prepare('SELECT level, topic, covered, best_score FROM role_topic_progress WHERE user_role_id = ?')
      .all(r.id) as any[];
    const totalTopics = topics.length;
    const coveredTopics = topics.filter((t) => Boolean(t.covered)).length;
    const sessStats = sharedDb
      .prepare('SELECT COUNT(*) AS cnt, MAX(created_at) AS last_at FROM sessions WHERE user_role_id = ?')
      .get(r.id) as any;

    return {
      id: r.id,
      user_id: r.user_id,
      role_name: r.role_name,
      current_level: r.current_level,
      is_custom: Boolean(r.is_custom),
      roadmap: JSON.parse(r.roadmap_json),
      total_topics: totalTopics,
      covered_topics: coveredTopics,
      progress_percent: totalTopics ? Math.round((coveredTopics / totalTopics) * 1000) / 10 : 0,
      sessions_count: Number(sessStats?.cnt || 0),
      last_practiced_at: sessStats?.last_at || null,
      created_at: r.created_at,
    };
  });
}

export function createUserRole(
  userId: number,
  roleName: string,
  isCustom: boolean,
  roadmap: Record<CareerLevel, string[]>
) {
  const now = new Date().toISOString();
  const info = sharedDb
    .prepare(
      `INSERT INTO user_roles (user_id, role_name, current_level, is_custom, roadmap_json, created_at)
       VALUES (?, ?, 'Beginner', ?, ?, ?)`
    )
    .run(userId, roleName.trim(), isCustom ? 1 : 0, JSON.stringify(roadmap), now);

  const roleId = Number(info.lastInsertRowid);
  const insertTopic = sharedDb.prepare(
    `INSERT INTO role_topic_progress (user_role_id, level, topic, covered, best_score)
     VALUES (?, ?, ?, 0, 0.0)`
  );

  for (const lvl of LEVELS) {
    for (const topic of roadmap[lvl]) {
      insertTopic.run(roleId, lvl, topic);
    }
  }

  return buildRoleDetailView(userId, roleId)!;
}

export function getUserRoleRaw(userId: number, roleId: number) {
  const row = sharedDb
    .prepare('SELECT * FROM user_roles WHERE id = ? AND user_id = ?')
    .get(roleId, userId) as any;
  if (!row) return null;

  const topics = sharedDb
    .prepare('SELECT id, level, topic, covered, best_score FROM role_topic_progress WHERE user_role_id = ? ORDER BY id ASC')
    .all(roleId) as any[];

  const topicList = topics.map((t) => ({
    id: t.id,
    level: t.level,
    topic: t.topic,
    covered: Boolean(t.covered),
    best_score: Number(t.best_score),
  }));

  const totalTopics = topicList.length;
  const coveredTopics = topicList.filter((t) => t.covered).length;
  const sessStats = sharedDb
    .prepare('SELECT COUNT(*) AS cnt, MAX(created_at) AS last_at FROM sessions WHERE user_role_id = ?')
    .get(roleId) as any;

  return {
    id: row.id,
    user_id: row.user_id,
    role_name: row.role_name,
    current_level: row.current_level as CareerLevel,
    is_custom: Boolean(row.is_custom),
    roadmap: JSON.parse(row.roadmap_json),
    topics: topicList,
    total_topics: totalTopics,
    covered_topics: coveredTopics,
    progress_percent: totalTopics ? Math.round((coveredTopics / totalTopics) * 1000) / 10 : 0,
    sessions_count: Number(sessStats?.cnt || 0),
    last_practiced_at: sessStats?.last_at || null,
    created_at: row.created_at,
  };
}

export function deleteUserRole(userId: number, roleId: number): boolean {
  const info = sharedDb
    .prepare('DELETE FROM user_roles WHERE id = ? AND user_id = ?')
    .run(roleId, userId);
  return info.changes > 0;
}

export function listSessionsForRole(userId: number, roleId: number, level?: string) {
  const owner = sharedDb
    .prepare('SELECT id FROM user_roles WHERE id = ? AND user_id = ?')
    .get(roleId, userId);
  if (!owner) return [];

  const rows = level
    ? (sharedDb
        .prepare('SELECT * FROM sessions WHERE user_role_id = ? AND level = ? ORDER BY created_at DESC, id DESC')
        .all(roleId, level) as any[])
    : (sharedDb
        .prepare('SELECT * FROM sessions WHERE user_role_id = ? ORDER BY created_at ASC, id ASC')
        .all(roleId) as any[]);

  return rows.map((r) => ({
    id: r.id,
    user_role_id: r.user_role_id,
    level: r.level,
    topic: r.topic,
    content_score: Number(r.content_score),
    rubric: JSON.parse(r.rubric_json),
    facial_summary: JSON.parse(r.facial_summary_json),
    feedback: JSON.parse(r.feedback_json),
    created_at: r.created_at,
  }));
}

export function buildRoleDetailView(userId: number, roleId: number) {
  const role = getUserRoleRaw(userId, roleId);
  if (!role) return null;

  const sessionsAll = listSessionsForRole(userId, roleId);
  const topicsByLevel: Record<string, any[]> = {
    Beginner: [],
    Intermediate: [],
    Advanced: [],
    Professional: [],
  };
  for (const t of role.topics) {
    if (!topicsByLevel[t.level]) topicsByLevel[t.level] = [];
    topicsByLevel[t.level].push(t);
  }

  const currentIdx = Math.max(0, LEVELS.indexOf(role.current_level));
  const statuses: Record<string, 'Completed' | 'Current' | 'Locked'> = {};
  LEVELS.forEach((lvl, idx) => {
    if (idx < currentIdx) statuses[lvl] = 'Completed';
    else if (idx === currentIdx) statuses[lvl] = 'Current';
    else statuses[lvl] = 'Locked';
  });

  // Check if Professional (final level) is also completed
  const finalLvl = LEVELS[LEVELS.length - 1];
  if (role.current_level === finalLvl) {
    const finalTopics = topicsByLevel[finalLvl] || [];
    const allCovered = finalTopics.length > 0 && finalTopics.every((t) => t.covered);
    const finalSessionsDesc = sessionsAll.filter((s) => s.level === finalLvl).reverse();
    const recentScores = finalSessionsDesc
      .slice(0, PROGRESSION_CONFIG.level_avg_window_sessions)
      .map((s) => s.content_score);
    if (
      allCovered &&
      recentScores.length > 0 &&
      recentScores.reduce((a, b) => a + b, 0) / recentScores.length >=
        PROGRESSION_CONFIG.level_completion_avg_score
    ) {
      statuses[finalLvl] = 'Completed';
    }
  }

  const roadmap_levels = LEVELS.map((lvl) => {
    const lvlTopics = topicsByLevel[lvl] || [];
    const coveredCount = lvlTopics.filter((t) => t.covered).length;
    const lvlSessionsDesc = sessionsAll.filter((s) => s.level === lvl).reverse();
    const windowScores = lvlSessionsDesc
      .slice(0, PROGRESSION_CONFIG.level_avg_window_sessions)
      .map((s) => s.content_score);
    const recentAvg =
      windowScores.length > 0
        ? Math.round((windowScores.reduce((a, b) => a + b, 0) / windowScores.length) * 10) / 10
        : null;

    return {
      level: lvl,
      status: statuses[lvl],
      covered_count: coveredCount,
      total_count: lvlTopics.length,
      recent_avg: recentAvg,
      topics: lvlTopics,
    };
  });

  const score_history = sessionsAll.map((s, idx) => ({
    session_number: idx + 1,
    session_id: s.id,
    level: s.level,
    topic: s.topic,
    content_score: s.content_score,
    created_at: s.created_at,
  }));

  const facial_history = sessionsAll
    .filter((s) => s.facial_summary && Object.keys(s.facial_summary).length > 0)
    .map((s) => ({
      session_id: s.id,
      level: s.level,
      topic: s.topic,
      created_at: s.created_at,
      facial_summary: s.facial_summary,
    }));

  return {
    ...role,
    roadmap_levels,
    score_history,
    facial_history,
    facial_disclaimer: FACIAL_SIGNAL_DISCLAIMER,
    recent_sessions: [...sessionsAll].reverse(),
    progression_rules: {
      topic_pass_score: PROGRESSION_CONFIG.topic_pass_score,
      level_completion_avg_score: PROGRESSION_CONFIG.level_completion_avg_score,
      level_avg_window_sessions: PROGRESSION_CONFIG.level_avg_window_sessions,
      facial_affects_pass_fail: PROGRESSION_CONFIG.facial_affects_pass_fail,
    },
  };
}

export function computeSessionContentScore(feedbackItems: any[]) {
  const dims = PROGRESSION_CONFIG.rubric_dimensions;
  const scaleMax = PROGRESSION_CONFIG.rubric_scale_max;
  if (!Array.isArray(feedbackItems) || feedbackItems.length === 0) {
    return {
      contentScore: 0,
      avgRubric: { relevance: 0, structure: 0, specificity: 0, clarity: 0 },
    };
  }

  const dimTotals: Record<string, number> = { relevance: 0, structure: 0, specificity: 0, clarity: 0 };
  const qScores: number[] = [];

  for (const item of feedbackItems) {
    const rubric = item?.rubric || {};
    let qSum = 0;
    for (const d of dims) {
      const val = Math.max(1, Math.min(scaleMax, Number(rubric[d] ?? 3)));
      dimTotals[d] += val;
      qSum += val;
    }
    qScores.push((qSum / (dims.length * scaleMax)) * 100);
  }

  const n = feedbackItems.length;
  const avgRubric = {
    relevance: Math.round((dimTotals.relevance / n) * 100) / 100,
    structure: Math.round((dimTotals.structure / n) * 100) / 100,
    specificity: Math.round((dimTotals.specificity / n) * 100) / 100,
    clarity: Math.round((dimTotals.clarity / n) * 100) / 100,
  };
  const contentScore = Math.round((qScores.reduce((a, b) => a + b, 0) / n) * 100) / 100;
  return { contentScore, avgRubric };
}

function sanitizeFacialSummary(raw: any) {
  if (!raw || typeof raw !== 'object') return {};
  const allowed = [
    'dominant_signal',
    'engaged_pct',
    'nervous_pct',
    'disengaged_pct',
    'frames_analyzed',
    'avg_confidence',
    'avg_latency_ms',
    'trend_note',
  ];
  const out: Record<string, any> = {};
  for (const k of allowed) {
    const v = raw[k];
    if (typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean') {
      out[k] = v;
    }
  }
  return out;
}

function sanitizeFeedbackForStorage(feedbackItems: any[]) {
  return (feedbackItems || []).map((item, idx) => ({
    question_index: Number(item?.question_index ?? item?.questionIndex ?? idx),
    question_text: String(item?.question_text ?? item?.questionText ?? ''),
    strengths: Array.isArray(item?.strengths) ? item.strengths : [],
    improvements: Array.isArray(item?.improvements) ? item.improvements : [],
    better_answer: String(item?.better_answer ?? item?.betterAnswer ?? ''),
    rubric: item?.rubric || { relevance: 3, structure: 3, specificity: 3, clarity: 3 },
  }));
}

export function saveSessionAndEvaluateProgression(params: {
  userId: number;
  roleId: number;
  level: string;
  topic: string;
  feedbackItems: any[];
  facialSummary: any;
}) {
  const { userId, roleId, level, topic, feedbackItems, facialSummary } = params;
  const role = getUserRoleRaw(userId, roleId);
  if (!role) {
    const err: any = new Error('Job role not found for this user.');
    err.status = 404;
    throw err;
  }

  const levelIdx = LEVELS.indexOf(level as CareerLevel);
  if (levelIdx === -1) {
    const err: any = new Error(`Unknown level '${level}'.`);
    err.status = 400;
    throw err;
  }

  const currentIdx = LEVELS.indexOf(role.current_level);
  if (levelIdx > currentIdx) {
    const err: any = new Error(`Level '${level}' is locked. Current unlocked level is '${role.current_level}'.`);
    err.status = 403;
    throw err;
  }

  const { contentScore, avgRubric } = computeSessionContentScore(feedbackItems);
  const cleanFacial = sanitizeFacialSummary(facialSummary);
  const cleanFeedback = sanitizeFeedbackForStorage(feedbackItems);

  const now = new Date().toISOString();
  const sessInfo = sharedDb
    .prepare(
      `INSERT INTO sessions (user_role_id, level, topic, content_score, rubric_json, facial_summary_json, feedback_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      roleId,
      level,
      topic,
      contentScore,
      JSON.stringify(avgRubric),
      JSON.stringify(cleanFacial),
      JSON.stringify(cleanFeedback),
      now
    );

  // Update topic progress (if topic matches exact roadmap topic row)
  const topicRow = sharedDb
    .prepare(
      'SELECT id, covered, best_score FROM role_topic_progress WHERE user_role_id = ? AND level = ? AND LOWER(topic) = LOWER(?)'
    )
    .get(roleId, level, topic.trim()) as any;

  const topicCovered = contentScore >= PROGRESSION_CONFIG.topic_pass_score;
  if (topicRow) {
    const newCovered = topicRow.covered || topicCovered ? 1 : 0;
    const newBest = Math.max(Number(topicRow.best_score), contentScore);
    sharedDb
      .prepare('UPDATE role_topic_progress SET covered = ?, best_score = ? WHERE id = ?')
      .run(newCovered, newBest, topicRow.id);
  }

  // Evaluate level unlock on user's current_level
  const updatedRole = getUserRoleRaw(userId, roleId)!;
  const currentLvlTopics = updatedRole.topics.filter((t) => t.level === role.current_level);
  const allTopicsCovered = currentLvlTopics.length > 0 && currentLvlTopics.every((t) => t.covered);

  const lvlSessionsDesc = listSessionsForRole(userId, roleId, role.current_level);
  const windowN = PROGRESSION_CONFIG.level_avg_window_sessions;
  const windowScores =
    lvlSessionsDesc.length >= windowN
      ? lvlSessionsDesc.slice(0, windowN).map((s) => s.content_score)
      : PROGRESSION_CONFIG.allow_immediate_unlock_below_window
        ? lvlSessionsDesc.map((s) => s.content_score)
        : [];

  const currentLevelAvg =
    windowScores.length > 0
      ? Math.round((windowScores.reduce((a, b) => a + b, 0) / windowScores.length) * 100) / 100
      : 0;

  let levelCompleted = false;
  let unlockedLevel: string | null = null;

  if (
    allTopicsCovered &&
    windowScores.length > 0 &&
    currentLevelAvg >= PROGRESSION_CONFIG.level_completion_avg_score
  ) {
    levelCompleted = true;
    if (currentIdx + 1 < LEVELS.length) {
      unlockedLevel = LEVELS[currentIdx + 1];
      sharedDb
        .prepare('UPDATE user_roles SET current_level = ? WHERE id = ? AND user_id = ?')
        .run(unlockedLevel, roleId, userId);
    }
  }

  return {
    session: {
      id: Number(sessInfo.lastInsertRowid),
      user_role_id: roleId,
      level,
      topic,
      content_score: contentScore,
      rubric: avgRubric,
      facial_summary: cleanFacial,
      feedback: cleanFeedback,
      created_at: now,
    },
    content_score: contentScore,
    rubric_average: avgRubric,
    topic_covered: topicCovered,
    level_completed: levelCompleted,
    unlocked_level: unlockedLevel,
    current_level_avg: currentLevelAvg,
    facial_disclaimer: FACIAL_SIGNAL_DISCLAIMER,
    role: buildRoleDetailView(userId, roleId),
  };
}
