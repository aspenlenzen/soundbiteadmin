import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useAuth } from '../context/auth';
import { ADMIN_USER_IDS } from '../lib/config';
import { formatInTz } from '../lib/datetime';
import { StatTile, tint, useToast, type Toast } from '../components/ui';

type BugReportRow = {
  id: string;
  user_id: string;
  message: string;
  source: string;
  screen: string | null;
  app_version: string | null;
  platform: string | null;
  diagnostics: Record<string, unknown>;
  status: string;
  created_at: string;
};

type ProfileLite = {
  id: string;
  username: string | null;
  display_name: string | null;
  avatar_url: string | null;
};

// Must match the bug_reports_status_check constraint in Supabase.
const STATUSES = [
  { value: 'new', label: 'New', color: '#E4572E' },
  { value: 'triaged', label: 'Triaged', color: '#D4A017' },
  { value: 'fixed', label: 'Fixed', color: '#2E8B57' },
  { value: 'wont_fix', label: "Won't fix", color: '#6B7280' },
] as const;

const statusDef = (status: string) => STATUSES.find((s) => s.value === status);

function StatusBadge({ status }: { status: string }) {
  const def = statusDef(status);
  if (!def) return <span className="text-gray-400">{status}</span>;
  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full py-1 pr-2.5 pl-2 text-xs font-semibold whitespace-nowrap text-gray-800"
      style={{ backgroundColor: tint(def.color, 14) }}
    >
      <span className="h-2 w-2 rounded-full" style={{ backgroundColor: def.color }} />
      {def.label}
    </span>
  );
}

function ReporterCell({ profile }: { profile: ProfileLite | undefined }) {
  const name = profile?.display_name || profile?.username || null;
  return (
    <div className="flex items-center gap-2.5">
      {profile?.avatar_url ? (
        <img src={profile.avatar_url} alt="" className="h-7 w-7 rounded-full object-cover" />
      ) : (
        <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[var(--accent)] text-xs font-bold text-white">
          {(name ?? '?').slice(0, 1).toUpperCase()}
        </div>
      )}
      <span className="truncate font-medium">
        {name ?? <span className="text-gray-400 italic">unknown user</span>}
      </span>
    </div>
  );
}

