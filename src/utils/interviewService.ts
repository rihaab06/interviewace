import fallbackData from '../data/fallbackQuestions.json';

export interface RubricScores {
  relevance: number;
  structure: number;
  specificity: number;
  clarity: number;
}

export interface InterviewConfig {
  role: string;
  topic: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced' | 'Professional';
  numQuestions: number;
  maxFollowups: number;
  roleId?: number;
  returnTo?: string;
}

export interface InterviewerDecision {
  action: 'follow_up' | 'next_question' | 'end';
  question: string;
  reason: string;
  questionIndex: number;
  followupCount: number;
  isFallback: boolean;
}

export interface QuestionSummaryFeedback {
  questionIndex: number;
  questionText: string;
  candidateAnswers: string[];
  strengths: string[];
  improvements: string[];
  betterAnswer: string;
  rubric?: RubricScores;
}

export interface InterviewSessionState {
  sessionId: string;
  config: InterviewConfig;
  currentQuestionIndex: number;
  currentFollowupCount: number;
  currentQuestionText: string;
  isCompleted: boolean;
  history: Array<{
    questionIndex: number;
    questionText: string;
    answers: string[];
    followupQuestions: string[];
  }>;
}

// Global active session in browser memory
let activeSession: InterviewSessionState | null = null;

/**
 * Text-to-Speech: Speaks the question aloud using browser's speechSynthesis.
 */
export function speakQuestion(
  text: string,
  options?: { isMuted?: boolean; onStart?: () => void; onEnd?: () => void }
): void {
  if (options?.isMuted || typeof window === 'undefined' || !window.speechSynthesis) {
    options?.onEnd?.();
    return;
  }

  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = 0.95;
  utterance.pitch = 1.0;

  const voices = window.speechSynthesis.getVoices();
  const naturalVoice =
    voices.find(
      (v) =>
        v.lang.startsWith('en') &&
        (v.name.includes('Natural') || v.name.includes('Google') || v.name.includes('Samantha'))
    ) || voices.find((v) => v.lang.startsWith('en'));

  if (naturalVoice) {
    utterance.voice = naturalVoice;
  }

  utterance.onstart = () => options?.onStart?.();
  utterance.onend = () => options?.onEnd?.();
  utterance.onerror = () => options?.onEnd?.();

  window.speechSynthesis.speak(utterance);
}

export function stopSpeaking(): void {
  if (typeof window !== 'undefined' && window.speechSynthesis) {
    window.speechSynthesis.cancel();
  }
}

/**
 * Converts a Blob to a raw base64 string (without data URL prefix).
 */
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('Failed to encode audio recording.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Calls server-side audio transcription fallback when browser SpeechRecognition is unavailable or returns empty.
 */
export async function transcribeAudioBlob(blob: Blob): Promise<string> {
  const audioBase64 = await blobToBase64(blob);
  const res = await fetch('/api/interview/transcribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      audioBase64,
      mimeType: blob.type || 'audio/webm',
    }),
  });

  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.error || 'Could not transcribe audio on server.');
  }

  const data = await res.json();
  return (data.transcript || '').trim();
}

export interface VoiceCaptureCallbacks {
  onTranscriptUpdate: (fullText: string) => void;
  onListeningChange: (listening: boolean) => void;
  onTranscribingChange: (transcribing: boolean) => void;
  onAudioLevel: (level: number) => void;
  onStatusMessage: (message: string | null) => void;
  onError: (error: string | null) => void;
  onSilenceDetected?: () => void;
}

/**
 * Hybrid Voice Capture Controller:
 * 1. Acquires real microphone MediaStream via getUserMedia({ audio: true }) with live RMS audio level meter.
 * 2. Runs Web Speech API (SpeechRecognition) for instant live captions with multi-turn accumulation.
 * 3. Records audio via MediaRecorder and automatically falls back to /api/interview/transcribe
 *    (Gemini 3.5 Transcribe) whenever Web Speech API fails, is blocked, or captures no text.
 */
export class VoiceCaptureController {
  private recognition: any = null;
  private mediaStream: MediaStream | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private audioContext: AudioContext | null = null;
  private levelInterval: any = null;

