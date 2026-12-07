import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Pencil,
  Trash2,
  Calendar,
  AlertCircle,
  Link2,
  MessageSquare,
  History,
  Send,
  Plus,
  X,
  Lock,
} from 'lucide-react';
import api, { getErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Avatar, PriorityBadge, StatusBadge, STATUS_META } from '../components/ui/Badges';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import { SkeletonTable } from '../components/ui/Skeleton';
import { formatDate, formatRelativeTime } from '../utils/format';

export default function TaskDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, refreshAlertCount } = useAuth();
  const toast = useToast();
  const isManager = user?.role === 'MANAGER';

  const [task, setTask] = useState(null);
  const [history, setHistory] = useState([]);
  const [projectTasks, setProjectTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [transitioning, setTransitioning] = useState(false);

  const [commentBody, setCommentBody] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  const [selectedBlockerId, setSelectedBlockerId] = useState('');
  const [addingDep, setAddingDep] = useState(false);

  const [deleteConfirm, setDeleteConfirm] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const loadTask = useCallback(async () => {
    setLoading(true);
    try {
      const [taskRes, histRes] = await Promise.all([
        api.get(`/tasks/${id}`),
        api.get(`/tasks/${id}/history`),
      ]);
      const loadedTask = taskRes.data.task;
      setTask(loadedTask);
      setHistory(histRes.data.history);

      if (isManager) {
        const ptRes = await api.get(`/tasks?projectId=${loadedTask.projectId}&limit=100`);
        setProjectTasks(ptRes.data.tasks);
      }
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to load task details'));
    } finally {
      setLoading(false);
    }
  }, [id, isManager, toast]);

  useEffect(() => {
    loadTask();
  }, [loadTask]);

  const handleStatusTransition = async (targetStatus) => {
    setTransitioning(true);
    try {
      const res = await api.patch(`/tasks/${id}/status`, { status: targetStatus });
      setTask(res.data.task);
      const histRes = await api.get(`/tasks/${id}/history`);
      setHistory(histRes.data.history);
      await refreshAlertCount();
      toast.success(`Status updated to ${STATUS_META[targetStatus]?.label || targetStatus}`);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Transition rejected'));
    } finally {
      setTransitioning(false);
    }
  };

  const handleAddComment = async (e) => {
    e.preventDefault();
    if (!commentBody.trim()) return;
    setPostingComment(true);
    try {
      await api.post(`/tasks/${id}/comments`, { body: commentBody.trim() });
      setCommentBody('');
      const histRes = await api.get(`/tasks/${id}/history`);
      setHistory(histRes.data.history);
      toast.success('Comment posted');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to post comment'));
    } finally {
      setPostingComment(false);
    }
  };

  const handleAddDependency = async (e) => {
    e.preventDefault();
    if (!selectedBlockerId) return;
    setAddingDep(true);
    try {
      const res = await api.post(`/tasks/${id}/dependencies`, {
        blockingTaskId: selectedBlockerId,
      });
      setTask(res.data.task);
      setSelectedBlockerId('');
      const histRes = await api.get(`/tasks/${id}/history`);
      setHistory(histRes.data.history);
      toast.success('Blocking dependency added');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to add dependency'));
    } finally {
      setAddingDep(false);
    }
  };

  const handleRemoveDependency = async (blockingTaskId) => {
    try {
      const res = await api.delete(`/tasks/${id}/dependencies/${blockingTaskId}`);
      setTask(res.data.task);
      const histRes = await api.get(`/tasks/${id}/history`);
      setHistory(histRes.data.history);
      toast.success('Dependency removed');
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to remove dependency'));
    }
  };

  const handleDeleteTask = async () => {
    setDeleting(true);
    try {
      await api.delete(`/tasks/${id}`);
      await refreshAlertCount();
      toast.success('Task deleted');
      navigate(`/projects/${task.projectId}`);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to delete task'));
    } finally {
      setDeleting(false);
    }
  };

  if (loading) return <SkeletonTable rows={6} />;

  if (!task) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-6 text-sm text-slate-600">
        Task not found or you do not have access.
      </div>
    );
  }

  const incompleteBlockers = task.blockedBy.filter((b) => b.status !== 'DONE');
  const existingBlockerIds = new Set([task.id, ...task.blockedBy.map((b) => b.id)]);
  const candidateBlockers = projectTasks.filter((pt) => !existingBlockerIds.has(pt.id));

  return (
    <div className="space-y-6">
      <div>
        <Link
          to={`/projects/${task.projectId}`}
          className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800 mb-3"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to {task.project.name}
        </Link>

        <div className="bg-white rounded-xl border border-slate-200 p-6">
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-mono text-xs font-semibold">
                  {task.code}
                </span>
                <StatusBadge status={task.status} />
                <PriorityBadge priority={task.priority} />
                {task.status === 'BLOCKED' && task.previousStatus && (
                  <span className="text-xs text-rose-600 font-medium">
                    Blocked from {STATUS_META[task.previousStatus]?.label}
                  </span>
                )}
              </div>
              <h1 className="text-2xl font-bold text-slate-900 tracking-tight">{task.title}</h1>
            </div>

            {isManager && (
              <div className="flex items-center gap-2 shrink-0">
                <Link
                  to={`/tasks/${id}/edit`}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit
                </Link>
                <button
                  type="button"
                  onClick={() => setDeleteConfirm(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-rose-200 bg-rose-50 text-sm font-medium text-rose-700 hover:bg-rose-100"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              </div>
            )}
          </div>

          <p className="mt-4 text-sm text-slate-700 whitespace-pre-line leading-relaxed">
            {task.description || 'No description provided.'}
          </p>

          {/* Legal Lifecycle Transitions */}
          <div className="mt-6 pt-5 border-t border-slate-100">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2.5">
              Legal Workflow Transitions
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              {task.allowedTransitions.map((next) => {
                const blockedFromDone = next === 'DONE' && incompleteBlockers.length > 0;
                return (
                  <button
                    key={next}
                    type="button"
                    disabled={transitioning}
                    onClick={() => handleStatusTransition(next)}
                    className={`px-3.5 py-2 rounded-lg text-sm font-medium border transition-colors disabled:opacity-50 ${
                      next === 'DONE'
                        ? blockedFromDone
                          ? 'border-amber-200 bg-amber-50 text-amber-800 hover:bg-amber-100'
                          : 'border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700'
                        : next === 'BLOCKED'
                        ? 'border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                        : 'border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100'
                    }`}
                  >
                    Move to {STATUS_META[next]?.label || next}
                  </button>
                );
              })}
            </div>
            {incompleteBlockers.length > 0 && task.status === 'IN_REVIEW' && (
              <p className="mt-2 text-xs text-amber-700 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                Cannot complete until {incompleteBlockers.length} blocking task(s) are Done.
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Columns: Activity Timeline + Comments */}
        <div className="lg:col-span-2 space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                <History className="w-4 h-4 text-indigo-600" />
                Immutable Activity & Comment Timeline
              </h2>
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                <Lock className="w-3 h-3" /> Append-only
              </span>
            </div>

            <div className="space-y-4">
              {history.map((entry) => (
                <div key={entry.id} className="flex items-start gap-3">
                  <Avatar name={entry.actor.name} size="sm" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900">
                        {entry.actor.name}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {formatRelativeTime(entry.createdAt)}
                      </span>
                    </div>

                    {entry.action === 'COMMENTED' ? (
                      <div className="mt-1 rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-sm text-slate-800 whitespace-pre-line">
                        {entry.newValue}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-600 mt-0.5">
                        {entry.action === 'CREATED' && 'Created this task in Backlog'}
                        {entry.action === 'STATUS_CHANGED' && (
                          <>
                            Changed status from{' '}
                            <span className="font-medium text-slate-800">{entry.oldValue}</span> to{' '}
                            <span className="font-medium text-slate-800">{entry.newValue}</span>
                          </>
                        )}
                        {entry.action === 'FIELD_UPDATED' && (
                          <>
                            Updated <span className="font-medium">{entry.field}</span>:{' '}
                            <span className="line-through text-slate-400">{entry.oldValue}</span> →{' '}
                            <span className="font-medium text-slate-800">{entry.newValue}</span>
                          </>
                        )}
                        {entry.action === 'ASSIGNED' && (
                          <>
                            Assigned <span className="font-medium text-slate-800">{entry.newValue}</span>
                          </>
                        )}
                        {entry.action === 'UNASSIGNED' && (
                          <>
                            Unassigned{' '}
                            <span className="font-medium text-slate-800">{entry.oldValue}</span>
                            {entry.newValue ? ` (${entry.newValue})` : ''}
                          </>
                        )}
                        {entry.action === 'DEPENDENCY_ADDED' && (
                          <>
                            Added blocker{' '}
                            <span className="font-medium text-slate-800">{entry.newValue}</span>
                          </>
                        )}
                        {entry.action === 'DEPENDENCY_REMOVED' && (
                          <>
                            Removed blocker{' '}
                            <span className="font-medium text-slate-800">{entry.oldValue}</span>
                          </>
                        )}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Add Comment */}
            <form onSubmit={handleAddComment} className="mt-6 pt-4 border-t border-slate-100">
              <label className="block text-xs font-medium text-slate-600 mb-2 flex items-center gap-1.5">
                <MessageSquare className="w-3.5 h-3.5" />
                Add Comment (cannot be edited or deleted once posted)
              </label>
              <div className="flex gap-2">
                <textarea
                  rows={2}
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                  placeholder="Write an update or question for the team..."
                  className="flex-1 px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="submit"
                  disabled={postingComment || !commentBody.trim()}
                  className="self-end inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  Post
                </button>
              </div>
            </form>
          </div>
        </div>

        {/* Right Column: Metadata + Dependencies */}
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 text-sm">
            <h2 className="text-sm font-semibold text-slate-900">Details</h2>

            <div className="flex items-center justify-between">
              <span className="text-slate-500">Due Date</span>
              <span
                className={`inline-flex items-center gap-1 font-medium ${
                  task.isOverdue ? 'text-rose-600' : 'text-slate-900'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                {formatDate(task.dueDate)}
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-500">Created By</span>
              <span className="font-medium text-slate-900">{task.createdBy?.name}</span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-500">Created</span>
              <span className="text-slate-700">{formatDate(task.createdAt)}</span>
            </div>

            <div className="pt-3 border-t border-slate-100">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                Assignees ({task.assignees.length})
              </div>
              {task.assignees.length === 0 ? (
                <p className="text-xs text-slate-500">Unassigned</p>
              ) : (
                <div className="space-y-2">
                  {task.assignees.map((a) => (
                    <div key={a.id} className="flex items-center gap-2">
                      <Avatar name={a.name} size="sm" />
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-slate-900 truncate">{a.name}</div>
                        <div className="text-[11px] text-slate-500 truncate">{a.jobTitle}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Dependencies */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <Link2 className="w-4 h-4 text-indigo-600" />
              Dependencies
            </h2>

            <div>
              <div className="text-xs font-medium text-slate-500 mb-2">
                Blocked By ({task.blockedBy.length})
              </div>
              {task.blockedBy.length === 0 ? (
                <p className="text-xs text-slate-400">No blocking tasks</p>
              ) : (
                <div className="space-y-2">
                  {task.blockedBy.map((b) => (
                    <div
                      key={b.id}
                      className="flex items-center justify-between gap-2 p-2 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                    >
                      <Link
                        to={`/tasks/${b.id}`}
                        className="min-w-0 flex-1 hover:text-indigo-600 truncate"
                      >
                        <span className="font-mono font-semibold mr-1">{b.code}</span>
                        <span>{b.title}</span>
                      </Link>
                      <StatusBadge status={b.status} />
                      {isManager && (
                        <button
                          type="button"
                          onClick={() => handleRemoveDependency(b.id)}
                          className="text-slate-400 hover:text-rose-600"
                          title="Remove dependency"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {isManager && candidateBlockers.length > 0 && (
              <form onSubmit={handleAddDependency} className="flex gap-1.5 pt-2 border-t border-slate-100">
                <select
                  value={selectedBlockerId}
                  onChange={(e) => setSelectedBlockerId(e.target.value)}
                  className="flex-1 min-w-0 px-2 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                >
                  <option value="">Add blocking task...</option>
                  {candidateBlockers.map((pt) => (
                    <option key={pt.id} value={pt.id}>
                      {pt.code}: {pt.title}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={!selectedBlockerId || addingDep}
                  className="px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-medium hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </form>
            )}

            {task.blocking.length > 0 && (
              <div className="pt-3 border-t border-slate-100">
                <div className="text-xs font-medium text-slate-500 mb-2">
                  Blocking ({task.blocking.length})
                </div>
                <div className="space-y-1.5">
                  {task.blocking.map((b) => (
                    <Link
                      key={b.id}
                      to={`/tasks/${b.id}`}
                      className="block p-2 rounded-lg bg-slate-50 border border-slate-200 text-xs hover:border-indigo-300 truncate"
                    >
                      <span className="font-mono font-semibold mr-1">{b.code}</span>
                      {b.title}
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={deleteConfirm}
        title="Delete this task?"
        description={`Deleting ${task.code} ("${task.title}") permanently removes the task, its comments, and its history.`}
        confirmLabel="Delete Task"
        loading={deleting}
        onConfirm={handleDeleteTask}
        onCancel={() => setDeleteConfirm(false)}
      />
    </div>
  );
}
