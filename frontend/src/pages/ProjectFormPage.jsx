import { useEffect, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { ArrowLeft, Save } from 'lucide-react';
import api, { getErrorMessage } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

export default function ProjectFormPage() {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const { user } = useAuth();
  const toast = useToast();

  const [users, setUsers] = useState([]);
  const [form, setForm] = useState({
    key: '',
    name: '',
    description: '',
    ownerId: user?.id || '',
    memberIds: [],
  });
  const [loading, setLoading] = useState(isEdit);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user?.role !== 'MANAGER') {
      navigate('/projects');
      return;
    }

    const load = async () => {
      try {
        const usersRes = await api.get('/users');
        setUsers(usersRes.data.users.filter((u) => u.isActive !== false));

        if (isEdit) {
          const projRes = await api.get(`/projects/${id}`);
          const p = projRes.data.project;
          setForm({
            key: p.key,
            name: p.name,
            description: p.description || '',
            ownerId: p.ownerId,
            memberIds: p.members.map((m) => m.id),
          });
        } else {
          setForm((prev) => ({ ...prev, ownerId: user.id }));
        }
      } catch (err) {
        toast.error(getErrorMessage(err, 'Failed to load project form'));
      } finally {
        setLoading(false);
      }
    };

    load();
  }, [id, isEdit, navigate, toast, user]);

  const toggleMember = (uid) => {
    setForm((prev) => {
      const exists = prev.memberIds.includes(uid);
      return {
        ...prev,
        memberIds: exists
          ? prev.memberIds.filter((m) => m !== uid)
          : [...prev.memberIds, uid],
      };
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      if (isEdit) {
        await api.patch(`/projects/${id}`, {
          key: form.key,
          name: form.name,
          description: form.description,
          ownerId: form.ownerId,
        });
        toast.success('Project updated');
        navigate(`/projects/${id}`);
      } else {
        const res = await api.post('/projects', {
          key: form.key,
          name: form.name,
          description: form.description,
          ownerId: form.ownerId,
          memberIds: form.memberIds,
        });
        toast.success('Project created');
        navigate(`/projects/${res.data.project.id}`);
      }
    } catch (err) {
      toast.error(getErrorMessage(err, 'Failed to save project'));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div className="h-64 bg-white rounded-xl border border-slate-200 animate-pulse" />;
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <Link
          to={isEdit ? `/projects/${id}` : '/projects'}
          className="inline-flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-800 mb-3"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </Link>
        <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
          {isEdit ? 'Edit Project' : 'Create Project'}
        </h1>
        <p className="text-sm text-slate-500 mt-0.5">
          {isEdit
            ? 'Update project details or change project ownership'
            : 'Set up a new client project with a short unique key and initial team members'}
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="bg-white rounded-xl border border-slate-200 p-6 space-y-5"
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Project Key
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={10}
              value={form.key}
              onChange={(e) => setForm({ ...form, key: e.target.value.toUpperCase() })}
              placeholder="ACME"
              className="w-full px-3 py-2 text-sm uppercase border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <p className="mt-1 text-xs text-slate-400">2–10 alphanumeric chars</p>
          </div>

          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Project Name
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Acme Client Portal Redesign"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Description</label>
          <textarea
            rows={4}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="Scope, goals, and key client deliverables..."
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Project Owner</label>
          <select
            value={form.ownerId}
            onChange={(e) => setForm({ ...form, ownerId: e.target.value })}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-white"
          >
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name} ({u.role})
              </option>
            ))}
          </select>
        </div>

        {!isEdit && (
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">
              Initial Project Members
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-56 overflow-y-auto p-1">
              {users.map((u) => {
                const checked = form.memberIds.includes(u.id) || u.id === form.ownerId;
                const isOwner = u.id === form.ownerId;
                return (
                  <label
                    key={u.id}
                    className={`flex items-center gap-2.5 p-2.5 rounded-lg border text-sm cursor-pointer ${
                      checked
                        ? 'border-indigo-300 bg-indigo-50/40'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={isOwner}
                      onChange={() => toggleMember(u.id)}
                      className="rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-slate-900 truncate">{u.name}</div>
                      <div className="text-xs text-slate-500 truncate">
                        {u.jobTitle || u.role}
                        {isOwner ? ' (Owner)' : ''}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        <div className="pt-2 flex items-center justify-end gap-2.5">
          <Link
            to={isEdit ? `/projects/${id}` : '/projects'}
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
            {submitting ? 'Saving...' : isEdit ? 'Save Changes' : 'Create Project'}
          </button>
        </div>
      </form>
    </div>
  );
}
