async function recordHistory(tx, entries) {
  const list = Array.isArray(entries) ? entries : [entries];
  if (list.length === 0) return [];

  return tx.taskHistory.createMany({
    data: list.map((entry) => ({
      taskId: entry.taskId,
      actorId: entry.actorId,
      action: entry.action,
      field: entry.field ?? null,
      oldValue: entry.oldValue != null ? String(entry.oldValue) : null,
      newValue: entry.newValue != null ? String(entry.newValue) : null,
    })),
  });
}

function formatDateValue(date) {
  if (!date) return null;
  const d = date instanceof Date ? date : new Date(date);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().split('T')[0];
}

module.exports = {
  recordHistory,
  formatDateValue,
};
