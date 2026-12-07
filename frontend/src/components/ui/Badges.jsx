export const STATUS_META = {
  BACKLOG: {
    label: 'Backlog',
    classes: 'bg-slate-100 text-slate-700 border-slate-200',
    dot: 'bg-slate-400',
  },
  IN_PROGRESS: {
    label: 'In Progress',
    classes: 'bg-blue-50 text-blue-700 border-blue-200',
    dot: 'bg-blue-500',
  },
  IN_REVIEW: {
    label: 'In Review',
    classes: 'bg-violet-50 text-violet-700 border-violet-200',
    dot: 'bg-violet-500',
  },
  BLOCKED: {
    label: 'Blocked',
    classes: 'bg-rose-50 text-rose-700 border-rose-200',
    dot: 'bg-rose-500',
  },
  DONE: {
    label: 'Done',
    classes: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    dot: 'bg-emerald-500',
  },
};

export const PRIORITY_META = {
  HIGH: {
    label: 'High',
    classes: 'bg-rose-50 text-rose-700 border-rose-200',
  },
  MEDIUM: {
    label: 'Medium',
    classes: 'bg-amber-50 text-amber-700 border-amber-200',
  },
  LOW: {
    label: 'Low',
    classes: 'bg-slate-100 text-slate-600 border-slate-200',
  },
};

export function StatusBadge({ status }) {
  const meta = STATUS_META[status] || STATUS_META.BACKLOG;
  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium border ${meta.classes}`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${meta.dot}`} />
      {meta.label}
    </span>
  );
}

export function PriorityBadge({ priority }) {
  const meta = PRIORITY_META[priority] || PRIORITY_META.MEDIUM;
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${meta.classes}`}
    >
      {meta.label}
    </span>
  );
}

export function RoleBadge({ role }) {
  const isManager = role === 'MANAGER';
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium border ${
        isManager
          ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
          : 'bg-slate-100 text-slate-700 border-slate-200'
      }`}
    >
      {isManager ? 'Manager' : 'Member'}
    </span>
  );
}

const AVATAR_COLORS = [
  'bg-indigo-100 text-indigo-700',
  'bg-emerald-100 text-emerald-700',
  'bg-amber-100 text-amber-700',
  'bg-violet-100 text-violet-700',
  'bg-sky-100 text-sky-700',
  'bg-rose-100 text-rose-700',
];

function getInitials(name = '') {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function getColorClass(name = '') {
  let sum = 0;
  for (let i = 0; i < name.length; i++) sum += name.charCodeAt(i);
  return AVATAR_COLORS[sum % AVATAR_COLORS.length];
}

export function Avatar({ name, size = 'sm' }) {
  const sizeClass =
    size === 'lg' ? 'w-9 h-9 text-sm' : size === 'md' ? 'w-7 h-7 text-xs' : 'w-6 h-6 text-[11px]';
  return (
    <span
      title={name}
      className={`inline-flex items-center justify-center rounded-full font-semibold ring-2 ring-white shrink-0 ${sizeClass} ${getColorClass(
        name
      )}`}
    >
      {getInitials(name)}
    </span>
  );
}

export function AvatarStack({ users = [], max = 3 }) {
  if (!users || users.length === 0) {
    return <span className="text-xs text-slate-400">Unassigned</span>;
  }
  const visible = users.slice(0, max);
  const extra = users.length - max;
  return (
    <div className="flex items-center">
      <div className="flex -space-x-1.5">
        {visible.map((u) => (
          <Avatar key={u.id} name={u.name} size="sm" />
        ))}
      </div>
      {extra > 0 && (
        <span className="ml-1.5 text-xs font-medium text-slate-500">+{extra}</span>
      )}
      {users.length === 1 && (
        <span className="ml-2 text-xs text-slate-600 truncate max-w-[110px]">
          {users[0].name}
        </span>
      )}
    </div>
  );
}
