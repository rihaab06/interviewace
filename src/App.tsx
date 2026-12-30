import React, { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { Navbar } from './components/Navbar';
import { ProtectedRoute } from './components/ProtectedRoute';
import { LandingPage } from './pages/LandingPage';
import { RegisterPage } from './pages/RegisterPage';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { RoleRoadmapPage } from './pages/RoleRoadmapPage';
import { SetupScreen } from './components/SetupScreen';
import { VideoCallRoom } from './components/VideoCallRoom';
import { ComprehensiveSummaryView } from './components/ComprehensiveSummaryView';
import { ModelInsightsView } from './components/ModelInsightsView';
import { InterviewConfig, InterviewSessionState } from './utils/interviewService';
import { FrameSample } from './utils/sessionAnalytics';

type PracticeStage = 'setup' | 'call' | 'summary';

const PracticeWorkspace: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const prefilled = (location.state as { interviewConfig?: InterviewConfig } | null)?.interviewConfig;

  const [stage, setStage] = useState<PracticeStage>(prefilled ? 'call' : 'setup');
  const [activeConfig, setActiveConfig] = useState<InterviewConfig>(
    prefilled || {
      role: 'Software Engineer',
      topic: 'Python',
      difficulty: 'Beginner',
      numQuestions: 3,
      maxFollowups: 1,
    }
  );
  const [lastSessionState, setLastSessionState] = useState<InterviewSessionState | null>(null);
  const [lastFacialSamples, setLastFacialSamples] = useState<FrameSample[]>([]);

  useEffect(() => {
    if (prefilled) {
      setActiveConfig(prefilled);
      setStage('call');
    }
  }, [prefilled]);

  const handleStartCall = (config: InterviewConfig) => {
    setActiveConfig(config);
    setStage('call');
  };

  const handleEndCall = (samples: FrameSample[], sessionState: InterviewSessionState) => {
    setLastFacialSamples(samples);
    setLastSessionState(sessionState);
    setStage('summary');
  };

  return (
    <div className="flex-1 flex flex-col justify-center">
      {stage === 'setup' && (
        <SetupScreen
          onStartCall={handleStartCall}
          onOpenInsights={() => navigate('/insights')}
        />
      )}

      {stage === 'call' && (
        <VideoCallRoom config={activeConfig} onEndCall={handleEndCall} />
      )}

      {stage === 'summary' && lastSessionState && (
        <ComprehensiveSummaryView
          sessionState={lastSessionState}
          facialSamples={lastFacialSamples}
          onReset={() => setStage('setup')}
          onOpenInsights={() => navigate('/insights')}
        />
      )}
    </div>
  );
};

const InsightsRouteView: React.FC = () => {
  const navigate = useNavigate();
  return <ModelInsightsView onBack={() => navigate(-1)} />;
};

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-emerald-500/30">
          <Navbar />
          <main className="flex-1 flex flex-col">
            <Routes>
              <Route path="/" element={<LandingPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/insights" element={<InsightsRouteView />} />

              <Route
                path="/dashboard"
                element={
                  <ProtectedRoute>
                    <DashboardPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/roles/:id"
                element={
                  <ProtectedRoute>
                    <RoleRoadmapPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/practice"
                element={
                  <ProtectedRoute>
                    <PracticeWorkspace />
                  </ProtectedRoute>
                }
              />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
        </div>
      </AuthProvider>
    </BrowserRouter>
  );
}
