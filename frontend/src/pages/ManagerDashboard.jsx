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
  Legend,
} from 'recharts';
import {
  FolderKanban,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  ListTodo,
  ArrowRight,
  Plus,
} from 'lucide-react';
import { formatRelativeTime } from '../utils/format';

const STATUS_COLORS = {
  BACKLOG: '#94a3b8',
  IN_PROGRESS: '#3b82f6',
  IN_REVIEW: '#8b5cf6',
  BLOCKED: '#f43f5e',
  DONE: '#10b981',
};

function KpiCard({ title, value, subtitle, icon: Icon, tone = 'slate', to }) {
  const toneStyles = {
    indigo: 'bg-indigo-50 text-indigo-600',
    rose: 'bg-rose-50 text-rose-600',
    amber: 'bg-amber-50 text-amber-600',
    emerald: 'bg-emerald-50 text-emerald-600',
    slate: 'bg-slate-100 text-slate-600',
  };

  const content = (
    <div className="bg-white rounded-xl border border-slate-200 p-5 hover:border-slate-300 transition-colors">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium uppercase tracking-wider text-slate-500">
          {title}
        </span>
        <div className={`p-2 rounded-lg ${toneStyles[tone]}`}>
          <Icon className="w-4 h-4" />
        </div>
      </div>
      <div className="mt-3 text-3xl font-bold text-slate-900 tracking-tight">{value}</div>
      {subtitle && <p className="mt-1 text-xs text-slate-500">{subtitle}</p>}
    </div>
  );

  return to ? <Link to={to}>{content}</Link> : content;
}

