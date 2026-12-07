import { Link } from 'react-router-dom';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  AreaChart,
  Area,
  Cell,
} from 'recharts';
import {
  CheckSquare,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  FolderKanban,
  ArrowRight,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatRelativeTime } from '../utils/format';

const STATUS_COLORS = {
  BACKLOG: '#94a3b8',
  IN_PROGRESS: '#3b82f6',
  IN_REVIEW: '#8b5cf6',
  BLOCKED: '#f43f5e',
  DONE: '#10b981',
};

export default function MemberDashboard({ data }) {
  const { user } = useAuth();
  const {
    personalKpis,
    tasksByStatus,
    tasksByAssignee,
    completionTrend,
    projectOverview,
    recentActivity,
  } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
            Welcome, {user?.name}
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Your assigned work and metrics across {projectOverview.length} assigned project
            {projectOverview.length === 1 ? '' : 's'}
          </p>
        </div>
        <Link
          to="/my-tasks"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 text-sm font-medium text-white hover:bg-indigo-700"
        >
          Go to My Tasks <ArrowRight className="w-4 h-4" />
        </Link>
      </div>

      {/* Personal KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Link
          to="/my-tasks"
          className="bg-white rounded-xl border border-slate-200 p-5 hover:border-slate-300 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
              My Open Tasks
            </span>
            <div className="p-2 rounded-lg bg-indigo-50 text-indigo-600">
              <CheckSquare className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 text-3xl font-bold text-slate-900">{personalKpis.openTasks}</div>
          <p className="mt-1 text-xs text-slate-500">Currently assigned to you</p>
        </Link>

        <Link
          to="/alerts"
          className="bg-white rounded-xl border border-slate-200 p-5 hover:border-slate-300 transition-colors"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
              My Overdue
            </span>
            <div className="p-2 rounded-lg bg-rose-50 text-rose-600">
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 text-3xl font-bold text-slate-900">{personalKpis.overdueTasks}</div>
          <p className="mt-1 text-xs text-slate-500">Require immediate attention</p>
        </Link>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
              Due This Week
            </span>
            <div className="p-2 rounded-lg bg-amber-50 text-amber-600">
              <CalendarClock className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 text-3xl font-bold text-slate-900">{personalKpis.dueThisWeek}</div>
          <p className="mt-1 text-xs text-slate-500">Your upcoming 7-day deadlines</p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
              Completed (7d)
            </span>
            <div className="p-2 rounded-lg bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 text-3xl font-bold text-slate-900">
            {personalKpis.completedThisWeek}
          </div>
          <p className="mt-1 text-xs text-slate-500">Finished by you this week</p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h2 className="text-sm font-semibold text-slate-900">Project Tasks by Status</h2>
          <p className="text-xs text-slate-500 mb-4">Across your assigned projects</p>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={tasksByStatus} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#64748b' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748b' }} />
                <Tooltip />
                <Bar dataKey="count" name="Tasks" radius={[6, 6, 0, 0]}>
                  {tasksByStatus.map((entry) => (
                    <Cell key={entry.status} fill={STATUS_COLORS[entry.status] || '#6366f1'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h2 className="text-sm font-semibold text-slate-900">8-Week Completion Trend</h2>
          <p className="text-xs text-slate-500 mb-4">Team completions in your projects</p>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={completionTrend} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="weekLabel" tick={{ fontSize: 12, fill: '#64748b' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748b' }} />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="completed"
                  stroke="#4f46e5"
                  strokeWidth={2}
                  fill="#4f46e5"
                  fillOpacity={0.15}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Teammate Workload + Projects & Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <FolderKanban className="w-4 h-4 text-indigo-600" />
              Your Projects
            </h2>
            <Link to="/projects" className="text-xs font-medium text-indigo-600">
              All projects
            </Link>
          </div>
          <div className="space-y-3">
            {projectOverview.map((proj) => (
              <Link
                key={proj.id}
                to={`/projects/${proj.id}`}
                className="block p-3.5 rounded-lg border border-slate-100 hover:border-indigo-200 transition-colors"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 text-xs font-semibold rounded bg-slate-100 text-slate-700">
                      {proj.key}
                    </span>
                    <span className="text-sm font-medium text-slate-900">{proj.name}</span>
                  </div>
                  <span className="text-xs text-slate-500">
                    {proj.openTasks} open
                  </span>
                </div>
              </Link>
            ))}
          </div>

          {tasksByAssignee.length > 0 && (
            <div className="mt-5 pt-4 border-t border-slate-100">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">
                Project Team Load (Open Tasks)
              </h3>
              <div className="space-y-2">
                {tasksByAssignee.slice(0, 5).map((u) => (
                  <div key={u.userId} className="flex items-center justify-between text-xs">
                    <span className="text-slate-700 font-medium">{u.name}</span>
                    <span className="text-slate-500">{u.openCount} open</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-4">Recent Project Activity</h2>
          <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
            {recentActivity.map((item) => (
              <div key={item.id} className="py-2.5 first:pt-0 last:pb-0 text-sm">
                <div className="flex items-baseline justify-between gap-2">
                  <Link
                    to={`/tasks/${item.taskId}`}
                    className="font-medium text-slate-900 hover:text-indigo-600 truncate"
                  >
                    <span className="text-xs font-mono text-slate-500 mr-1.5">{item.taskCode}</span>
                    {item.taskTitle}
                  </Link>
                  <span className="text-xs text-slate-400 shrink-0">
                    {formatRelativeTime(item.createdAt)}
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-0.5">
                  <span className="font-medium">{item.actor.name}</span>{' '}
                  {item.action === 'STATUS_CHANGED'
                    ? `moved ${item.oldValue} → ${item.newValue}`
                    : item.action === 'COMMENTED'
                    ? `commented: "${item.newValue}"`
                    : item.action.toLowerCase().replace('_', ' ')}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
