import rulesData from '../config/suggestion_rules.json';

export type DeliveryCategory =
  | 'Engaged / Neutral'
  | 'Nervous / Uncertain'
  | 'Disengaged'
  | 'Face Not Detected';

export interface FrameSample {
  timestampSec: number;
  classIdx: number; // 0: Engaged, 1: Nervous, 2: Disengaged, -1: Undetected
  className: DeliveryCategory;
  confidence: number; // 0.0 - 1.0
  detected: boolean;
}

export interface SuggestionItem {
  id: string;
  title: string;
  suggestion: string;
  category: string;
}

export interface SessionSummary {
  sessionLengthSec: number;
  totalFrames: number;
  engagedRatio: number;
  nervousRatio: number;
  disengagedRatio: number;
  faceUndetectedRatio: number;
  longestNervousStretchSec: number;
  timeline: FrameSample[];
  suggestions: SuggestionItem[];
  timestamp: string;
}

export function computeSessionAnalytics(samples: FrameSample[]): SessionSummary {
  if (samples.length === 0) {
    return {
      sessionLengthSec: 0,
      totalFrames: 0,
      engagedRatio: 0,
      nervousRatio: 0,
      disengagedRatio: 0,
      faceUndetectedRatio: 0,
      longestNervousStretchSec: 0,
      timeline: [],
      suggestions: [],
      timestamp: new Date().toISOString(),
    };
  }

  const totalFrames = samples.length;
  const firstTime = samples[0].timestampSec;
  const lastTime = samples[samples.length - 1].timestampSec;
  const sessionLengthSec = Math.max(1, Math.round(lastTime - firstTime));

  let engagedCount = 0;
  let nervousCount = 0;
  let disengagedCount = 0;
  let undetectedCount = 0;

  // Stretches
  let currentNervousStretchSec = 0;
  let longestNervousStretchSec = 0;
  let lastTimestamp = firstTime;
  let stateTransitions = 0;
  let prevClass = samples[0].className;

  // Opening vs Closing windows for settling rule (first 45s vs last 45s or split in halves)
  let openingNervous = 0;
  let openingTotal = 0;
  let closingNervous = 0;
  let closingTotal = 0;
  const openingCutoff = Math.min(45, sessionLengthSec * 0.4);
  const closingCutoff = Math.max(openingCutoff, sessionLengthSec - 45);

  for (let i = 0; i < samples.length; i++) {
    const s = samples[i];
    const frameDt = Math.max(0.2, s.timestampSec - lastTimestamp);
    lastTimestamp = s.timestampSec;

    if (!s.detected || s.classIdx === -1) {
      undetectedCount++;
      currentNervousStretchSec = 0;
    } else if (s.classIdx === 0) {
      engagedCount++;
      currentNervousStretchSec = 0;
    } else if (s.classIdx === 1) {
      nervousCount++;
      currentNervousStretchSec += frameDt;
      if (currentNervousStretchSec > longestNervousStretchSec) {
        longestNervousStretchSec = currentNervousStretchSec;
      }
    } else if (s.classIdx === 2) {
      disengagedCount++;
      currentNervousStretchSec = 0;
    }

    if (s.className !== prevClass) {
      stateTransitions++;
      prevClass = s.className;
    }

    // Window checks
    const elapsed = s.timestampSec - firstTime;
    if (elapsed <= openingCutoff) {
      openingTotal++;
      if (s.classIdx === 1) openingNervous++;
    }
    if (elapsed >= closingCutoff) {
      closingTotal++;
      if (s.classIdx === 1) closingNervous++;
    }
  }

  const engagedRatio = engagedCount / totalFrames;
  const nervousRatio = nervousCount / totalFrames;
  const disengagedRatio = disengagedCount / totalFrames;
  const faceUndetectedRatio = undetectedCount / totalFrames;

  const openingNervousRatio = openingTotal > 0 ? openingNervous / openingTotal : 0;
  const closingNervousRatio = closingTotal > 0 ? closingNervous / closingTotal : 0;
  const minutes = sessionLengthSec / 60.0;
  const transitionsPerMinute = minutes > 0 ? stateTransitions / minutes : 0;

  // Evaluate deterministic rules
  const suggestions: SuggestionItem[] = [];

  for (const rule of rulesData.rules) {
    let triggered = false;
    switch (rule.id) {
      case 'high_nervous_opening':
        triggered =
          sessionLengthSec >= 40 &&
          openingNervousRatio >= 0.4 &&
          openingNervousRatio - closingNervousRatio >= 0.15;
        break;
      case 'persistent_nervous':
        triggered = nervousRatio >= 0.45;
        break;
      case 'high_disengaged':
        triggered = disengagedRatio >= 0.35;
        break;
      case 'high_face_lost':
        triggered = faceUndetectedRatio >= 0.15;
        break;
      case 'steady_engagement':
        triggered = engagedRatio >= 0.6 && nervousRatio < 0.3;
        break;
      case 'rapid_signal_switching':
        triggered = sessionLengthSec >= 30 && transitionsPerMinute >= 8.0;
        break;
    }

    if (triggered) {
      suggestions.push({
        id: rule.id,
        title: rule.title,
        suggestion: rule.suggestion,
        category: rule.category,
      });
    }
  }

  // Fallback default suggestion if none triggered
  if (suggestions.length === 0) {
    suggestions.push({
      id: 'general_balance',
      title: 'Balanced Delivery Dynamics',
      suggestion:
        'Your facial reaction signals remained evenly balanced across all delivery proxies. Continue varying your vocal cadence to sustain engaging rapport.',
      category: 'General Delivery',
    });
  }

  return {
    sessionLengthSec,
    totalFrames,
    engagedRatio,
    nervousRatio,
    disengagedRatio,
    faceUndetectedRatio,
    longestNervousStretchSec: Math.round(longestNervousStretchSec),
    timeline: samples,
    suggestions,
    timestamp: new Date().toISOString(),
  };
}