  public isListening: boolean = false;
  private autoStopOnSilence: boolean = true;
  private prefixText: string = '';
  private sessionSpeechText: string = '';
  private webSpeechDisabled: boolean = false;
  private hasSpokenInTurn: boolean = false;
  private lastSpeechAt: number = 0;
  private startedAt: number = 0;
  private silenceTriggered: boolean = false;

  constructor(private callbacks: VoiceCaptureCallbacks) {}

  public setAutoStopOnSilence(enabled: boolean): void {
    this.autoStopOnSilence = enabled;
  }

  public isWebSpeechSupported(): boolean {
    if (typeof window === 'undefined') return false;
    return Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
  }

  public async start(existingText: string = ''): Promise<boolean> {
    if (this.isListening) return true;

    this.callbacks.onError(null);
    this.callbacks.onStatusMessage(null);
    this.prefixText = existingText.trim();
    this.sessionSpeechText = '';
    this.recordedChunks = [];
    this.hasSpokenInTurn = false;
    this.silenceTriggered = false;
    this.startedAt = Date.now();
    this.lastSpeechAt = Date.now();

    // 1. Acquire Microphone Permission & MediaStream
    if (!navigator.mediaDevices?.getUserMedia) {
      this.callbacks.onError('Microphone capture is not supported in this browser.');
      return false;
    }

    try {
      this.mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
    } catch (err: any) {
      const msg =
        err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError'
          ? 'Microphone access was blocked. Please allow microphone permission in your browser settings and try again.'
          : err?.name === 'NotFoundError'
          ? 'No microphone was found. Please connect a microphone or type your answer below.'
          : `Could not access microphone (${err?.message || 'unknown error'}).`;
      this.callbacks.onError(msg);
      return false;
    }

    this.isListening = true;
    this.callbacks.onListeningChange(true);

    // 2. Start Live Audio Level & Silence Detector
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioCtx) {
        this.audioContext = new AudioCtx();
        const source = this.audioContext.createMediaStreamSource(this.mediaStream);
        const analyser = this.audioContext.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);

        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        this.levelInterval = setInterval(() => {
          if (!this.isListening) return;
          analyser.getByteTimeDomainData(dataArray);
          let sumSq = 0;
          for (let i = 0; i < dataArray.length; i++) {
            const norm = (dataArray[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const rms = Math.sqrt(sumSq / dataArray.length);
          const scaledLevel = Math.min(1, rms * 4.5);
          this.callbacks.onAudioLevel(scaledLevel);

          const now = Date.now();
          if (rms > 0.025) {
            this.hasSpokenInTurn = true;
            this.lastSpeechAt = now;
          } else if (
            this.autoStopOnSilence &&
            this.hasSpokenInTurn &&
            !this.silenceTriggered &&
            now - this.lastSpeechAt >= 3200
          ) {
            this.silenceTriggered = true;
            this.callbacks.onSilenceDetected?.();
          }
        }, 80);
      }
    } catch (e) {
      console.warn('AudioContext meter unavailable:', e);
    }

    // 3. Start MediaRecorder for reliable audio capture fallback
    try {
      const mimeOptions = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus',
      ];
      const supportedMime = mimeOptions.find((m) => MediaRecorder.isTypeSupported(m));
      this.mediaRecorder = supportedMime
        ? new MediaRecorder(this.mediaStream, { mimeType: supportedMime })
        : new MediaRecorder(this.mediaStream);

      this.mediaRecorder.ondataavailable = (ev: BlobEvent) => {
        if (ev.data && ev.data.size > 0) {
          this.recordedChunks.push(ev.data);
        }
      };
      this.mediaRecorder.start(250);
    } catch (e) {
      console.warn('MediaRecorder start warning:', e);
    }

