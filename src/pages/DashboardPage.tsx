import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Compass,
  Plus,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import {
  RolePreset,
  UserRoleCard,
  createMyRole,
  deleteMyRole,
  fetchMyRoles,
  fetchRolePresets,
} from '../utils/rolesApi';

function formatDate(iso: string | null): string {
  if (!iso) return 'Not practiced yet';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Recently';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export const DashboardPage: React.FC = () => {
  const { user, deleteAccount } = useAuth();
  const navigate = useNavigate();

  const [roles, setRoles] = useState<UserRoleCard[]>([]);
  const [presets, setPresets] = useState<RolePreset[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Add role modal state
  const [pickerOpen, setPickerOpen] = useState(false);
  const [customRoleInput, setCustomRoleInput] = useState('');
  const [creatingRole, setCreatingRole] = useState(false);
  const [createError, setCreateError] = useState('');

  // Role delete confirmation state
  const [confirmDeleteRoleId, setConfirmDeleteRoleId] = useState<number | null>(null);
  const [deletingRoleId, setDeletingRoleId] = useState<number | null>(null);

  // Account delete confirmation state
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [deleteAccountError, setDeleteAccountError] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [rolesRes, presetsRes] = await Promise.allSettled([fetchMyRoles(), fetchRolePresets()]);
      if (presetsRes.status === 'fulfilled') {
        setPresets(presetsRes.value);
      }
      if (rolesRes.status === 'fulfilled') {
        setRoles(rolesRes.value);
      } else {
        setLoadError(rolesRes.reason?.message || 'Could not load your job roles.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const handleAddRole = async (roleName: string) => {
    const clean = roleName.trim();
    if (clean.length < 2) {
      setCreateError('Please enter a job role name (at least 2 characters).');
      return;
    }

    setCreateError('');
    setCreatingRole(true);
    try {
      const created = await createMyRole(clean);
      setPickerOpen(false);
      setCustomRoleInput('');
      navigate(`/roles/${created.id}`);
    } catch (err: any) {
      setCreateError(err?.message || 'Could not create job role.');
    } finally {
      setCreatingRole(false);
    }
  };

  const handleConfirmDeleteRole = async (roleId: number) => {
    setDeletingRoleId(roleId);
    try {
      await deleteMyRole(roleId);
      setRoles((prev) => prev.filter((r) => r.id !== roleId));
      setConfirmDeleteRoleId(null);
    } catch (err: any) {
      setLoadError(err?.message || 'Failed to remove job role.');
    } finally {
      setDeletingRoleId(null);
    }
  };

  const handleDeleteAccount = async () => {
    setDeleteAccountError('');
    setDeletingAccount(true);
    try {
      await deleteAccount();
      navigate('/', { replace: true });
    } catch (err: any) {
      setDeleteAccountError(err?.message || 'Failed to delete account.');
      setDeletingAccount(false);
    }
  };

  const existingNamesLower = new Set(roles.map((r) => r.role_name.toLowerCase()));

  return (
    <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-10 space-y-8">
      {/* Top Workspace Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-800">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
            Your Interview Roadmaps
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            {user?.name} · {user?.email}
          </p>
        </div>

        <div className="flex items-center gap-3 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => {
              setCreateError('');
              setPickerOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add job role</span>
          </button>

          <Link
            to="/practice"
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-slate-200 border border-slate-700 hover:border-slate-500 hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <Video className="w-4 h-4" />
            <span>Quick practice</span>
          </Link>
        </div>
      </div>

      {/* Error State */}
      {loadError && (
        <div
          role="alert"
          className="flex items-center gap-2.5 p-4 rounded-xl border border-red-900/80 bg-red-950/50 text-xs text-red-200"
        >
          <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-52 rounded-xl border border-slate-800 bg-slate-900/50 animate-pulse p-6"
            />
          ))}
        </div>
      ) : roles.length === 0 ? (
        /* Empty State */
        <div className="border border-slate-800 bg-slate-900/50 rounded-xl p-10 text-center space-y-4">
          <div className="w-12 h-12 mx-auto rounded-full bg-slate-950 border border-slate-800 flex items-center justify-center text-emerald-400">
            <Compass className="w-6 h-6" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h2 className="text-lg font-semibold text-white">Pick your first job role to start</h2>
            <p className="text-sm text-slate-400 leading-relaxed">
              Choose a preset track like Software Engineer or Data Analyst, or add a custom role
              such as Python Developer to unlock your four-level roadmap.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setCreateError('');
              setPickerOpen(true);
            }}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-lg transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add job role</span>
          </button>
        </div>
      ) : (
        /* Role Cards Grid */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {roles.map((role) => {
            const isDeletingThis = confirmDeleteRoleId === role.id;
            return (
              <div
                key={role.id}
                onClick={() => {
                  if (!isDeletingThis) navigate(`/roles/${role.id}`);
                }}
                className="border border-slate-800 bg-slate-900/70 hover:border-slate-600 rounded-xl p-6 flex flex-col justify-between transition-colors cursor-pointer"
              >
                <div className="space-y-4">
                  {/* Card Top Row: Kicker + Delete trigger */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs text-slate-400 flex items-center gap-2">
                        <span>{role.current_level} level</span>
                        <span aria-hidden="true">·</span>
                        <span>{role.is_custom ? 'Custom roadmap' : 'Preset track'}</span>
                      </div>
                      <h2 className="text-lg font-bold text-white mt-1 truncate">
                        {role.role_name}
                      </h2>
                    </div>

                    <button
                      type="button"
                      aria-label={`Remove ${role.role_name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmDeleteRoleId(isDeletingThis ? null : role.id);
                      }}
                      className="p-1.5 text-slate-500 hover:text-red-400 rounded-md transition-colors cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Overall Progress Bar (%) */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400">Overall preparation</span>
                      <span className="font-mono font-semibold text-white tabular-nums">
                        {role.progress_percent.toFixed(0)}%
                      </span>
                    </div>
                    <div className="w-full h-2 bg-slate-950 rounded-full overflow-hidden border border-slate-800">
                      <div
                        className="h-full bg-emerald-400 transition-all duration-300"
                        style={{ width: `${Math.min(100, Math.max(0, role.progress_percent))}%` }}
                      />
                    </div>
                    <div className="text-xs text-slate-400 font-mono tabular-nums">
                      {role.covered_topics} / {role.total_topics} topics covered
                    </div>
                  </div>
                </div>

                {/* Card Footer or Inline Delete Confirmation */}
                {isDeletingThis ? (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="mt-5 pt-4 border-t border-slate-800 space-y-2.5"
                  >
                    <p className="text-xs text-red-300">
                      Remove this role and all its saved sessions?
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteRoleId(null)}
                        className="flex-1 py-1.5 text-xs font-medium text-slate-300 border border-slate-700 rounded-lg hover:text-white cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={deletingRoleId === role.id}
                        onClick={() => handleConfirmDeleteRole(role.id)}
                        className="flex-1 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-500 disabled:opacity-60 rounded-lg cursor-pointer"
                      >
                        {deletingRoleId === role.id ? 'Removing…' : 'Confirm remove'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-5 pt-4 border-t border-slate-800 flex items-center justify-between gap-3">
                    <div className="text-xs text-slate-400 tabular-nums">
                      <div>{role.sessions_count} {role.sessions_count === 1 ? 'session' : 'sessions'}</div>
                      <div className="text-slate-500">{formatDate(role.last_practiced_at)}</div>
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate(`/roles/${role.id}`);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <span>Continue</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}

          {/* Add Job Role Card */}
          <button
            type="button"
            onClick={() => {
              setCreateError('');
              setPickerOpen(true);
            }}
            className="border border-dashed border-slate-700 hover:border-emerald-500/70 bg-slate-950/50 hover:bg-slate-900/50 rounded-xl p-6 flex flex-col items-center justify-center text-center min-h-[220px] transition-colors cursor-pointer space-y-2"
          >
            <div className="w-10 h-10 rounded-full bg-slate-900 border border-slate-800 flex items-center justify-center text-emerald-400">
              <Plus className="w-5 h-5" />
            </div>
            <div className="text-sm font-semibold text-white">Add job role</div>
            <p className="text-xs text-slate-400 max-w-[220px]">
              Choose a preset track or generate a custom 4-level roadmap
            </p>
          </button>
        </div>
      )}

      {/* Account Data Deletion Section */}
      <div className="border border-slate-800 bg-slate-950 rounded-xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-semibold text-white">Account & Data Privacy</h3>
          <p className="text-xs text-slate-400 mt-1">
            Permanently delete your account along with all saved job roles, roadmaps, and session scores.
          </p>
        </div>

        {!confirmDeleteOpen ? (
          <button
            type="button"
            onClick={() => setConfirmDeleteOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-red-300 border border-red-900/80 hover:bg-red-950/60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete my account and all data</span>
          </button>
        ) : (
          <div className="flex flex-col sm:items-end gap-2">
            {deleteAccountError && <p className="text-xs text-red-400">{deleteAccountError}</p>}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(false)}
                disabled={deletingAccount}
                className="px-3.5 py-2 text-xs font-medium text-slate-300 border border-slate-700 rounded-lg hover:text-white cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleDeleteAccount}
                disabled={deletingAccount}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-red-600 hover:bg-red-500 disabled:opacity-60 rounded-lg cursor-pointer"
              >
                {deletingAccount ? 'Deleting…' : 'Confirm permanent deletion'}
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Add Job Role Picker Modal */}
      {pickerOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => {
            if (!creatingRole) setPickerOpen(false);
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl bg-slate-900 border border-slate-800 rounded-xl p-6 sm:p-7 space-y-6 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-white">Add a job role to prepare for</h2>
                <p className="text-xs text-slate-400 mt-1">
                  Each role creates a 4-level progression roadmap (Beginner → Intermediate → Advanced → Professional).
                </p>
              </div>
              <button
                type="button"
                aria-label="Close modal"
                disabled={creatingRole}
                onClick={() => setPickerOpen(false)}
                className="p-1.5 text-slate-400 hover:text-white rounded-md cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {createError && (
              <div
                role="alert"
                className="flex items-start gap-2 p-3 rounded-lg border border-red-900/80 bg-red-950/50 text-xs text-red-200"
              >
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <span>{createError}</span>
              </div>
            )}

            {/* Preset Roles */}
            <div className="space-y-2.5">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                Preset Tracks
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {presets.map((preset) => {
                  const alreadyAdded = existingNamesLower.has(preset.role_name.toLowerCase());
                  return (
                    <button
                      key={preset.role_name}
                      type="button"
                      disabled={creatingRole || alreadyAdded}
                      onClick={() => handleAddRole(preset.role_name)}
                      className={`p-3.5 rounded-lg border text-left transition-colors ${
                        alreadyAdded
                          ? 'border-slate-800 bg-slate-950/50 opacity-50 cursor-not-allowed'
                          : 'border-slate-800 bg-slate-950 hover:border-emerald-500/70 cursor-pointer'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-white">{preset.role_name}</span>
                        {alreadyAdded && <span className="text-xs text-slate-500">Added</span>}
                      </div>
                      <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                        {preset.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Custom Role Input (e.g. Python Developer) */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAddRole(customRoleInput);
              }}
              className="pt-4 border-t border-slate-800 space-y-3"
            >
              <label
                htmlFor="custom-role-input"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-300"
              >
                Or Enter a Custom Role
              </label>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  id="custom-role-input"
                  type="text"
                  disabled={creatingRole}
                  value={customRoleInput}
                  onChange={(e) => setCustomRoleInput(e.target.value)}
                  placeholder="e.g., Python Developer, Machine Learning Engineer, UX Designer"
                  className="flex-1 bg-slate-950 border border-slate-800 rounded-lg px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-400"
                />
                <button
                  type="submit"
                  disabled={creatingRole || customRoleInput.trim().length < 2}
                  className="px-5 py-2.5 text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {creatingRole ? 'Building roadmap…' : 'Create custom role'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
