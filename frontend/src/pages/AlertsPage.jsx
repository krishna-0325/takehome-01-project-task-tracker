import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BellRing, CheckCircle2, Clock, RefreshCw, EyeOff } from 'lucide-react';
import api, { getErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { AvatarStack, PriorityBadge, StatusBadge } from '../components/ui/Badges';
import { EmptyState, SkeletonTable } from '../components/ui/Skeleton';
import { formatDate } from '../utils/format';

export default function AlertsPage() {
  const { refreshAlertCount } = useAuth();
  const toast = useToast();

  const [data, setData] = useState({ activeCount: 0, dismissedCount: 0, alerts: [] });
  const [loading, setLoading] = useState(true);
  const [showDismissed, setShowDismissed] = useState(false);
  const [dismissingId, setDismissingId] = useState(null);

  const loadAlerts = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/alerts');
      setData(res.data);
      await refreshAlertCount();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to load overdue alerts'));
    } finally {
      setLoading(false);
    }
  }, [refreshAlertCount, toast]);

  useEffect(() => {
    loadAlerts();
  }, [loadAlerts]);

  const handleDismiss = async (taskId) => {
    setDismissingId(taskId);
    try {
      await api.post(`/alerts/${taskId}/dismiss`);
      toast.success('Overdue alert dismissed for current due date');
      loadAlerts();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to dismiss alert'));
    } finally {
      setDismissingId(null);
    }
  };

  const visibleAlerts = showDismissed
    ? data.alerts
    : data.alerts.filter((a) => !a.isDismissed);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Overdue Alerts</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Tasks past their due date and not Done. Dismissed alerts automatically reappear if
            their due date changes.
          </p>
        </div>

        <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
          <input
            type="checkbox"
            checked={showDismissed}
            onChange={(e) => setShowDismissed(e.target.checked)}
            className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
          />
          Show dismissed ({data.dismissedCount})
        </label>
      </div>

      {loading ? (
        <SkeletonTable rows={5} />
      ) : visibleAlerts.length === 0 ? (
        <EmptyState
          icon={CheckCircle2}
          title="No active overdue alerts"
          description={
            data.dismissedCount > 0
              ? `All ${data.dismissedCount} overdue alert(s) have been dismissed for their current due dates.`
              : 'Everything is on schedule!'
          }
        />
      ) : (
        <div className="space-y-3">
          {visibleAlerts.map((alert) => (
            <div
              key={alert.taskId}
              className={`bg-white rounded-xl border p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                alert.isDismissed
                  ? 'border-slate-200 opacity-75'
                  : 'border-rose-200 bg-rose-50/15'
              }`}
            >
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-100 text-rose-700 text-xs font-semibold">
                    <Clock className="w-3 h-3" />
                    {alert.daysOverdue}d overdue
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-xs font-semibold">
                    {alert.code}
                  </span>
                  {alert.wasPreviouslyDismissedForOldDate && !alert.isDismissed && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-xs font-medium">
                      <RefreshCw className="w-3 h-3" />
                      Reappeared after due date change
                    </span>
                  )}
                  {alert.isDismissed && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-xs font-medium">
                      <EyeOff className="w-3 h-3" />
                      Dismissed
                    </span>
                  )}
                </div>

                <Link
                  to={`/tasks/${alert.taskId}`}
                  className="block text-base font-semibold text-slate-900 hover:text-indigo-600"
                >
                  {alert.title}
                </Link>

                <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                  <StatusBadge status={alert.status} />
                  <PriorityBadge priority={alert.priority} />
                  <span>Due: {formatDate(alert.dueDate)}</span>
                  <AvatarStack users={alert.assignees} max={3} />
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Link
                  to={`/tasks/${alert.taskId}`}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  View Task
                </Link>
                {alert.canDismiss && !alert.isDismissed && (
                  <button
                    type="button"
                    disabled={dismissingId === alert.taskId}
                    onClick={() => handleDismiss(alert.taskId)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50"
                  >
                    <BellRing className="w-3.5 h-3.5" />
                    {dismissingId === alert.taskId ? 'Dismissing...' : 'Dismiss Alert'}
                  </button>
                )}
                {!alert.canDismiss && (
                  <span className="text-xs text-slate-400 italic">
                    Only assignees can dismiss
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