    // 4. Start Web Speech API for real-time interim captions (best-effort)
    this.startWebSpeech();
    return true;
  }

  private startWebSpeech(): void {
    if (this.webSpeechDisabled || !this.isWebSpeechSupported() || !this.isListening) {
      if (!this.isWebSpeechSupported() || this.webSpeechDisabled) {
        this.callbacks.onStatusMessage('Recording audio — transcript will appear automatically when you finish speaking.');
      }
      return;
    }

    try {
      const SpeechRecognition =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      const rec = new SpeechRecognition();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = 'en-US';

      let finalizedInSession = '';

      rec.onresult = (event: any) => {
        let finalSeg = '';
        let interimSeg = '';

        // Accumulate ALL results from index 0 so previous sentences are never lost
        for (let i = 0; i < event.results.length; i++) {
          const piece = event.results[i][0]?.transcript || '';
          if (event.results[i].isFinal) {
            finalSeg += piece + ' ';
          } else {
            interimSeg += piece;
          }
        }

        finalizedInSession = finalSeg.trim();
        const activeSpeech = [finalizedInSession, interimSeg.trim()].filter(Boolean).join(' ').trim();
        this.sessionSpeechText = activeSpeech;

        if (activeSpeech) {
          this.hasSpokenInTurn = true;
          this.lastSpeechAt = Date.now();
          const combined = [this.prefixText, activeSpeech].filter(Boolean).join(' ').trim();
          this.callbacks.onTranscriptUpdate(combined);
        }
      };

      rec.onerror = (event: any) => {
        const errCode = event?.error;
        console.warn('Web Speech API notice:', errCode);
        if (errCode === 'network' || errCode === 'service-not-allowed' || errCode === 'not-allowed') {
          // Browser speech service blocked or offline — MediaRecorder continues seamlessly!
          this.webSpeechDisabled = true;
          this.callbacks.onStatusMessage(
            'Recording audio directly — your speech will be transcribed when you pause or send.'
          );
        }
      };

      rec.onend = () => {
        // If user is still actively recording and Web Speech stopped after a pause, preserve text & restart
        if (this.isListening && !this.webSpeechDisabled) {
          if (this.sessionSpeechText) {
            this.prefixText = [this.prefixText, this.sessionSpeechText].filter(Boolean).join(' ').trim();
            this.sessionSpeechText = '';
          }
          setTimeout(() => {
            if (this.isListening && !this.webSpeechDisabled) {
              this.startWebSpeech();
            }
          }, 150);
        }
      };

      this.recognition = rec;
      rec.start();
    } catch (e) {
      console.warn('Web Speech start fallback to audio recorder:', e);
      this.callbacks.onStatusMessage(
        'Recording audio directly — your speech will be transcribed when you pause or send.'
      );
    }
  }

  /**
   * Stops voice capture, finalizes audio, and runs server transcription fallback if needed.
   * Returns the complete finalized transcript text.
   */
  public async stop(): Promise<string> {
    if (!this.isListening) {
      return [this.prefixText, this.sessionSpeechText].filter(Boolean).join(' ').trim();
    }

    this.isListening = false;
    this.callbacks.onListeningChange(false);
    this.callbacks.onAudioLevel(0);

    if (this.levelInterval) {
      clearInterval(this.levelInterval);
      this.levelInterval = null;
    }

    if (this.audioContext) {
      try {
        await this.audioContext.close();
      } catch {
        // ignore
      }
      this.audioContext = null;
    }

    if (this.recognition) {
      try {
        this.recognition.onend = null;
        this.recognition.stop();
      } catch {
        // ignore
      }
      this.recognition = null;
    }

    // Stop MediaRecorder and wait for final data chunk
    const audioBlob = await new Promise<Blob | null>((resolve) => {
      if (!this.mediaRecorder || this.mediaRecorder.state === 'inactive') {
        resolve(this.recordedChunks.length > 0 ? new Blob(this.recordedChunks) : null);
        return;
      }
      const recorder = this.mediaRecorder;
      const mimeType = recorder.mimeType || 'audio/webm';
      recorder.onstop = () => {
        const blob = this.recordedChunks.length > 0 ? new Blob(this.recordedChunks, { type: mimeType }) : null;
        resolve(blob);
      };
      try {
        recorder.stop();
      } catch {
        resolve(null);
      }
    });

    this.mediaRecorder = null;

    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((track) => track.stop());
      this.mediaStream = null;
    }

    const webSpeechCaptured = this.sessionSpeechText.trim();
    const combinedFromWebSpeech = [this.prefixText, webSpeechCaptured].filter(Boolean).join(' ').trim();

    // If Web Speech API already produced a transcript in this turn, use it immediately
    if (webSpeechCaptured.length >= 2) {
      this.callbacks.onStatusMessage(null);
      return combinedFromWebSpeech;
    }

    // Otherwise, transcribe the recorded audio clip via server-side Gemini 3.5 Transcribe
    const durationMs = Date.now() - this.startedAt;
    if (audioBlob && audioBlob.size > 1200 && durationMs > 400) {
      this.callbacks.onTranscribingChange(true);
      this.callbacks.onStatusMessage('Transcribing your spoken answer...');
      try {
        const transcribed = await transcribeAudioBlob(audioBlob);
        this.callbacks.onTranscribingChange(false);
        this.callbacks.onStatusMessage(null);

        if (transcribed) {
          const finalCombined = [this.prefixText, transcribed].filter(Boolean).join(' ').trim();
          this.callbacks.onTranscriptUpdate(finalCombined);
          return finalCombined;
        } else {
          this.callbacks.onStatusMessage('No clear speech detected in recording. Please try speaking closer to the mic or type below.');
        }
      } catch (err: any) {
        this.callbacks.onTranscribingChange(false);
        this.callbacks.onStatusMessage(null);
        this.callbacks.onError(
          err?.message || 'Could not transcribe audio automatically. You can type your answer below.'
        );
      }
    } else {
      this.callbacks.onStatusMessage(null);
    }

    return combinedFromWebSpeech;
  }

  public destroy(): void {
    this.isListening = false;
    if (this.levelInterval) clearInterval(this.levelInterval);
    if (this.recognition) {
      try {
        this.recognition.onend = null;
        this.recognition.stop();
      } catch {
        // ignore
      }
    }
    if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
      try {
        this.mediaRecorder.stop();
      } catch {
        // ignore
      }
    }
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => t.stop());
    }
    if (this.audioContext) {
      this.audioContext.close().catch(() => {});
    }
  }
}

