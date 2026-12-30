import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { LogOut, Menu, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export const Navbar: React.FC = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleLogout = async () => {
    await logout();
    setMobileMenuOpen(false);
    navigate('/', { replace: true });
  };

  const isActive = (path: string) => location.pathname === path;

  return (
    <header className="sticky top-0 z-50 border-b border-slate-800/80 bg-slate-950/95 backdrop-blur-md">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single clean text wordmark */}
        <Link
          to={user ? '/dashboard' : '/'}
          onClick={() => setMobileMenuOpen(false)}
          className="text-lg font-bold tracking-tight text-white hover:text-emerald-400 transition-colors whitespace-nowrap shrink-0"
        >
          InterviewAce
        </Link>

        {/* Zone 2: Clean single-line text links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-400">
          {user ? (
            <>
              <Link
                to="/dashboard"
                className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                  isActive('/dashboard') ? 'text-white underline underline-offset-8 decoration-emerald-400' : ''
                }`}
              >
                Dashboard
              </Link>
              <Link
                to="/practice"
                className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                  isActive('/practice') ? 'text-white underline underline-offset-8 decoration-emerald-400' : ''
                }`}
              >
                Quick Practice
              </Link>
              <Link
                to="/insights"
                className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                  isActive('/insights') ? 'text-white underline underline-offset-8 decoration-emerald-400' : ''
                }`}
              >
                Model Insights
              </Link>
            </>
          ) : (
            <>
              <a
                href="/#how-it-works"
                className="hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                How It Works
              </a>
              <a
                href="/#privacy"
                className="hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                Privacy & Ethics
              </a>
              <Link
                to="/insights"
                className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                  isActive('/insights') ? 'text-white underline underline-offset-8 decoration-emerald-400' : ''
                }`}
              >
                Model Insights
              </Link>
            </>
          )}
        </nav>

        {/* Zone 3: Single clear primary action or account logout */}
        <div className="hidden md:flex items-center gap-4 shrink-0">
          {user ? (
            <>
              <span className="text-xs text-slate-400 truncate max-w-[160px]" title={user.email}>
                {user.name}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-200 border border-slate-700 hover:border-slate-500 hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Log out</span>
              </button>
            </>
          ) : (
            <>
              <Link
                to="/login"
                className="text-sm font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                Log in
              </Link>
              <Link
                to="/register"
                className="px-4 py-2 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                Get Started
              </Link>
            </>
          )}
        </div>

        {/* Mobile menu trigger */}
        <button
          type="button"
          onClick={() => setMobileMenuOpen((prev) => !prev)}
          aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          className="md:hidden p-2 rounded-lg border border-slate-800 text-slate-300 hover:text-white cursor-pointer"
        >
          {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="md:hidden border-t border-slate-800 bg-slate-950 px-4 py-4 space-y-3">
          {user ? (
            <>
              <div className="text-xs text-slate-400 pb-2 border-b border-slate-900">
                Signed in as <span className="text-white font-medium">{user.name}</span>
              </div>
              <Link
                to="/dashboard"
                onClick={() => setMobileMenuOpen(false)}
                className="block py-2 text-sm text-slate-200 hover:text-white"
              >
                Dashboard
              </Link>
              <Link
                to="/practice"
                onClick={() => setMobileMenuOpen(false)}
                className="block py-2 text-sm text-slate-200 hover:text-white"
              >
                Quick Practice
              </Link>
              <Link
                to="/insights"
                onClick={() => setMobileMenuOpen(false)}
                className="block py-2 text-sm text-slate-200 hover:text-white"
              >
                Model Insights
              </Link>
              <button
                type="button"
                onClick={handleLogout}
                className="w-full mt-2 inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-slate-200 border border-slate-700 rounded-lg hover:text-white cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Log out</span>
              </button>
            </>
          ) : (
            <>
              <a
                href="/#how-it-works"
                onClick={() => setMobileMenuOpen(false)}
                className="block py-2 text-sm text-slate-200 hover:text-white"
              >
                How It Works
              </a>
              <a
                href="/#privacy"
                onClick={() => setMobileMenuOpen(false)}
                className="block py-2 text-sm text-slate-200 hover:text-white"
              >
                Privacy & Ethics
              </a>
              <Link
                to="/insights"
                onClick={() => setMobileMenuOpen(false)}
                className="block py-2 text-sm text-slate-200 hover:text-white"
              >
                Model Insights
              </Link>
              <div className="grid grid-cols-2 gap-3 pt-2">
                <Link
                  to="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="text-center py-2.5 text-sm font-medium text-slate-200 border border-slate-700 rounded-lg"
                >
                  Log in
                </Link>
                <Link
                  to="/register"
                  onClick={() => setMobileMenuOpen(false)}
                  className="text-center py-2.5 text-sm font-semibold text-slate-950 bg-emerald-400 rounded-lg"
                >
                  Get Started
                </Link>
              </div>
            </>
          )}
        </div>
      )}
    </header>
  );
};