export default function ManagerDashboard({ data }) {
  const {
    kpis,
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
            Portfolio Overview
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Real-time health, workload, and delivery velocity across all active client projects
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Link
            to="/projects/new"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <Plus className="w-4 h-4" />
            New Project
          </Link>
          <Link
            to="/tasks/new"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 text-sm font-medium text-white hover:bg-indigo-700"
          >
            <Plus className="w-4 h-4" />
            New Task
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard
          title="Open Tasks"
          value={kpis.openTasks}
          subtitle="Across active projects"
          icon={ListTodo}
          tone="indigo"
          to="/tasks"
        />
        <KpiCard
          title="Overdue Tasks"
          value={kpis.overdueTasks}
          subtitle="Past due & incomplete"
          icon={AlertTriangle}
          tone="rose"
          to="/alerts"
        />
        <KpiCard
          title="Due This Week"
          value={kpis.dueThisWeek}
          subtitle="Next 7 days"
          icon={CalendarClock}
          tone="amber"
          to="/tasks?sortBy=dueDate&sortOrder=asc"
        />
        <KpiCard
          title="Completed This Week"
          value={kpis.completedThisWeek}
          subtitle="Moved to Done in last 7d"
          icon={CheckCircle2}
          tone="emerald"
        />
      </div>

      {/* Charts Row 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h2 className="text-sm font-semibold text-slate-900">Tasks by Status</h2>
          <p className="text-xs text-slate-500 mb-4">Current distribution across workflow stages</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={tasksByStatus} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#64748b' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748b' }} />
                <Tooltip
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #e2e8f0',
                    fontSize: '12px',
                  }}
                />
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
          <p className="text-xs text-slate-500 mb-4">Tasks marked Done per week</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={completionTrend} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="doneGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#4f46e5" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="weekLabel" tick={{ fontSize: 12, fill: '#64748b' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748b' }} />
                <Tooltip
                  contentStyle={{
                    borderRadius: '8px',
                    border: '1px solid #e2e8f0',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="completed"
                  name="Completed"
                  stroke="#4f46e5"
                  strokeWidth={2}
                  fill="url(#doneGradient)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Charts Row 2: Assignee Workload */}
      <div className="bg-white rounded-xl border border-slate-200 p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Team Workload Distribution
            </h2>
            <p className="text-xs text-slate-500">
              Tasks by assignee broken down by workflow stage
            </p>
          </div>
          <Link
            to="/team"
            className="text-xs font-medium text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-1"
          >
            Manage team <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
        <div className="h-72">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={tasksByAssignee} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
              <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#64748b' }} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748b' }} />
              <Tooltip
                contentStyle={{
                  borderRadius: '8px',
                  border: '1px solid #e2e8f0',
                  fontSize: '12px',
                }}
              />
              <Legend wrapperStyle={{ fontSize: '12px' }} />
              <Bar dataKey="BACKLOG" stackId="a" name="Backlog" fill="#94a3b8" />
              <Bar dataKey="IN_PROGRESS" stackId="a" name="In Progress" fill="#3b82f6" />
              <Bar dataKey="IN_REVIEW" stackId="a" name="In Review" fill="#8b5cf6" />
              <Bar dataKey="BLOCKED" stackId="a" name="Blocked" fill="#f43f5e" />
              <Bar dataKey="DONE" stackId="a" name="Done" fill="#10b981" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Bottom Grid: Project Overview + Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
              <FolderKanban className="w-4 h-4 text-indigo-600" />
              Active Projects
            </h2>
            <Link
              to="/projects"
              className="text-xs font-medium text-indigo-600 hover:text-indigo-700"
            >
              View all
            </Link>
          </div>
          <div className="space-y-3">
            {projectOverview.map((proj) => (
              <Link
                key={proj.id}
                to={`/projects/${proj.id}`}
                className="block p-3.5 rounded-lg border border-slate-100 hover:border-indigo-200 hover:bg-slate-50/70 transition-colors"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="px-2 py-0.5 text-xs font-semibold rounded bg-slate-100 text-slate-700">
                      {proj.key}
                    </span>
                    <span className="text-sm font-medium text-slate-900 truncate">
                      {proj.name}
                    </span>
                  </div>
                  {proj.overdueTasks > 0 && (
                    <span className="text-xs font-medium text-rose-600 shrink-0">
                      {proj.overdueTasks} overdue
                    </span>
                  )}
                </div>
                <div className="mt-2.5 flex items-center gap-3">
                  <div className="flex-1 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-indigo-600 rounded-full"
                      style={{ width: `${proj.progressPct}%` }}
                    />
                  </div>
                  <span className="text-xs text-slate-500 shrink-0">
                    {proj.doneTasks}/{proj.totalTasks} done
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-5">
          <h2 className="text-sm font-semibold text-slate-900 mb-4">Recent Activity</h2>
          <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto pr-1">
            {recentActivity.map((item) => (
              <div key={item.id} className="py-2.5 first:pt-0 last:pb-0 text-sm">
                <div className="flex items-baseline justify-between gap-2">
                  <Link
                    to={`/tasks/${item.taskId}`}
                    className="font-medium text-slate-900 hover:text-indigo-600 truncate"
                  >
                    <span className="text-xs font-mono text-slate-500 mr-1.5">
                      {item.taskCode}
                    </span>
                    {item.taskTitle}
                  </Link>
                  <span className="text-xs text-slate-400 shrink-0">
                    {formatRelativeTime(item.createdAt)}
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-0.5">
                  <span className="font-medium">{item.actor.name}</span>{' '}
                  {item.action === 'CREATED' && 'created this task'}
                  {item.action === 'STATUS_CHANGED' &&
                    `moved status ${item.oldValue} → ${item.newValue}`}
                  {item.action === 'ASSIGNED' && `assigned ${item.newValue}`}
                  {item.action === 'UNASSIGNED' && `unassigned ${item.oldValue}`}
                  {item.action === 'FIELD_UPDATED' &&
                    `updated ${item.field} (${item.oldValue} → ${item.newValue})`}
                  {item.action === 'DEPENDENCY_ADDED' && `added blocker ${item.newValue}`}
                  {item.action === 'DEPENDENCY_REMOVED' && `removed blocker ${item.oldValue}`}
                  {item.action === 'COMMENTED' && `commented: "${item.newValue}"`}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
