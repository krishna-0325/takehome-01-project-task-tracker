import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Save } from 'lucide-react';
import api, { getErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatDateInput } from '../utils/format';

export default function TaskFormPage() {
  const { id } = useParams();
  const [searchParams] = useSearchParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const { user, refreshAlertCount } = useAuth();
  const toast = useToast();

  const [projects, setProjects] = useState([]);
  const [projectTasks, setProjectTasks] = useState([]);
  const [form, setForm] = useState({
    projectId: searchParams.get('projectId') || '',
    title: '',
    description: '',
    priority: 'MEDIUM',
    dueDate: '',
    assigneeIds: [],
    blockingTaskIds: [],
  });
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user?.role !== 'MANAGER') {
      navigate('/tasks');
      return;
    }

    const loadInitial = async () => {
      try {
        const projRes = await api.get('/projects');
        const activeProjects = projRes.data.projects;
        setProjects(activeProjects);

        if (isEdit) {
          const taskRes = await api.get(`/tasks/${id}`);
          const t = taskRes.data.task;
          setForm({
            projectId: t.projectId,
            title: t.title,
            description: t.description || '',
            priority: t.priority,
            dueDate: formatDateInput(t.dueDate),
            assigneeIds: t.assignees.map((a) => a.id),
            blockingTaskIds: t.blockedBy.map((b) => b.id),
          });
        } else if (!searchParams.get('projectId') && activeProjects.length > 0) {
          setForm((prev) => ({ ...prev, projectId: activeProjects[0].id }));
        }
      } catch (err) {
        toast.error(getErrorMessage(err, 'Failed to load task form'));
      } finally {
        setLoading(false);
      }
    };

    loadInitial();
  }, [id, isEdit, navigate, searchParams, toast, user]);

  // Load candidate blocking tasks for the selected project (only needed on create; edit uses TaskDetails dependency UI too)
  useEffect(() => {
    if (!form.projectId || isEdit) return;
    api
      .get(`/tasks?projectId=${form.projectId}&limit=100`)
      .then((res) => setProjectTasks(res.data.tasks))
      .catch(() => setProjectTasks([]));
  }, [form.projectId, isEdit]);

  const selectedProject = projects.find((p) => p.id === form.projectId);
  const projectMembers = selectedProject?.members || [];

  const handleProjectChange = (newProjectId) => {
    // Clear assignees/blockers when switching projects because only project members/tasks are valid
    setForm((prev) => ({
      ...prev,
      projectId: newProjectId,
      assigneeIds: [],
      blockingTaskIds: [],
    }));
  };

  const toggleItem = (field, itemId) => {
    setForm((prev) => {
      const exists = prev[field].includes(itemId);
      return {
        ...prev,
        [field]: exists
          ? prev[field].filter((x) => x !== itemId)
          : [...prev[field], itemId],
      };
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (isEdit) {
        await api.patch(`/tasks/${id}`, {
          title: form.title,
          description: form.description,
          priority: form.priority,
          dueDate: form.dueDate || null,
          assigneeIds: form.assigneeIds,
        });
        await refreshAlertCount();
        toast.success('Task updated');
        navigate(`/tasks/${id}`);
      } else {
        const res = await api.post('/tasks', {
          projectId: form.projectId,
          title: form.title,
          description: form.description,
          priority: form.priority,
          dueDate: form.dueDate || null,
          assigneeIds: form.assigneeIds,
          blockingTaskIds: form.blockingTaskIds,
        });
        await refreshAlertCount();
        toast.success(`Task ${res.data.task.code} created`);
        navigate(`/tasks/${res.data.task.id}`);
      }
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to save task'));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div className="h-72 bg-white rounded-xl border border-slate-200 animate-pulse" />;
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <Link
          to={isEdit ? `/tasks/${id}` : '/tasks'}
          className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800 mb-3"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </Link>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
          {isEdit ? 'Edit Task' : 'Create Task'}
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Only members of the chosen project can be assigned to this task
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-xl border border-slate-200 p-6 space-y-5"
      >
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Project</label>
          <select
            required
            disabled={isEdit}
            value={form.projectId}
            onChange={(e) => handleProjectChange(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white disabled:bg-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          >
            <option value="">Select a project...</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                [{p.key}] {p.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Task Title</label>
          <input
            type="text"
            required
            minLength={2}
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            placeholder="Implement webhook retry backoff"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Description</label>
          <textarea
            rows={4}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="Acceptance criteria, technical context, links..."
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Priority</label>
            <select
              value={form.priority}
              onChange={(e) => setForm({ ...form, priority: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Due Date <span className="text-slate-400 font-normal">(optional)</span>
            </label>
            <input
              type="date"
              value={form.dueDate}
              onChange={(e) => setForm({ ...form, dueDate: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-2">
            Assignees ({projectMembers.length} project members available)
          </label>
          {projectMembers.length === 0 ? (
            <p className="text-xs text-slate-500">Select a project with members to assign.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto p-1">
              {projectMembers.map((m) => {
                const checked = form.assigneeIds.includes(m.id);
                return (
                  <label
                    key={m.id}
                    className={`flex items-center gap-2.5 p-2 rounded-lg border text-sm cursor-pointer ${
                      checked
                        ? 'border-indigo-300 bg-indigo-50/40'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleItem('assigneeIds', m.id)}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    <div className="min-w-0">
                      <div className="font-medium text-slate-900 truncate">{m.name}</div>
                      <div className="text-xs text-slate-500 truncate">{m.jobTitle || m.role}</div>
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </div>

        {!isEdit && projectTasks.length > 0 && (
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">
              Blocked By (same-project dependencies)
            </label>
            <div className="max-h-44 overflow-y-auto space-y-1.5 border border-slate-200 rounded-lg p-2.5">
              {projectTasks.map((pt) => {
                const checked = form.blockingTaskIds.includes(pt.id);
                return (
                  <label
                    key={pt.id}
                    className="flex items-center gap-2.5 text-sm cursor-pointer py-1 px-1.5 rounded hover:bg-slate-50"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleItem('blockingTaskIds', pt.id)}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    <span className="font-mono text-xs text-slate-500">{pt.code}</span>
                    <span className="text-slate-800 truncate flex-1">{pt.title}</span>
                    <span className="text-xs text-slate-400">{pt.status}</span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        <div className="pt-2 flex items-center justify-end gap-2.5">
          <Link
            to={isEdit ? `/tasks/${id}` : '/tasks'}
            className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 disabled:opacity-60"
          >
            <Save className="w-4 h-4" />
            {submitting ? 'Saving...' : isEdit ? 'Save Task' : 'Create Task'}
          </button>
        </div>
      </form>
    </div>
  );
}
