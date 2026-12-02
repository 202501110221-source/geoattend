import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BookOpen,
  QrCode,
  Users,
  TrendingUp,
  Radio,
  ArrowRight,
  MapPin,
  Clock,
  CheckCircle2,
} from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useToast } from '../components/Toast.jsx';

export default function LecturerDashboard() {
  const { notify } = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiRequest('/attendance/analytics')
      .then(setData)
      .catch((err) => notify(err.message, 'error'))
      .finally(() => setLoading(false));
  }, [notify]);

  if (loading) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-8 w-56 bg-slate-200 rounded-lg" />
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-white rounded-2xl border border-slate-200" />
          ))}
        </div>
        <div className="h-72 bg-white rounded-2xl border border-slate-200" />
      </div>
    );
  }

  const kpis = data?.kpis || {};
  const trends = data?.sessionTrends || [];
  const recent = data?.recentCheckins || [];

  const statCards = [
    {
      label: 'Managed Courses',
      value: kpis.total_courses ?? 0,
      sub: `${kpis.total_sessions ?? 0} total sessions`,
      icon: BookOpen,
      tone: 'bg-indigo-50 text-indigo-600',
    },
    {
      label: 'Live Active Sessions',
      value: kpis.active_sessions ?? 0,
      sub: kpis.active_sessions > 0 ? 'Accepting QR check-ins' : 'No session running',
      icon: Radio,
      tone: kpis.active_sessions > 0 ? 'bg-emerald-50 text-emerald-600' : 'bg-slate-100 text-slate-600',
    },
    {
      label: 'Avg. Attendance Rate',
      value: `${kpis.avg_attendance_rate ?? 0}%`,
      sub: 'Across recent sessions',
      icon: TrendingUp,
      tone: 'bg-sky-50 text-sky-600',
    },
    {
      label: 'Verified Check-Ins',
      value: kpis.total_checkins ?? 0,
      sub: `${kpis.unique_students ?? 0} unique students`,
      icon: Users,
      tone: 'bg-violet-50 text-violet-600',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Lecturer Overview</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Track classroom attendance, launch QR sessions, and verify geofenced check-ins.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Link
            to="/courses"
            className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition"
          >
            Manage Courses
          </Link>
          <Link
            to="/session"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-md shadow-indigo-600/20 transition"
          >
            <QrCode className="w-4 h-4" />
            Launch QR Session
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {statCards.map(({ label, value, sub, icon: Icon, tone }) => (
          <div
            key={label}
            className="bg-white rounded-2xl border border-slate-200 p-5 flex items-start justify-between shadow-sm"
          >
            <div>
              <div className="text-xs font-semibold text-slate-500">{label}</div>
              <div className="text-3xl font-extrabold text-slate-900 mt-1">{value}</div>
              <div className="text-xs text-slate-400 mt-1">{sub}</div>
            </div>
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${tone}`}>
              <Icon className="w-5 h-5" />
            </div>
          </div>
        ))}
      </div>

      <div className="grid lg:grid-cols-5 gap-6">
        {/* Session Attendance Trend */}
        <div className="lg:col-span-3 bg-white rounded-2xl border border-slate-200 p-6">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-base font-bold text-slate-900">Recent Session Attendance</h2>
              <p className="text-xs text-slate-500">Attendance percentage relative to expected class size</p>
            </div>
            <Link
              to="/reports"
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
            >
              Full Reports <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {trends.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-400">
              No sessions recorded yet. Start your first live QR session!
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-end pt-4">
              {trends.map((s) => (
                <div key={s.id} className="flex flex-col items-center">
                  <div className="text-xs font-bold text-slate-700 mb-1.5">{s.rate}%</div>
                  <div className="w-full h-36 bg-slate-100 rounded-xl flex items-end overflow-hidden p-1">
                    <div
                      style={{ height: `${Math.max(10, s.rate)}%` }}
                      className="w-full rounded-lg bg-gradient-to-t from-indigo-600 to-emerald-500 transition-all duration-500"
                    />
                  </div>
                  <div className="mt-2 text-xs font-bold text-slate-800">{s.course_code}</div>
                  <div className="text-[11px] text-slate-400">
                    {s.attendees}/{s.expected_students} present
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Check-Ins */}
        <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-slate-900">Recent Verified Check-Ins</h2>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">
              GPS Verified
            </span>
          </div>

          {recent.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-400">No check-ins recorded yet.</div>
          ) : (
            <div className="space-y-3">
              {recent.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      <span className="text-sm font-semibold text-slate-900 truncate">
                        {item.student_name}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 truncate mt-0.5">
                      {item.course_code} • {item.session_title}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700">
                      <MapPin className="w-3 h-3 text-indigo-500" />
                      {item.distance_meters}m
                    </div>
                    <div className="flex items-center justify-end gap-1 text-[11px] text-slate-400 mt-0.5">
                      <Clock className="w-3 h-3" />
                      {new Date(item.checked_in_at).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