/**
 * Local fallback question helpers (level-calibrated)
 */
function getFallbackQuestion(
  role: string,
  topic: string,
  questionIndex: number,
  difficulty: string = 'Intermediate'
): string {
  const lowerLevel = difficulty.toLowerCase();
  const lowerTopic = topic.toLowerCase();
  const lowerRole = role.toLowerCase();

  if (
    lowerLevel === 'beginner' &&
    (lowerTopic.includes('python') || lowerTopic.includes('tuple') || lowerRole.includes('python'))
  ) {
    const beginnerPythonQs = [
      'What is the difference between a list and a tuple in Python, and when would you choose one over the other?',
      'What is a Python dictionary, and how do you safely check whether a key exists before reading its value?',
      'Can you explain how a for-loop and a function with return values work in Python using a simple example?',
    ];
    return beginnerPythonQs[questionIndex % beginnerPythonQs.length];
  }

  if (lowerLevel === 'beginner') {
    const beginnerGeneric = [
      `To start on ${topic} at a beginner level, can you explain its core purpose in simple terms and give one everyday example?`,
      `What is one common mistake beginners run into when learning ${topic}, and how do you avoid it?`,
      `Walk me through how you would complete a straightforward, small task using ${topic} from start to finish.`,
    ];
    return beginnerGeneric[questionIndex % beginnerGeneric.length];
  }

  const roles = (fallbackData as any).roles || {};
  const roleData = roles[role] || roles['Software Engineer'] || {};
  const topicData = roleData[topic] || roleData[Object.keys(roleData)[0]] || [];

  if (topicData && topicData[questionIndex]) {
    return topicData[questionIndex].question;
  }

  const genericBank = [
    `At the ${difficulty} level, how do you approach core challenges in ${topic} as a ${role}?`,
    `How do you evaluate trade-offs between performance, reliability, and simplicity when working with ${topic}?`,
    `Tell me about how you communicate key decisions and risks to teammates and stakeholders.`,
  ];
  return genericBank[questionIndex % genericBank.length];
}

