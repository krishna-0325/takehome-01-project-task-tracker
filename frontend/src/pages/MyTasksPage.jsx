import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckSquare, Calendar, AlertCircle, ArrowRight } from 'lucide-react';
import api, { getErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { PriorityBadge, StatusBadge, STATUS_META } from '../components/ui/Badges';
import { EmptyState, SkeletonTable } from '../components/ui/Skeleton';
import { formatDate } from '../utils/format';

export default function MyTasksPage() {
  const { refreshAlertCount } = useAuth();
  const toast = useToast();

  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState('');
  const [updatingId, setUpdatingId] = useState(null);

  const loadMyTasks = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ limit: '50', sortBy: 'dueDate', sortOrder: 'asc' });
      if (statusFilter) params.set('status', statusFilter);
      const res = await api.get(`/tasks/my?${params.toString()}`);
      setTasks(res.data.tasks);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to load your tasks'));
    } finally {
      setLoading(false);
    }
  }, [statusFilter, toast]);

  useEffect(() => {
    loadMyTasks();
  }, [loadMyTasks]);

  const handleQuickTransition = async (taskId, nextStatus) => {
    setUpdatingId(taskId);
    try {
      await api.patch(`/tasks/${taskId}/status`, { status: nextStatus });
      toast.success(`Moved task to ${STATUS_META[nextStatus]?.label || nextStatus}`);
      await refreshAlertCount();
      loadMyTasks();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Cannot transition task'));
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">My Tasks</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Every task assigned to you across all active projects
          </p>
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
        >
          <option value="">All Statuses</option>
          {Object.entries(STATUS_META).map(([k, v]) => (
            <option key={k} value={k}>
              {v.label}
            </option>
          ))}
        </select>
      </div>

      {loading ? (
        <SkeletonTable rows={6} />
      ) : tasks.length === 0 ? (
        <EmptyState
          icon={CheckSquare}
          title="No tasks assigned"
          description="You have no tasks matching this filter right now."
        />
      ) : (
        <div className="space-y-3">
          {tasks.map((t) => (
            <div
              key={t.id}
              className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:border-slate-300 transition-colors"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-xs font-semibold">
                    {t.project.key}
                  </span>
                  <Link
                    to={`/tasks/${t.id}`}
                    className="text-sm font-semibold text-slate-900 hover:text-indigo-600"
                  >
                    <span className="font-mono text-xs text-slate-500 mr-1.5">{t.code}</span>
                    {t.title}
                  </Link>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-2.5 text-xs">
                  <StatusBadge status={t.status} />
                  <PriorityBadge priority={t.priority} />
                  <span
                    className={`inline-flex items-center gap-1 ${
                      t.isOverdue ? 'text-rose-600 font-semibold' : 'text-slate-500'
                    }`}
                  >
                    {t.isOverdue ? (
                      <AlertCircle className="w-3.5 h-3.5" />
                    ) : (
                      <Calendar className="w-3.5 h-3.5" />
                    )}
                    {formatDate(t.dueDate)}
                  </span>
                  {t.blockedBy?.some((b) => b.status !== 'DONE') && (
                    <span className="text-amber-700 font-medium">
                      Waiting on {t.blockedBy.filter((b) => b.status !== 'DONE').length} blocker(s)
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {t.allowedTransitions.map((next) => (
                  <button
                    key={next}
                    type="button"
                    disabled={updatingId === t.id}
                    onClick={() => handleQuickTransition(t.id, next)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors disabled:opacity-50 ${
                      next === 'BLOCKED'
                        ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                        : next === 'DONE'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <ArrowRight className="w-3 h-3" />
                    {STATUS_META[next]?.label || next}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
