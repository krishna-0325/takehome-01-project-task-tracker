import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Search,
  Download,
  Plus,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  Calendar,
  CheckCircle2,
  XCircle,
  X,
  ListChecks,
} from 'lucide-react';
import api, { getErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { AvatarStack, PriorityBadge, StatusBadge, STATUS_META } from '../components/ui/Badges';
import { EmptyState, SkeletonTable } from '../components/ui/Skeleton';
import { formatDate } from '../utils/format';

export default function AllTasksPage() {
  const { user, refreshAlertCount } = useAuth();
  const toast = useToast();
  const isManager = user?.role === 'MANAGER';
  const [searchParams, setSearchParams] = useSearchParams();

  const [tasks, setTasks] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: 15, total: 0, totalPages: 1 });
  const [projects, setProjects] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);

  const [filters, setFilters] = useState({
    search: searchParams.get('search') || '',
    projectId: searchParams.get('projectId') || '',
    status: searchParams.get('status') || '',
    assigneeId: searchParams.get('assigneeId') || '',
    priority: searchParams.get('priority') || '',
    overdue: searchParams.get('overdue') === 'true',
    sortBy: searchParams.get('sortBy') || 'updatedAt',
    sortOrder: searchParams.get('sortOrder') || 'desc',
    page: Number(searchParams.get('page')) || 1,
  });

  // Bulk selection state
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkOp, setBulkOp] = useState('STATUS');
  const [bulkStatus, setBulkStatus] = useState('IN_PROGRESS');
  const [bulkDueDate, setBulkDueDate] = useState('');
  const [bulkAssigneeMode, setBulkAssigneeMode] = useState('ADD');
  const [bulkAssigneeIds, setBulkAssigneeIds] = useState([]);
  const [bulkSubmitting, setBulkSubmitting] = useState(false);
  const [bulkResult, setBulkResult] = useState(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    Promise.all([api.get('/projects'), api.get('/users')])
      .then(([projRes, usersRes]) => {
        setProjects(projRes.data.projects);
        setUsers(usersRes.data.users);
      })
      .catch(() => {});
  }, []);

  const buildQueryParams = useCallback((f) => {
    const params = new URLSearchParams();
    if (f.search.trim()) params.set('search', f.search.trim());
    if (f.projectId) params.set('projectId', f.projectId);
    if (f.status) params.set('status', f.status);
    if (f.assigneeId) params.set('assigneeId', f.assigneeId);
    if (f.priority) params.set('priority', f.priority);
    if (f.overdue) params.set('overdue', 'true');
    params.set('sortBy', f.sortBy);
    params.set('sortOrder', f.sortOrder);
    params.set('page', String(f.page));
    params.set('limit', '15');
    return params;
  }, []);

  const fetchTasks = useCallback(async () => {
    setLoading(true);
    try {
      const params = buildQueryParams(filters);
      const res = await api.get(`/tasks?${params.toString()}`);
      setTasks(res.data.tasks);
      setPagination(res.data.pagination);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to fetch tasks'));
    } finally {
      setLoading(false);
    }
  }, [buildQueryParams, filters, toast]);

  useEffect(() => {
    const timer = setTimeout(fetchTasks, 180);
    return () => clearTimeout(timer);
  }, [fetchTasks]);

  const updateFilter = (key, value) => {
    setFilters((prev) => {
      const next = { ...prev, [key]: value, page: key === 'page' ? value : 1 };
      const params = buildQueryParams(next);
      params.delete('limit');
      setSearchParams(params, { replace: true });
      return next;
    });
  };

  const clearFilters = () => {
    const reset = {
      search: '',
      projectId: '',
      status: '',
      assigneeId: '',
      priority: '',
      overdue: false,
      sortBy: 'updatedAt',
      sortOrder: 'desc',
      page: 1,
    };
    setFilters(reset);
    setSearchParams({}, { replace: true });
  };

  const toggleSelectAll = () => {
    const pageIds = tasks.map((t) => t.id);
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])));
    }
  };

  const toggleSelectOne = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleBulkSubmit = async () => {
    if (selectedIds.length === 0) return;
    setBulkSubmitting(true);
    try {
      const payload = {
        taskIds: selectedIds,
        operation: bulkOp,
      };
      if (bulkOp === 'STATUS') payload.status = bulkStatus;
      if (bulkOp === 'DUE_DATE') payload.dueDate = bulkDueDate || null;
      if (bulkOp === 'ASSIGNEES') {
        payload.assigneeIds = bulkAssigneeIds;
        payload.mode = bulkAssigneeMode;
      }

      const res = await api.post('/tasks/bulk', payload);
      setBulkResult(res.data);
      await refreshAlertCount();
      fetchTasks();
      setSelectedIds([]);
    } catch (err) {
      toast.error(getErrorMessage(err, 'Bulk operation failed'));
    } finally {
      setBulkSubmitting(false);
    }
  };

  const handleExportCsv = async () => {
    setExporting(true);
    try {
      const params = buildQueryParams(filters);
      params.delete('page');
      params.delete('limit');
      const res = await api.get(`/tasks/export?${params.toString()}`, {
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'text/csv' }));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `tasks-export-${new Date().toISOString().slice(0, 10)}.csv`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
      toast.success('CSV exported');
    } catch (err) {
      toast.error(getErrorMessage(err, 'CSV export failed'));
    } finally {
      setExporting(false);
    }
  };

  const hasActiveFilters =
    filters.search ||
    filters.projectId ||
    filters.status ||
    filters.assigneeId ||
    filters.priority ||
    filters.overdue;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">All Tasks</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Server-side search, filtering, sorting, bulk actions, and CSV export
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={exporting}
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            {exporting ? 'Exporting...' : 'Export CSV'}
          </button>
          {isManager && (
            <Link
              to="/tasks/new"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700"
            >
              <Plus className="w-4 h-4" />
              New Task
            </Link>
          )}
        </div>
      </div>

      {/* Filters Toolbar */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-4 relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filters.search}
              onChange={(e) => updateFilter('search', e.target.value)}
              placeholder="Search title or description..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="md:col-span-2">
            <select
              value={filters.projectId}
              onChange={(e) => updateFilter('projectId', e.target.value)}
              className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="">All Projects</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  [{p.key}] {p.name}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={filters.status}
              onChange={(e) => updateFilter('status', e.target.value)}
              className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="">All Statuses</option>
              {Object.entries(STATUS_META).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={filters.priority}
              onChange={(e) => updateFilter('priority', e.target.value)}
              className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="">All Priorities</option>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <select
              value={filters.assigneeId}
              onChange={(e) => updateFilter('assigneeId', e.target.value)}
              className="w-full px-2.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="">All Assignees</option>
              <option value="unassigned">Unassigned</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={filters.overdue}
                onChange={(e) => updateFilter('overdue', e.target.checked)}
                className="rounded border-slate-300 text-rose-600 focus:ring-rose-500"
              />
              Overdue only
            </label>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
              >
                Clear filters
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 text-sm">
            <span className="text-xs text-slate-500">Sort by:</span>
            <select
              value={filters.sortBy}
              onChange={(e) => updateFilter('sortBy', e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="updatedAt">Last Updated</option>
              <option value="dueDate">Due Date</option>
              <option value="priority">Priority</option>
            </select>
            <select
              value={filters.sortOrder}
              onChange={(e) => updateFilter('sortOrder', e.target.value)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="desc">Descending</option>
              <option value="asc">Ascending</option>
            </select>
          </div>
        </div>
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="px-2.5 py-0.5 rounded-full bg-indigo-600 text-white text-xs font-semibold">
              {selectedIds.length} selected
            </span>
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="text-xs text-indigo-700 hover:underline"
            >
              Clear selection
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={bulkOp}
              onChange={(e) => setBulkOp(e.target.value)}
              className="px-2.5 py-1.5 text-sm bg-white border border-indigo-200 rounded-lg"
            >
              <option value="STATUS">Update Status</option>
              {isManager && <option value="ASSIGNEES">Change Assignees</option>}
              {isManager && <option value="DUE_DATE">Update Due Date</option>}
            </select>

            {bulkOp === 'STATUS' && (
              <select
                value={bulkStatus}
                onChange={(e) => setBulkStatus(e.target.value)}
                className="px-2.5 py-1.5 text-sm bg-white border border-indigo-200 rounded-lg"
              >
                {Object.entries(STATUS_META).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>
            )}

            {bulkOp === 'DUE_DATE' && (
              <input
                type="date"
                value={bulkDueDate}
                onChange={(e) => setBulkDueDate(e.target.value)}
                className="px-2.5 py-1.5 text-sm bg-white border border-indigo-200 rounded-lg"
              />
            )}

            {bulkOp === 'ASSIGNEES' && (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={bulkAssigneeMode}
                  onChange={(e) => setBulkAssigneeMode(e.target.value)}
                  className="px-2.5 py-1.5 text-sm bg-white border border-indigo-200 rounded-lg"
                >
                  <option value="ADD">Add</option>
                  <option value="SET">Replace with</option>
                  <option value="REMOVE">Remove</option>
                </select>
                <select
                  multiple
                  value={bulkAssigneeIds}
                  onChange={(e) =>
                    setBulkAssigneeIds(
                      Array.from(e.target.selectedOptions, (opt) => opt.value)
                    )
                  }
                  className="px-2 py-1 text-xs bg-white border border-indigo-200 rounded-lg h-16 min-w-[160px]"
                >
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              disabled={bulkSubmitting}
              onClick={handleBulkSubmit}
              className="px-3.5 py-1.5 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700 disabled:opacity-50"
            >
              {bulkSubmitting ? 'Applying...' : 'Apply to Selected'}
            </button>
          </div>
        </div>
      )}

      {/* Task Table */}
      {loading ? (
        <SkeletonTable rows={8} />
      ) : tasks.length === 0 ? (
        <EmptyState
          icon={ListChecks}
          title="No matching tasks"
          description="Try broadening your search or clearing active filters."
          action={
            hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium"
              >
                Reset Filters
              </button>
            )
          }
        />
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3 pl-4 pr-2 w-10">
                    <input
                      type="checkbox"
                      checked={
                        tasks.length > 0 && tasks.every((t) => selectedIds.includes(t.id))
                      }
                      onChange={toggleSelectAll}
                      className="rounded border-slate-300 text-indigo-600"
                      aria-label="Select all tasks on page"
                    />
                  </th>
                  <th className="py-3 px-3">Task</th>
                  <th className="py-3 px-3">Project</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3">Priority</th>
                  <th className="py-3 px-3">Due Date</th>
                  <th className="py-3 px-3">Assignees</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {tasks.map((t) => (
                  <tr
                    key={t.id}
                    className={`hover:bg-slate-50/80 transition-colors ${
                      selectedIds.includes(t.id) ? 'bg-indigo-50/30' : ''
                    }`}
                  >
                    <td className="py-3 pl-4 pr-2">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(t.id)}
                        onChange={() => toggleSelectOne(t.id)}
                        className="rounded border-slate-300 text-indigo-600"
                      />
                    </td>
                    <td className="py-3 px-3 max-w-md">
                      <Link
                        to={`/tasks/${t.id}`}
                        className="font-medium text-slate-900 hover:text-indigo-600 block truncate"
                      >
                        <span className="font-mono text-xs text-slate-500 mr-2">{t.code}</span>
                        {t.title}
                      </Link>
                      {t.blockedBy?.some((b) => b.status !== 'DONE') && (
                        <span className="text-[11px] text-amber-700">
                          Blocked by {t.blockedBy.filter((b) => b.status !== 'DONE').length}{' '}
                          incomplete task(s)
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <Link
                        to={`/projects/${t.project.id}`}
                        className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-xs font-medium hover:bg-slate-200"
                      >
                        {t.project.key}
                      </Link>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <StatusBadge status={t.status} />
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <PriorityBadge priority={t.priority} />
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 text-xs ${
                          t.isOverdue ? 'text-rose-600 font-semibold' : 'text-slate-600'
                        }`}
                      >
                        {t.isOverdue ? (
                          <AlertCircle className="w-3.5 h-3.5" />
                        ) : (
                          <Calendar className="w-3.5 h-3.5 text-slate-400" />
                        )}
                        {formatDate(t.dueDate)}
                      </span>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      <AvatarStack users={t.assignees} max={3} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-600">
            <span>
              Showing{' '}
              <span className="font-semibold text-slate-900">
                {(pagination.page - 1) * pagination.limit + 1}
              </span>
              –
              <span className="font-semibold text-slate-900">
                {Math.min(pagination.page * pagination.limit, pagination.total)}
              </span>{' '}
              of <span className="font-semibold text-slate-900">{pagination.total}</span> matching
              tasks
            </span>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={pagination.page <= 1}
                onClick={() => updateFilter('page', pagination.page - 1)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Prev
              </button>
              <span className="px-2 font-medium">
                Page {pagination.page} of {pagination.totalPages}
              </span>
              <button
                type="button"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => updateFilter('page', pagination.page + 1)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-40"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Per-Task Results Modal */}
      {bulkResult && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl max-w-lg w-full overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-semibold text-slate-900">Bulk Action Report</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {bulkResult.summary.succeeded} succeeded, {bulkResult.summary.failed} rejected out
                  of {bulkResult.summary.total} task(s)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBulkResult(null)}
                className="text-slate-400 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 max-h-80 overflow-y-auto divide-y divide-slate-100">
              {bulkResult.results.map((r) => (
                <div key={r.taskId} className="py-2.5 flex items-start gap-2.5 text-sm">
                  {r.success ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="font-medium text-slate-900">
                      {r.code ? `${r.code} — ` : ''}
                      {r.title || r.taskId}
                    </div>
                    {r.success ? (
                      <p className="text-xs text-emerald-700">Updated successfully</p>
                    ) : (
                      <p className="text-xs text-rose-600">{r.error}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end">
              <button
                type="button"
                onClick={() => setBulkResult(null)}
                className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white text-sm font-medium hover:bg-indigo-700"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