function getFallbackFollowUp(
  role: string,
  topic: string,
  questionIndex: number,
  followupCount: number,
  difficulty: string = 'Intermediate'
): string {
  if (difficulty === 'Beginner') {
    return 'Could you give a short, simple example to illustrate how that works in practice?';
  }
  const roles = (fallbackData as any).roles || {};
  const roleData = roles[role] || roles['Software Engineer'] || {};
  const topicData = roleData[topic] || roleData[Object.keys(roleData)[0]] || [];

  if (topicData && topicData[questionIndex]?.follow_ups?.[followupCount]) {
    return topicData[questionIndex].follow_ups[followupCount];
  }

  return `Could you elaborate with a specific real-world example of how that mechanism behaves under edge-case conditions?`;
}

function computeHeuristicRubric(answers: string[]): RubricScores {
  const combined = (answers || []).join(' ').trim();
  const wc = combined ? combined.split(/\s+/).length : 0;
  if (wc < 6) return { relevance: 2, structure: 1, specificity: 1, clarity: 2 };
  if (wc < 15) return { relevance: 3, structure: 2, specificity: 2, clarity: 3 };
  if (wc < 30) return { relevance: 4, structure: 3, specificity: 3, clarity: 4 };
  return { relevance: 4, structure: 4, specificity: 4, clarity: 4 };
}

/**
 * Starts a new interview session by calling the server-side API.
 */
export async function startInterviewSession(config: InterviewConfig): Promise<InterviewSessionState> {
  const sessionId = `sess_${Math.random().toString(36).substring(2, 9)}`;
  let initialQuestion = '';

  try {
    const res = await fetch('/api/interview/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role: config.role,
        topic: config.topic,
        difficulty: config.difficulty,
        numQuestions: config.numQuestions,
      }),
    });

    if (res.ok) {
      const data = await res.json();
      if (data.initialQuestion) {
        initialQuestion = data.initialQuestion;
      }
    }
  } catch (err) {
    console.warn('Server start fetch error, using client fallback:', err);
  }

  if (!initialQuestion) {
    initialQuestion = getFallbackQuestion(config.role, config.topic, 0, config.difficulty);
  }

  activeSession = {
    sessionId,
    config,
    currentQuestionIndex: 0,
    currentFollowupCount: 0,
    currentQuestionText: initialQuestion,
    isCompleted: false,
    history: [
      {
        questionIndex: 0,
        questionText: initialQuestion,
        answers: [],
        followupQuestions: [],
      },
    ],
  };

  return activeSession;
}

/**
 * Evaluates candidate answer by calling the server-side proxy route.
 */
