import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ScanLine,
  CheckCircle2,
  TrendingUp,
  BookOpen,
  Radio,
  MapPin,
  Clock,
  ArrowRight,
} from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useToast } from '../components/Toast.jsx';

export default function StudentDashboard() {
  const { notify } = useToast();
  const [history, setHistory] = useState(null);
  const [liveSessions, setLiveSessions] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([apiRequest('/attendance/my'), apiRequest('/sessions')])
      .then(([hRes, sRes]) => {
        setHistory(hRes);
        setLiveSessions(sRes.sessions || []);
      })
      .catch((err) => notify(err.message, 'error'))
      .finally(() => setLoading(false));
  }, [notify]);

  if (loading) {
    return (
      <div className="space-y-5 animate-pulse">
        <div className="h-8 w-52 bg-slate-200 rounded-lg" />
        <div className="grid sm:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-28 bg-white rounded-2xl border border-slate-200" />
          ))}
        </div>
      </div>
    );
  }

  const stats = history?.stats || {};
  const courses = history?.courseSummary || [];
  const records = history?.records || [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Student Portal</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Scan classroom QR codes, verify your GPS location, and track your attendance rate.
          </p>
        </div>
        <Link
          to="/check-in"
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-md shadow-indigo-600/20 transition"
        >
          <ScanLine className="w-4 h-4" />
          Scan QR to Check In
        </Link>
      </div>

      {/* Active Sessions Banner */}
      {liveSessions.length > 0 && (
        <div className="bg-gradient-to-r from-indigo-600 to-emerald-600 rounded-3xl p-5 text-white shadow-lg shadow-indigo-600/15">
          <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-indigo-100 mb-3">
            <Radio className="w-4 h-4 animate-pulse" />
            Live Sessions Happening Right Now
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            {liveSessions.map((s) => (
              <div
                key={s.id}
                className="bg-white/15 backdrop-blur-sm border border-white/20 rounded-2xl p-4 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-emerald-200">{s.course_code}</div>
                  <div className="font-bold text-sm truncate">{s.title}</div>
                  <div className="text-xs text-indigo-100 mt-0.5">
                    {s.room} • {s.lecturer_name}
                  </div>
                </div>
                {s.already_checked_in ? (
                  <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-500/30 border border-emerald-300/40 text-xs font-bold shrink-0">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Checked In
                  </span>
                ) : (
                  <Link
                    to={`/check-in?code=${s.short_code}`}
                    className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl bg-white text-indigo-700 hover:bg-indigo-50 text-xs font-bold shrink-0 transition"
                  >
                    Check In <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* KPI Summary */}
      <div className="grid sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 flex items-start justify-between">
          <div>
            <div className="text-xs font-semibold text-slate-500">Overall Attendance</div>
            <div className="text-3xl font-extrabold text-slate-900 mt-1">{stats.overallRate ?? 0}%</div>
            <div className="text-xs text-slate-400 mt-1">
              {stats.totalAttended ?? 0} of {stats.totalSessions ?? 0} sessions
            </div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <TrendingUp className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 flex items-start justify-between">
          <div>
            <div className="text-xs font-semibold text-slate-500">On-Time Check-Ins</div>
            <div className="text-3xl font-extrabold text-slate-900 mt-1">{stats.onTimeCount ?? 0}</div>
            <div className="text-xs text-slate-400 mt-1">GPS verified presence</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 flex items-start justify-between">
          <div>
            <div className="text-xs font-semibold text-slate-500">Active Courses</div>
            <div className="text-3xl font-extrabold text-slate-900 mt-1">{courses.length}</div>
            <div className="text-xs text-slate-400 mt-1">Tracked this semester</div>
          </div>
          <div className="w-10 h-10 rounded-xl bg-sky-50 text-sky-600 flex items-center justify-center">
            <BookOpen className="w-5 h-5" />
          </div>
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-6">
        {/* Course Progress */}
        <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-6">
          <h2 className="text-base font-bold text-slate-900 mb-4">Attendance by Course</h2>
          <div className="space-y-4">
            {courses.map((c) => {
              const pct =
                c.total_sessions > 0
                  ? Math.min(100, Math.round((c.attended_sessions / c.total_sessions) * 100))
                  : 0;
              return (
                <div key={c.id} className="space-y-1.5">
                  <div className="flex items-center justify-between text-sm">
                    <div className="font-semibold text-slate-800 truncate pr-2">
                      <span className="text-indigo-600 font-bold mr-1.5">{c.code}</span>
                      {c.name}
                    </div>
                    <span className="font-bold text-slate-900 shrink-0">{pct}%</span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        pct >= 75 ? 'bg-emerald-500' : pct >= 50 ? 'bg-amber-500' : 'bg-rose-500'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="text-[11px] text-slate-400 flex justify-between">
                    <span>{c.room}</span>
                    <span>
                      {c.attended_sessions}/{c.total_sessions} sessions attended
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Recent History */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-6">
          <h2 className="text-base font-bold text-slate-900 mb-4">My Check-In History</h2>
          {records.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-400">
              No attendance records yet. Scan your first classroom QR code!
            </div>
          ) : (
            <div className="space-y-2.5">
              {records.map((r) => (
                <div
                  key={r.id}
                  className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                        {r.course_code}
                      </span>
                      <span className="text-sm font-semibold text-slate-900 truncate">
                        {r.session_title}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 flex items-center gap-3 mt-1">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-emerald-500" />
                        {r.distance_meters}m away
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3 h-3 text-slate-400" />
                        {new Date(r.checked_in_at).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                  </div>
                  <span
                    className={`text-xs font-bold px-2.5 py-1 rounded-full capitalize shrink-0 ${
                      r.status === 'late'
                        ? 'bg-amber-50 text-amber-700'
                        : 'bg-emerald-50 text-emerald-700'
                    }`}
                  >
                    {r.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
