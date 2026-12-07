import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Plus,
  Pencil,
  Archive,
  RotateCcw,
  UserPlus,
  UserMinus,
  Calendar,
  AlertCircle,
} from 'lucide-react';
import api, { getErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Avatar, AvatarStack, PriorityBadge, RoleBadge, StatusBadge } from '../components/ui/Badges';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import { SkeletonTable } from '../components/ui/Skeleton';
import { formatDate } from '../utils/format';

export default function ProjectDetailsPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const isManager = user?.role === 'MANAGER';

  const [project, setProject] = useState(null);
  const [tasks, setTasks] = useState([]);
  const [allUsers, setAllUsers] = useState([]);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [loading, setLoading] = useState(true);
  const [memberToRemove, setMemberToRemove] = useState(null);
  const [removing, setRemoving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const requests = [
        api.get(`/projects/${id}`),
        api.get(`/tasks?projectId=${id}&limit=100`),
      ];
      if (isManager) {
        requests.push(api.get('/users'));
      }
      const [projRes, tasksRes, usersRes] = await Promise.all(requests);
      setProject(projRes.data.project);
      setTasks(tasksRes.data.tasks);
      if (usersRes) {
        setAllUsers(usersRes.data.users.filter((u) => u.isActive !== false));
      }
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to load project details'));
    } finally {
      setLoading(false);
    }
  }, [id, isManager, toast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleAddMember = async (e) => {
    e.preventDefault();
    if (!selectedUserId) return;
    try {
      await api.post(`/projects/${id}/members`, { userId: selectedUserId });
      toast.success('Member added to project');
      setSelectedUserId('');
      loadData();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to add member'));
    }
  };

  const handleRemoveMember = async () => {
    if (!memberToRemove) return;
    setRemoving(true);
    try {
      const res = await api.delete(`/projects/${id}/members/${memberToRemove.id}`);
      toast.success(
        `${memberToRemove.name} removed (${res.data.unassignedTaskCount} task assignment(s) cleared)`
      );
      setMemberToRemove(null);
      loadData();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to remove member'));
    } finally {
      setRemoving(false);
    }
  };

  const handleArchiveToggle = async () => {
    try {
      if (project.isArchived) {
        await api.post(`/projects/${id}/restore`);
        toast.success('Project restored');
      } else {
        await api.post(`/projects/${id}/archive`);
        toast.success('Project archived');
      }
      loadData();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to update archive state'));
    }
  };

  if (loading) {
    return <SkeletonTable rows={6} />;
  }

  if (!project) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-6 text-sm text-slate-600">
        Project not found or access denied.
      </div>
    );
  }

  const memberIds = new Set(project.members.map((m) => m.id));
  const availableToAdd = allUsers.filter((u) => !memberIds.has(u.id));

  return (
    <div className="space-y-6">
      <div>
        <Link
          to="/projects"
          className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800 mb-3"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Projects
        </Link>

        <div className="bg-white rounded-xl border border-slate-200 p-6">
          <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="px-2.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-100 text-xs font-semibold">
                  {project.key}
                </span>
                {project.isArchived && (
                  <span className="px-2.5 py-0.5 rounded bg-amber-100 text-amber-800 text-xs font-medium">
                    Archived
                  </span>
                )}
                <span className="text-xs text-slate-500">
                  Owner: <span className="font-medium text-slate-700">{project.owner?.name}</span>
                </span>
              </div>
              <h1 className="mt-2 text-2xl font-bold text-slate-900 tracking-tight">
                {project.name}
              </h1>
              <p className="mt-1.5 text-sm text-slate-600 max-w-3xl">
                {project.description || 'No description provided.'}
              </p>
            </div>

            {isManager && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Link
                  to={`/projects/${id}/edit`}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Edit
                </Link>
                <button
                  type="button"
                  onClick={handleArchiveToggle}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
                >
                  {project.isArchived ? (
                    <>
                      <RotateCcw className="w-3.5 h-3.5 text-emerald-600" />
                      Restore
                    </>
                  ) : (
                    <>
                      <Archive className="w-3.5 h-3.5" />
                      Archive
                    </>
                  )}
                </button>
                {!project.isArchived && (
                  <Link
                    to={`/tasks/new?projectId=${id}`}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700"
                  >
                    <Plus className="w-4 h-4" />
                    Add Task
                  </Link>
                )}
              </div>
            )}
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
            <div>
              <span className="text-xs text-slate-500">Total Tasks</span>
              <div className="font-semibold text-slate-900 text-lg">{project.stats.totalTasks}</div>
            </div>
            <div>
              <span className="text-xs text-slate-500">Open Tasks</span>
              <div className="font-semibold text-slate-900 text-lg">{project.stats.openTasks}</div>
            </div>
            <div>
              <span className="text-xs text-slate-500">Completed</span>
              <div className="font-semibold text-emerald-700 text-lg">{project.stats.doneTasks}</div>
            </div>
            <div>
              <span className="text-xs text-slate-500">Overdue</span>
              <div className="font-semibold text-rose-600 text-lg">{project.stats.overdueTasks}</div>
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Project Tasks */}
        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              Project Tasks ({tasks.length})
            </h2>
            <Link
              to={`/tasks?projectId=${id}`}
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
            >
              Open in All Tasks
            </Link>
          </div>
          {tasks.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No tasks in this project yet.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {tasks.map((t) => (
                <Link
                  key={t.id}
                  to={`/tasks/${t.id}`}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono text-slate-500">{t.code}</span>
                      <span className="text-sm font-medium text-slate-900 truncate">
                        {t.title}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <StatusBadge status={t.status} />
                      <PriorityBadge priority={t.priority} />
                      {t.dueDate && (
                        <span
                          className={`inline-flex items-center gap-1 ${
                            t.isOverdue ? 'text-rose-600 font-medium' : ''
                          }`}
                        >
                          {t.isOverdue ? (
                            <AlertCircle className="w-3 h-3" />
                          ) : (
                            <Calendar className="w-3 h-3" />
                          )}
                          {formatDate(t.dueDate)}
                        </span>
                      )}
                    </div>
                  </div>
                  <div className="shrink-0">
                    <AvatarStack users={t.assignees} max={3} />
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>

        {/* Project Members */}
        <div className="bg-white rounded-xl border border-slate-200 p-5 h-fit">
          <h2 className="text-sm font-semibold text-slate-900 mb-3">
            Project Members ({project.members.length})
          </h2>

          {isManager && availableToAdd.length > 0 && (
            <form onSubmit={handleAddMember} className="flex gap-2 mb-4">
              <select
                value={selectedUserId}
                onChange={(e) => setSelectedUserId(e.target.value)}
                className="flex-1 min-w-0 px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="">Select user to add...</option>
                {availableToAdd.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.role})
                  </option>
                ))}
              </select>
              <button
                type="submit"
                disabled={!selectedUserId}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
              >
                <UserPlus className="w-4 h-4" />
              </button>
            </form>
          )}

          <div className="divide-y divide-slate-100">
            {project.members.map((m) => (
              <div key={m.id} className="py-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Avatar name={m.name} size="md" />
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">{m.name}</div>
                    <div className="flex items-center gap-1.5">
                      <RoleBadge role={m.role} />
                      {m.jobTitle && (
                        <span className="text-xs text-slate-500 truncate">{m.jobTitle}</span>
                      )}
                    </div>
                  </div>
                </div>

                {isManager && m.id !== project.ownerId && (
                  <button
                    type="button"
                    onClick={() => setMemberToRemove(m)}
                    title="Remove from project"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                  >
                    <UserMinus className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(memberToRemove)}
        title={`Remove ${memberToRemove?.name}?`}
        description="Removing this member from the project will automatically unassign them from all tasks in this project and record each unassignment in task history."
        confirmLabel="Remove Member"
        loading={removing}
        onConfirm={handleRemoveMember}
        onCancel={() => setMemberToRemove(null)}
      />
    </div>
  );
}