export async function evaluateCandidateAnswer(
  transcript: string
): Promise<InterviewerDecision> {
  if (!activeSession) {
    throw new Error('No active interview session.');
  }

  const s = activeSession;
  const currentEntry = s.history[s.currentQuestionIndex];
  const cleanTranscript = transcript.trim().slice(0, 2500);
  currentEntry.answers.push(cleanTranscript);

  const isLastQuestion = s.currentQuestionIndex >= s.config.numQuestions - 1;
  const canFollowUp = s.currentFollowupCount < s.config.maxFollowups;

  try {
    const res = await fetch('/api/interview/answer', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role: s.config.role,
        topic: s.config.topic,
        difficulty: s.config.difficulty,
        currentQuestion: s.currentQuestionText,
        followupCount: s.currentFollowupCount,
        maxFollowups: s.config.maxFollowups,
        isLastQuestion,
        transcript: cleanTranscript,
        questionIndex: s.currentQuestionIndex,
      }),
    });

    if (res.ok) {
      const data = await res.json();
      if (data.action && data.question) {
        if (data.action === 'follow_up' && canFollowUp) {
          s.currentFollowupCount++;
          s.currentQuestionText = data.question;
          currentEntry.followupQuestions.push(data.question);
          return {
            action: 'follow_up',
            question: data.question,
            reason: data.reason || 'Probing candidate for technical depth.',
            questionIndex: s.currentQuestionIndex,
            followupCount: s.currentFollowupCount,
            isFallback: Boolean(data.isFallback),
          };
        } else if (data.action === 'next_question' && !isLastQuestion) {
          s.currentQuestionIndex++;
          s.currentFollowupCount = 0;
          s.currentQuestionText = data.question;
          s.history.push({
            questionIndex: s.currentQuestionIndex,
            questionText: data.question,
            answers: [],
            followupQuestions: [],
          });
          return {
            action: 'next_question',
            question: data.question,
            reason: data.reason || 'Answer complete; advancing to next core question.',
            questionIndex: s.currentQuestionIndex,
            followupCount: 0,
            isFallback: Boolean(data.isFallback),
          };
        } else {
          s.isCompleted = true;
          return {
            action: 'end',
            question: data.question || 'Thank you! That completes our interview.',
            reason: data.reason || 'All questions completed.',
            questionIndex: s.currentQuestionIndex,
            followupCount: s.currentFollowupCount,
            isFallback: Boolean(data.isFallback),
          };
        }
      }
    }
  } catch (err) {
    console.warn('Server evaluateAnswer fetch error, using local fallback:', err);
  }

  // Client Fallback if server is unreachable
  const wordCount = cleanTranscript.split(/\s+/).filter(Boolean).length;
  const needsFollowUp = wordCount < 22 || cleanTranscript.toLowerCase().includes('not sure');

  if (needsFollowUp && canFollowUp) {
    const followupQ = getFallbackFollowUp(
      s.config.role,
      s.config.topic,
      s.currentQuestionIndex,
      s.currentFollowupCount,
      s.config.difficulty
    );
    s.currentFollowupCount++;
    s.currentQuestionText = followupQ;
    currentEntry.followupQuestions.push(followupQ);

    return {
      action: 'follow_up',
      question: followupQ,
      reason: 'Candidate response was brief; probing for concrete technical elaboration.',
      questionIndex: s.currentQuestionIndex,
      followupCount: s.currentFollowupCount,
      isFallback: true,
    };
  }

  if (isLastQuestion) {
    s.isCompleted = true;
    return {
      action: 'end',
      question: 'Thank you. That concludes our practice interview session.',
      reason: 'All configured main questions and follow-ups have concluded.',
      questionIndex: s.currentQuestionIndex,
      followupCount: s.currentFollowupCount,
      isFallback: true,
    };
  }

  s.currentQuestionIndex++;
  s.currentFollowupCount = 0;
  const nextQ = getFallbackQuestion(s.config.role, s.config.topic, s.currentQuestionIndex, s.config.difficulty);
  s.currentQuestionText = nextQ;

  s.history.push({
    questionIndex: s.currentQuestionIndex,
    questionText: nextQ,
    answers: [],
    followupQuestions: [],
  });

  return {
    action: 'next_question',
    question: nextQ,
    reason: 'Candidate elaborated adequately; advancing to next main question.',
    questionIndex: s.currentQuestionIndex,
    followupCount: 0,
    isFallback: true,
  };
}

/**
 * Requests summary feedback from the server proxy.
 */
export async function generateContentFeedback(): Promise<QuestionSummaryFeedback[]> {
  if (!activeSession) return [];
  const s = activeSession;

  try {
    const res = await fetch('/api/interview/summary', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        role: s.config.role,
        topic: s.config.topic,
        difficulty: s.config.difficulty,
        history: s.history,
      }),
    });

    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.feedback_per_question)) {
        return data.feedback_per_question;
      }
    }
  } catch (err) {
    console.warn('Server summary fetch error, using local fallback:', err);
  }

  // Fallback feedback if server is offline
  return s.history.map((h, idx) => ({
    questionIndex: idx,
    questionText: h.questionText,
    candidateAnswers: h.answers,
    strengths: [
      'Responded directly without unnecessary introductory filler words.',
      `Demonstrated understanding of ${s.config.difficulty}-level terminology.`,
    ],
    improvements: [
      'Structure responses clearly (definition, concrete example, and key trade-offs).',
      'Cite concrete edge cases or practical outcomes.',
    ],
    betterAnswer: `For a ${s.config.difficulty} ${s.config.role} candidate on ${s.config.topic}, a strong answer clearly defines the core concept, gives a concrete example, and contrasts key options.`,
    rubric: computeHeuristicRubric(h.answers),
  }));
}

export function getActiveSession(): InterviewSessionState | null {
  return activeSession;
}
