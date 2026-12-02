import React, { useEffect, useState, useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import {
  QrCode,
  Play,
  Square,
  Copy,
  Check,
  RefreshCw,
  Users,
  MapPin,
  Clock,
  LocateFixed,
  UserPlus,
  Download,
  Radio,
} from 'lucide-react';
import { apiRequest, getExportUrl } from '../api/client.js';
import { useToast } from '../components/Toast.jsx';
import GeofenceMap from '../components/GeofenceMap.jsx';

export default function LiveSessionPage() {
  const { notify } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const initialCourseId = searchParams.get('courseId') || '';

  const [courses, setCourses] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [activeId, setActiveId] = useState(searchParams.get('id') || '');
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [manualInput, setManualInput] = useState('');
  const [manualSubmitting, setManualSubmitting] = useState(false);

  const [form, setForm] = useState({
    courseId: initialCourseId,
    title: '',
    durationMinutes: 30,
    geofenceRadius: 100,
    allowManualCode: true,
    allowDemoGps: true,
    customLat: '',
    customLng: '',
  });

  const loadList = useCallback(async () => {
    try {
      const [cRes, sRes] = await Promise.all([apiRequest('/courses'), apiRequest('/sessions')]);
      const courseList = cRes.courses || [];
      const sessionList = sRes.sessions || [];
      setCourses(courseList);
      setSessions(sessionList);

      if (!form.courseId && courseList.length > 0) {
        const defaultCourse =
          courseList.find((c) => String(c.id) === initialCourseId) || courseList[0];
        setForm((f) => ({
          ...f,
          courseId: String(defaultCourse.id),
          geofenceRadius: defaultCourse.geofence_radius,
        }));
      }

      if (!activeId) {
        const running = sessionList.find((s) => s.is_active);
        if (running) setActiveId(running.id);
      }
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [activeId, form.courseId, initialCourseId, notify]);

  useEffect(() => {
    loadList();
  }, []);

  const loadDetail = useCallback(
    async (id) => {
      if (!id) {
        setDetail(null);
        return;
      }
      try {
        const res = await apiRequest(`/sessions/${id}`);
        setDetail(res);
      } catch (err) {
        notify(err.message, 'error');
      }
    },
    [notify]
  );

  // Poll every 3 seconds while viewing an active session so rotating QR + live attendees update automatically
  useEffect(() => {
    if (!activeId) return;
    loadDetail(activeId);
    const interval = setInterval(() => {
      loadDetail(activeId);
    }, 3000);
    return () => clearInterval(interval);
  }, [activeId, loadDetail]);

  function handleCourseChange(newCourseId) {
    const selected = courses.find((c) => String(c.id) === String(newCourseId));
    setForm((f) => ({
      ...f,
      courseId: newCourseId,
      geofenceRadius: selected ? selected.geofence_radius : f.geofenceRadius,
      customLat: '',
      customLng: '',
    }));
  }

  function useCurrentGpsForSession() {
    if (!navigator.geolocation) {
      notify('Geolocation is not supported in this browser.', 'error');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setForm((f) => ({
          ...f,
          customLat: String(Math.round(pos.coords.latitude * 1000000) / 1000000),
          customLng: String(Math.round(pos.coords.longitude * 1000000) / 1000000),
        }));
        notify('Session GPS pinned to your current location.', 'success');
      },
      (err) => notify(`GPS error: ${err.message}`, 'error'),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  async function handleStartSession(e) {
    e.preventDefault();
    if (!form.courseId) {
      notify('Please select a course first.', 'error');
      return;
    }
    setStarting(true);
    try {
      const payload = {
        courseId: Number(form.courseId),
        title: form.title || undefined,
        durationMinutes: Number(form.durationMinutes),
        geofenceRadius: Number(form.geofenceRadius),
        allowManualCode: form.allowManualCode,
        allowDemoGps: form.allowDemoGps,
      };
      if (form.customLat && form.customLng) {
        payload.latitude = Number(form.customLat);
        payload.longitude = Number(form.customLng);
      }

      const res = await apiRequest('/sessions', { method: 'POST', body: payload });
      notify('Live QR attendance session started!', 'success');
      setForm((f) => ({ ...f, title: '' }));
      setActiveId(res.session.id);
      setSearchParams({ id: res.session.id });
      await loadList();
      await loadDetail(res.session.id);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setStarting(false);
    }
  }

  async function handleEndSession() {
    if (!detail?.session?.id) return;
    if (!window.confirm('End this attendance session now? Students will no longer be able to check in.')) {
      return;
    }
    try {
      await apiRequest(`/sessions/${detail.session.id}/end`, { method: 'POST' });
      notify('Attendance session ended.', 'info');
      await loadList();
      await loadDetail(detail.session.id);
    } catch (err) {
      notify(err.message, 'error');
    }
  }

  async function handleManualCheckIn(e) {
    e.preventDefault();
    if (!manualInput.trim() || !detail?.session?.id) return;
    setManualSubmitting(true);
    try {
      const res = await apiRequest(`/sessions/${detail.session.id}/manual-checkin`, {
        method: 'POST',
        body: { identifier: manualInput.trim() },
      });
      notify(`Marked ${res.studentName} as present.`, 'success');
      setManualInput('');
      loadDetail(detail.session.id);
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setManualSubmitting(false);
    }
  }

  const session = detail?.session;
  const qr = detail?.qr;
  const attendees = detail?.attendees || [];

  const checkInUrl =
    session && qr
      ? `${window.location.origin}/check-in?session=${session.id}&token=${qr.token}`
      : '';

  function copyLink() {
    if (!checkInUrl) return;
    navigator.clipboard.writeText(checkInUrl);
    setCopied(true);
    notify('Live check-in link copied to clipboard!', 'success');
    setTimeout(() => setCopied(false), 2000);
  }

  if (loading) {
    return <div className="h-96 bg-white rounded-2xl border border-slate-200 animate-pulse" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Live QR Session</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Project the auto-rotating QR code and monitor geofenced student check-ins in real time.
          </p>
        </div>
        {session && (
          <button
            type="button"
            onClick={() => {
              setActiveId('');
              setDetail(null);
              setSearchParams({});
            }}
            className="px-4 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition"
          >
            + Start Another Session
          </button>
        )}
      </div>

      {/* Active / Selected Session View */}
      {session ? (
        <div className="grid lg:grid-cols-12 gap-6">
          {/* Left: Rotating QR & Session Controls */}
          <div className="lg:col-span-5 space-y-5">
            <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm">
              <div className="flex items-start justify-between gap-3 mb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-bold">
                      {session.course_code}
                    </span>
                    {session.is_active ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold">
                        <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                        LIVE
                      </span>
                    ) : (
                      <span className="px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-600 text-xs font-bold">
                        ENDED
                      </span>
                    )}
                  </div>
                  <h2 className="text-lg font-extrabold text-slate-900 mt-1.5">{session.title}</h2>
                  <p className="text-xs text-slate-500">
                    {session.room} • Geofence radius: <strong>{session.geofence_radius}m</strong>
                  </p>
                </div>
                {session.is_active ? (
                  <button
                    type="button"
                    onClick={handleEndSession}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold transition"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    End
                  </button>
                ) : null}
              </div>

              {session.is_active && qr ? (
                <div className="flex flex-col items-center">
                  <div className="p-5 bg-white rounded-2xl border-2 border-slate-900 shadow-lg">
                    <QRCodeSVG value={checkInUrl} size={230} level="M" includeMargin={false} />
                  </div>

                  {/* Rotation Countdown Bar */}
                  <div className="w-full mt-4 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1.5 text-slate-500 font-medium">
                        <RefreshCw className="w-3.5 h-3.5 text-indigo-500 animate-spin" style={{ animationDuration: '4s' }} />
                        Anti-proxy QR rotates in
                      </span>
                      <span className="font-mono font-bold text-indigo-600">
                        {qr.secondsRemaining}s
                      </span>
                    </div>
                    <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-indigo-500 to-emerald-500 transition-all duration-1000"
                        style={{
                          width: `${Math.round((qr.secondsRemaining / qr.rotationSeconds) * 100)}%`,
                        }}
                      />
                    </div>
                  </div>

                  {/* Session Code + Share Link */}
                  <div className="w-full grid grid-cols-2 gap-2.5 mt-4">
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-center">
                      <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                        Session Code
                      </div>
                      <div className="font-mono text-lg font-extrabold tracking-widest text-slate-900 mt-0.5">
                        {session.short_code}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={copyLink}
                      className="p-3 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 flex flex-col items-center justify-center transition"
                    >
                      <div className="text-[10px] uppercase tracking-wider font-semibold text-indigo-500">
                        Direct QR URL
                      </div>
                      <div className="inline-flex items-center gap-1 text-xs font-bold text-indigo-700 mt-1">
                        {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        {copied ? 'Copied!' : 'Copy Link'}
                      </div>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="py-10 text-center rounded-2xl bg-slate-50 border border-slate-200">
                  <QrCode className="w-10 h-10 text-slate-300 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-slate-700">This session has ended</p>
                  <p className="text-xs text-slate-400 mt-1">
                    Final attendance: {attendees.length} student(s) recorded.
                  </p>
                </div>
              )}

              <div className="mt-5">
                <div className="text-xs font-semibold text-slate-600 mb-2 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-indigo-500" />
                  Active Classroom Geofence ({session.geofence_radius}m)
                </div>
                <GeofenceMap
                  classroomLat={session.latitude}
                  classroomLng={session.longitude}
                  radius={session.geofence_radius}
                  height="190px"
                />
              </div>
            </div>
          </div>

          {/* Right: Live Attendee Feed & Manual Override */}
          <div className="lg:col-span-7 space-y-5">
            <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
                    <Users className="w-5 h-5 text-indigo-600" />
                    Checked-In Students ({attendees.length}
                    {session.expected_students ? ` / ${session.expected_students}` : ''})
                  </h3>
                  <p className="text-xs text-slate-500">
                    Auto-refreshes every 3 seconds • Expires at{' '}
                    {new Date(session.expires_at).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </p>
                </div>
                <a
                  href={getExportUrl({ sessionId: session.id })}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export CSV
                </a>
              </div>

              {/* Manual Add Student Bar */}
              <form onSubmit={handleManualCheckIn} className="flex gap-2 mb-5">
                <input
                  type="text"
                  value={manualInput}
                  onChange={(e) => setManualInput(e.target.value)}
                  placeholder="Manual override: enter student email or ID (e.g. student@geoattend.edu)"
                  className="flex-1 px-3.5 py-2 rounded-xl border border-slate-200 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  type="submit"
                  disabled={manualSubmitting}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-indigo-600 disabled:opacity-60 text-white text-xs font-semibold transition shrink-0"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Mark Present
                </button>
              </form>

              {attendees.length === 0 ? (
                <div className="py-16 text-center rounded-2xl border border-dashed border-slate-200">
                  <Radio className="w-8 h-8 text-indigo-300 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-slate-700">Waiting for students to scan...</p>
                  <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                    Students can scan the QR code with their phone or enter code{' '}
                    <strong className="font-mono text-slate-700">{session.short_code}</strong> on the Check-In page.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto">
                  {attendees.map((a) => (
                    <div key={a.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm text-slate-900 truncate">
                            {a.student_name}
                          </span>
                          {a.student_code && (
                            <span className="text-[11px] font-mono text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                              {a.student_code}
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-slate-400 truncate">{a.student_email}</div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span
                          className={`text-[11px] font-bold px-2 py-0.5 rounded-full uppercase ${
                            a.status === 'late'
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-emerald-50 text-emerald-700'
                          }`}
                        >
                          {a.status}
                        </span>
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 uppercase">
                          {a.method}
                        </span>
                        <div className="text-right pl-1">
                          <div className="text-xs font-semibold text-slate-700">{a.distance_meters}m</div>
                          <div className="text-[11px] text-slate-400">
                            {new Date(a.checked_in_at).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        /* Launch New Session + Recent Sessions Selector */
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 bg-white rounded-3xl border border-slate-200 p-6 shadow-sm">
            <h2 className="text-lg font-extrabold text-slate-900 mb-1">Start New Attendance Session</h2>
            <p className="text-xs text-slate-500 mb-5">
              Choose a course and customize session duration & geofence verification settings.
            </p>

            <form onSubmit={handleStartSession} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Course</label>
                <select
                  required
                  value={form.courseId}
                  onChange={(e) => handleCourseChange(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {c.name} ({c.room})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Session Title <span className="text-slate-400 font-normal">(optional)</span>
                </label>
                <input
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
                  placeholder="e.g. Week 4 Lecture: System Security"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Duration (minutes)</label>
                  <select
                    value={form.durationMinutes}
                    onChange={(e) => setForm((f) => ({ ...f, durationMinutes: Number(e.target.value) }))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  >
                    {[10, 15, 30, 45, 60, 90, 120].map((m) => (
                      <option key={m} value={m}>
                        {m} minutes
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Geofence Radius ({form.geofenceRadius}m)
                  </label>
                  <input
                    type="range"
                    min={25}
                    max={500}
                    step={5}
                    value={form.geofenceRadius}
                    onChange={(e) => setForm((f) => ({ ...f, geofenceRadius: Number(e.target.value) }))}
                    className="w-full mt-3 accent-indigo-600"
                  />
                </div>
              </div>

              <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">Classroom GPS Center</span>
                  <button
                    type="button"
                    onClick={useCurrentGpsForSession}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800"
                  >
                    <LocateFixed className="w-3.5 h-3.5" />
                    Override with My Live GPS
                  </button>
                </div>
                <p className="text-[11px] text-slate-500">
                  {form.customLat
                    ? `Using live override: ${form.customLat}, ${form.customLng}`
                    : 'Using default classroom coordinates saved on the course.'}
                </p>
              </div>

              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.allowManualCode}
                    onChange={(e) => setForm((f) => ({ ...f, allowManualCode: e.target.checked }))}
                    className="rounded accent-indigo-600"
                  />
                  Allow 6-character manual session code (still requires GPS geofence)
                </label>
                <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.allowDemoGps}
                    onChange={(e) => setForm((f) => ({ ...f, allowDemoGps: e.target.checked }))}
                    className="rounded accent-indigo-600"
                  />
                  Allow Demo GPS simulation (useful for testing on desktop devices without GPS)
                </label>
              </div>

              <button
                type="submit"
                disabled={starting || courses.length === 0}
                className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-bold shadow-md shadow-indigo-600/20 transition"
              >
                <Play className="w-4 h-4 fill-current" />
                {starting ? 'Starting Session...' : 'Generate Live QR Session'}
              </button>
            </form>
          </div>

          <div className="lg:col-span-6 bg-white rounded-3xl border border-slate-200 p-6 shadow-sm">
            <h2 className="text-lg font-extrabold text-slate-900 mb-1">Recent Sessions</h2>
            <p className="text-xs text-slate-500 mb-4">Click any session to open its live QR or attendance roster.</p>

            {sessions.length === 0 ? (
              <div className="py-12 text-center text-sm text-slate-400">No sessions created yet.</div>
            ) : (
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto">
                {sessions.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setActiveId(s.id);
                      setSearchParams({ id: s.id });
                    }}
                    className="w-full text-left p-3.5 rounded-2xl border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40 transition flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md">
                          {s.course_code}
                        </span>
                        {s.is_active ? (
                          <span className="text-[11px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full">
                            LIVE
                          </span>
                        ) : (
                          <span className="text-[11px] font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-full">
                            Ended
                          </span>
                        )}
                      </div>
                      <div className="text-sm font-bold text-slate-900 truncate mt-1">{s.title}</div>
                      <div className="text-xs text-slate-400 flex items-center gap-2 mt-0.5">
                        <Clock className="w-3 h-3" />
                        {new Date(s.started_at).toLocaleString([], {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-sm font-extrabold text-slate-900">{s.attendee_count}</div>
                      <div className="text-[11px] text-slate-400">checked in</div>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