function ReportModal({
  row,
  profile,
  onClose,
  onChanged,
  toast,
}: {
  row: BugReportRow;
  profile: ProfileLite | undefined;
  onClose: () => void;
  onChanged: () => void;
  toast: (t: Toast) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const setStatus = async (status: string) => {
    if (status === row.status) return;
    setBusy(true);
    const { data, error } = await supabase
      .from('bug_reports')
      .update({ status })
      .eq('id', row.id)
      .select('id');
    setBusy(false);
    if (error) {
      toast({ kind: 'err', msg: `Update failed: ${error.message}` });
    } else if (!data?.length) {
      toast({ kind: 'err', msg: 'Update blocked — sign in with the admin account.' });
    } else {
      toast({ kind: 'ok', msg: `Marked as ${statusDef(status)?.label ?? status}.` });
      onChanged();
      onClose();
    }
  };

  const remove = async () => {
    setBusy(true);
    const { data, error } = await supabase
      .from('bug_reports')
      .delete()
      .eq('id', row.id)
      .select('id');
    setBusy(false);
    if (error) {
      toast({ kind: 'err', msg: `Delete failed: ${error.message}` });
    } else if (!data?.length) {
      toast({ kind: 'err', msg: 'Delete blocked — sign in with the admin account.' });
    } else {
      toast({ kind: 'ok', msg: 'Bug report deleted.' });
      onChanged();
      onClose();
    }
  };

  const hasDiagnostics = row.diagnostics && Object.keys(row.diagnostics).length > 0;
  const meta = [
    row.platform,
    row.app_version && `v${row.app_version}`,
    row.source === 'shake' ? 'via shake' : 'via settings',
  ].filter(Boolean);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="border-b border-gray-100 px-6 py-4">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2.5">
                <h2 className="text-lg font-bold">Bug report</h2>
                <StatusBadge status={row.status} />
              </div>
              <p className="mt-0.5 text-xs text-gray-500">
                {formatInTz(row.created_at, null, {
                  year: 'numeric',
                  month: 'long',
                  day: 'numeric',
                  hour: 'numeric',
                  minute: '2-digit',
                })}
                {meta.length > 0 && ` · ${meta.join(' · ')}`}
              </p>
            </div>
            <button
              onClick={onClose}
              aria-label="Close"
              className="rounded-lg p-1.5 text-gray-400 hover:bg-gray-100"
            >
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          </div>
        </div>

        <div className="space-y-4 px-6 py-5">
          <div>
            <p className="text-xs font-semibold tracking-wide text-gray-500 uppercase">Reporter</p>
            <div className="mt-1.5 text-sm">
              <ReporterCell profile={profile} />
            </div>
          </div>
          <div>
            <p className="text-xs font-semibold tracking-wide text-gray-500 uppercase">Message</p>
            <p className="mt-1.5 rounded-xl bg-gray-50 px-3.5 py-3 text-sm whitespace-pre-wrap text-gray-800">
              {row.message}
            </p>
          </div>
          {row.screen && (
            <div>
              <p className="text-xs font-semibold tracking-wide text-gray-500 uppercase">Screen</p>
              <p className="mt-1 text-sm text-gray-700">{row.screen}</p>
            </div>
          )}
          {hasDiagnostics && (
            <div>
              <p className="text-xs font-semibold tracking-wide text-gray-500 uppercase">
                Diagnostics
              </p>
              <pre className="mt-1.5 overflow-x-auto rounded-xl bg-gray-900 px-3.5 py-3 text-xs leading-relaxed text-gray-100">
                {JSON.stringify(row.diagnostics, null, 2)}
              </pre>
            </div>
          )}
          <div>
            <p className="text-xs font-semibold tracking-wide text-gray-500 uppercase">Status</p>
            <div className="mt-2 inline-flex rounded-lg border border-gray-200 p-0.5">
              {STATUSES.map((s) => {
                const on = row.status === s.value;
                return (
                  <button
                    key={s.value}
                    type="button"
                    disabled={busy}
                    onClick={() => setStatus(s.value)}
                    className={`rounded-md px-4 py-1.5 text-sm font-semibold whitespace-nowrap transition disabled:cursor-not-allowed disabled:opacity-60 ${
                      on ? 'text-white' : 'text-gray-500 hover:bg-gray-100'
                    }`}
                    style={on ? { backgroundColor: s.color } : undefined}
                  >
                    {s.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-gray-100 px-6 py-4">
          {confirmDelete ? (
            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-600">Delete this report?</span>
              <button
                onClick={remove}
                disabled={busy}
                className="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
              >
                Delete
              </button>
              <button
                onClick={() => setConfirmDelete(false)}
                className="rounded-lg px-3 py-1.5 text-sm font-medium text-gray-600 hover:bg-gray-100"
              >
                Keep
              </button>
            </div>
          ) : (
            <button
              onClick={() => setConfirmDelete(true)}
              disabled={busy}
              className="rounded-lg px-3 py-1.5 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
            >
              Delete report
            </button>
          )}
          <button
            onClick={onClose}
            className="rounded-lg px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-100"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

export default function BugReportsPage() {
  const { session, ready } = useAuth();
  const isAdmin = !!session && ADMIN_USER_IDS.has(session.user.id);

  const [rows, setRows] = useState<BugReportRow[] | null>(null);
  const [profiles, setProfiles] = useState<Map<string, ProfileLite>>(new Map());
  const [loadError, setLoadError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [viewing, setViewing] = useState<BugReportRow | null>(null);
  const { show: showToast, node: toastNode } = useToast();

  const load = useCallback(async () => {
    setLoadError(null);
    const [reports, profileRows] = await Promise.all([
      supabase
        .from('bug_reports')
        .select('id, user_id, message, source, screen, app_version, platform, diagnostics, status, created_at')
        .order('created_at', { ascending: false })
        .limit(1000),
      supabase.from('user db').select('id, username, display_name, avatar_url').limit(1000),
    ]);
    if (reports.error) {
      setLoadError(reports.error.message);
      return;
    }
    setRows((reports.data ?? []) as BugReportRow[]);
    setProfiles(new Map(((profileRows.data ?? []) as ProfileLite[]).map((p) => [p.id, p])));
  }, []);

  useEffect(() => {
    load();
  }, [load, session?.user.id]);

  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of rows ?? []) m.set(r.status, (m.get(r.status) ?? 0) + 1);
    return m;
  }, [rows]);

  const visible = useMemo(
    () => (rows ?? []).filter((r) => statusFilter === 'all' || r.status === statusFilter),
    [rows, statusFilter],
  );

  if (loadError) {
    return (
      <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
        <p className="font-semibold">Couldn't load bug reports</p>
        <p className="mt-1">{loadError}</p>
        <button
          onClick={load}
          className="mt-3 rounded-lg bg-red-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-red-700"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!rows) {
    return <p className="py-24 text-center text-sm text-gray-400">Loading bug reports…</p>;
  }

  return (
    <div className="space-y-5">
      {ready && !isAdmin && (
        <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Bug reports are only visible to their reporter — sign in with the admin account to see
          everything users have filed.
        </p>
      )}

      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatTile label="Total reports" value={rows.length} />
        <StatTile label="New" value={counts.get('new') ?? 0} sub="awaiting triage" />
        <StatTile label="Triaged" value={counts.get('triaged') ?? 0} sub="being worked on" />
        <StatTile
          label="Closed"
          value={(counts.get('fixed') ?? 0) + (counts.get('wont_fix') ?? 0)}
          sub={`${counts.get('fixed') ?? 0} fixed`}
        />
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {[{ value: 'all', label: 'All' }, ...STATUSES].map((s) => {
          const on = statusFilter === s.value;
          const count = s.value === 'all' ? rows.length : (counts.get(s.value) ?? 0);
          return (
            <button
              key={s.value}
              onClick={() => setStatusFilter(s.value)}
              className={`rounded-full border px-3 py-1.5 text-xs font-medium ${
                on
                  ? 'border-[var(--accent)] bg-blue-50 text-[var(--accent)]'
                  : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300'
              }`}
            >
              {s.label}
              <span className={`ml-1.5 ${on ? 'opacity-70' : 'text-gray-400'}`}>{count}</span>
            </button>
          );
        })}
      </div>

      {visible.length === 0 ? (
        <div className="flex h-48 flex-col items-center justify-center rounded-2xl border border-dashed border-gray-300 bg-white text-center">
          <p className="text-sm font-semibold text-gray-400">
            {rows.length === 0 ? 'No bug reports yet' : 'No reports match this filter'}
          </p>
          {rows.length === 0 && (
            <p className="mt-1 text-xs text-gray-400">
              Reports filed from the app (shake or Settings) will show up here.
            </p>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-gray-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-xs font-semibold text-gray-500">
                <th className="px-4 py-3">Reported</th>
                <th className="px-4 py-3">Reporter</th>
                <th className="px-4 py-3">Message</th>
                <th className="px-4 py-3">Screen</th>
                <th className="px-4 py-3">Source</th>
                <th className="px-4 py-3">App</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-2 py-3" />
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => (
                <tr
                  key={r.id}
                  onClick={() => setViewing(r)}
                  className="cursor-pointer border-b border-gray-50 last:border-0 hover:bg-gray-50"
                >
                  <td className="px-4 py-3 whitespace-nowrap text-gray-600">
                    {formatInTz(r.created_at, null, { year: 'numeric', month: 'short', day: 'numeric' })}
                  </td>
                  <td className="max-w-44 px-4 py-3">
                    <ReporterCell profile={profiles.get(r.user_id)} />
                  </td>
                  <td className="max-w-md px-4 py-3">
                    <p className="truncate text-gray-800" title={r.message}>
                      {r.message}
                    </p>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-gray-600">
                    {r.screen ?? <span className="text-gray-300">—</span>}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-gray-600 capitalize">{r.source}</td>
                  <td className="px-4 py-3 whitespace-nowrap text-gray-600">
                    {r.platform || r.app_version ? (
                      [r.platform, r.app_version && `v${r.app_version}`].filter(Boolean).join(' · ')
                    ) : (
                      <span className="text-gray-300">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <StatusBadge status={r.status} />
                  </td>
                  <td className="px-2 py-3 text-gray-300">
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="m9 6 6 6-6 6" /></svg>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {viewing && (
        <ReportModal
          row={viewing}
          profile={profiles.get(viewing.user_id)}
          onClose={() => setViewing(null)}
          onChanged={load}
          toast={showToast}
        />
      )}

      {toastNode}
    </div>
  );
}
