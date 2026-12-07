import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FolderKanban,
  Plus,
  Search,
  Archive,
  RotateCcw,
  Users,
  AlertCircle,
  Pencil,
} from 'lucide-react';
import api, { getErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { AvatarStack } from '../components/ui/Badges';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import { EmptyState, SkeletonCard } from '../components/ui/Skeleton';

export default function ProjectsListPage() {
  const { user } = useAuth();
  const toast = useToast();
  const isManager = user?.role === 'MANAGER';

  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [confirmProject, setConfirmProject] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);

  const fetchProjects = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set('search', search.trim());
      if (showArchived) params.set('includeArchived', 'true');
      const res = await api.get(`/projects?${params.toString()}`);
      setProjects(res.data.projects);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to load projects'));
    } finally {
      setLoading(false);
    }
  }, [search, showArchived, toast]);

  useEffect(() => {
    const timer = setTimeout(fetchProjects, 200);
    return () => clearTimeout(timer);
  }, [fetchProjects]);

  const handleToggleArchive = async () => {
    if (!confirmProject) return;
    setActionLoading(true);
    try {
      if (confirmProject.isArchived) {
        await api.post(`/projects/${confirmProject.id}/restore`);
        toast.success(`${confirmProject.name} restored`);
      } else {
        await api.post(`/projects/${confirmProject.id}/archive`);
        toast.success(`${confirmProject.name} archived`);
      }
      setConfirmProject(null);
      fetchProjects();
    } catch (err) {
      toast.error(getErrorMessage(err, 'Action failed'));
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">Projects</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {isManager
              ? 'Manage active client engagements, team membership, and archive status'
              : 'Projects you are assigned to'}
          </p>
        </div>
        {isManager && (
          <Link
            to="/projects/new"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700"
          >
            <Plus className="w-4 h-4" />
            Create Project
          </Link>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search projects by name, key, or description..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        {isManager && (
          <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
              className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            Show archived projects
          </label>
        )}
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : projects.length === 0 ? (
        <EmptyState
          icon={FolderKanban}
          title="No projects found"
          description={
            search
              ? 'Try adjusting your search filter.'
              : isManager
              ? 'Create your first project to organize tasks and team members.'
              : 'You have not been added to any projects yet.'
          }
          action={
            isManager && !search ? (
              <Link
                to="/projects/new"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium"
              >
                <Plus className="w-4 h-4" />
                Create Project
              </Link>
            ) : null
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {projects.map((p) => {
            const pct =
              p.stats.totalTasks > 0
                ? Math.round((p.stats.doneTasks / p.stats.totalTasks) * 100)
                : 0;
            return (
              <div
                key={p.id}
                className={`bg-white rounded-xl border p-5 flex flex-col justify-between transition-colors ${
                  p.isArchived
                    ? 'border-amber-200 bg-amber-50/20'
                    : 'border-slate-200 hover:border-indigo-300'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-100 text-xs font-semibold tracking-wide">
                        {p.key}
                      </span>
                      {p.isArchived && (
                        <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-xs font-medium">
                          Archived
                        </span>
                      )}
                    </div>
                    {isManager && (
                      <div className="flex items-center gap-1">
                        <Link
                          to={`/projects/${p.id}/edit`}
                          title="Edit project"
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </Link>
                        <button
                          type="button"
                          onClick={() => setConfirmProject(p)}
                          title={p.isArchived ? 'Restore project' : 'Archive project'}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                        >
                          {p.isArchived ? (
                            <RotateCcw className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Archive className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    )}
                  </div>

                  <Link to={`/projects/${p.id}`} className="block mt-3 group">
                    <h2 className="text-base font-semibold text-slate-900 group-hover:text-indigo-600 transition-colors">
                      {p.name}
                    </h2>
                    <p className="mt-1 text-sm text-slate-500 line-clamp-2 min-h-[40px]">
                      {p.description || 'No description provided.'}
                    </p>
                  </Link>
                </div>

                <div className="mt-5 pt-4 border-t border-slate-100 space-y-3">
                  <div>
                    <div className="flex items-center justify-between text-xs text-slate-500 mb-1.5">
                      <span>
                        {p.stats.doneTasks}/{p.stats.totalTasks} tasks done
                      </span>
                      <span className="font-medium text-slate-700">{pct}%</span>
                    </div>
                    <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-indigo-600 rounded-full"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-xs text-slate-500">
                      <Users className="w-3.5 h-3.5" />
                      <AvatarStack users={p.members} max={3} />
                    </div>
                    {p.stats.overdueTasks > 0 && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-600">
                        <AlertCircle className="w-3.5 h-3.5" />
                        {p.stats.overdueTasks} overdue
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmProject)}
        title={confirmProject?.isArchived ? 'Restore project?' : 'Archive project?'}
        description={
          confirmProject?.isArchived
            ? `Restoring "${confirmProject?.name}" makes it and its tasks visible in default views again.`
            : `Archiving "${confirmProject?.name}" hides it from default views without deleting any tasks or history.`
        }
        confirmLabel={confirmProject?.isArchived ? 'Restore' : 'Archive'}
        variant={confirmProject?.isArchived ? 'primary' : 'danger'}
        loading={actionLoading}
        onConfirm={handleToggleArchive}
        onCancel={() => setConfirmProject(null)}
      />
    </div>
  );
}
