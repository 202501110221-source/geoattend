import React, { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  ScanLine,
  Keyboard,
  MapPin,
  LocateFixed,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  Sparkles,
  ArrowLeft,
} from 'lucide-react';
import { apiRequest } from '../api/client.js';
import { useToast } from '../components/Toast.jsx';
import QrScanner from '../components/QrScanner.jsx';
import GeofenceMap from '../components/GeofenceMap.jsx';

function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 10) / 10;
}

export default function CheckInPage() {
  const { notify } = useToast();
  const [searchParams] = useSearchParams();

  const [tab, setTab] = useState(searchParams.get('code') ? 'code' : 'qr');
  const [manualCode, setManualCode] = useState(searchParams.get('code') || '');
  const [qrToken, setQrToken] = useState(searchParams.get('token') || '');
  const [session, setSession] = useState(null);
  const [alreadyCheckedIn, setAlreadyCheckedIn] = useState(null);
  const [loadingSession, setLoadingSession] = useState(false);

  const [gps, setGps] = useState(null);
  const [gpsError, setGpsError] = useState('');
  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [successRecord, setSuccessRecord] = useState(null);
  const [outOfRangeError, setOutOfRangeError] = useState(null);

  async function loadSessionById(id, token = '') {
    setLoadingSession(true);
    setOutOfRangeError(null);
    try {
      const res = await apiRequest(`/sessions/${id}`);
      setSession(res.session);
      setAlreadyCheckedIn(res.alreadyCheckedIn || null);
      if (token) setQrToken(token);
      requestGps();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoadingSession(false);
    }
  }

  async function lookupByCode(codeToFind) {
    const clean = (codeToFind || manualCode).trim().toUpperCase();
    if (!clean) return;
    setLoadingSession(true);
    setOutOfRangeError(null);
    try {
      const res = await apiRequest(`/sessions/lookup/${clean}`);
      setSession(res.session);
      setQrToken('');
      setManualCode(clean);
      requestGps();
    } catch (err) {
      notify(err.message, 'error');
    } finally {
      setLoadingSession(false);
    }
  }

  useEffect(() => {
    const urlSession = searchParams.get('session');
    const urlToken = searchParams.get('token') || '';
    const urlCode = searchParams.get('code');

    if (urlSession) {
      loadSessionById(urlSession, urlToken);
    } else if (urlCode) {
      lookupByCode(urlCode);
    }
  }, []);

  function handleQrDecoded(rawText) {
    try {
      // Case 1: Full check-in URL from GeoAttend QR code
      if (rawText.includes('session=')) {
        const parsed = new URL(rawText);
        const sid = parsed.searchParams.get('session');
        const tok = parsed.searchParams.get('token') || '';
        if (sid) {
          notify('QR code scanned! Verifying classroom session...', 'success');
          loadSessionById(sid, tok);
          return;
        }
      }
      // Case 2: JSON payload
      const data = JSON.parse(rawText);
      if (data.sessionId) {
        loadSessionById(data.sessionId, data.token || '');
        return;
      }
    } catch {
      // Case 3: Plain 6-char session code
      if (/^[A-Z0-9]{6}$/i.test(rawText.trim())) {
        lookupByCode(rawText.trim());
        return;
      }
    }
    notify('Unrecognized QR code. Please scan a valid GeoAttend classroom QR.', 'error');
  }

  function requestGps() {
    if (!navigator.geolocation) {
      setGpsError('Geolocation is not supported by your browser.');
      return;
    }
    setLocating(true);
    setGpsError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGps({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy || 0),
        });
        setLocating(false);
      },
      (err) => {
        setGpsError(
          err.code === 1
            ? 'Location permission denied. Please enable GPS access in your browser settings.'
            : 'Unable to determine your location right now. Try moving near a window or retrying.'
        );
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  }

  async function submitCheckIn(useDemoGps = false) {
    if (!session) return;
    if (!useDemoGps && !gps) {
      notify('Please capture your GPS location first.', 'error');
      return;
    }

    setSubmitting(true);
    setOutOfRangeError(null);
    try {
      const payload = {
        sessionId: session.id,
        token: qrToken || undefined,
        shortCode: !qrToken ? session.short_code : undefined,
        latitude: gps?.lat,
        longitude: gps?.lng,
        accuracy: gps?.accuracy || 0,
        isDemoGps: useDemoGps,
      };
      const res = await apiRequest('/attendance/check-in', {
        method: 'POST',
        body: payload,
      });
      setSuccessRecord(res.record);
      notify('Attendance verified and recorded!', 'success');
    } catch (err) {
      if (err.data?.code === 'OUT_OF_GEOFENCE') {
        setOutOfRangeError(err.data);
      }
      notify(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  const previewDistance =
    session && gps
      ? haversineMeters(session.latitude, session.longitude, gps.lat, gps.lng)
      : null;
  const isInsidePreview =
    previewDistance !== null && session ? previewDistance <= session.geofence_radius : true;

  if (successRecord) {
    return (
      <div className="max-w-lg mx-auto py-6">
        <div className="bg-white rounded-3xl border border-emerald-200 p-8 text-center shadow-lg shadow-emerald-600/10">
          <div className="w-16 h-16 rounded-2xl bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto mb-4">
            <CheckCircle2 className="w-9 h-9" />
          </div>
          <span className="inline-block px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 text-xs font-bold uppercase tracking-wider">
            Attendance Verified
          </span>
          <h1 className="text-2xl font-extrabold text-slate-900 mt-3">You&apos;re Checked In!</h1>
          <p className="text-sm text-slate-500 mt-1">
            {successRecord.courseCode} — {successRecord.courseName}
          </p>

          <div className="mt-6 grid grid-cols-2 gap-3 text-left">
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
              <div className="text-[11px] text-slate-400 font-semibold">Distance to Classroom</div>
              <div className="text-base font-extrabold text-slate-900 mt-0.5">
                {successRecord.distanceMeters}m
                <span className="text-xs font-normal text-slate-400">
                  {' '}
                  / {successRecord.geofenceRadius}m
                </span>
              </div>
            </div>
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-100">
              <div className="text-[11px] text-slate-400 font-semibold">Status & Time</div>
              <div className="text-base font-extrabold text-emerald-600 capitalize mt-0.5">
                {successRecord.status}
              </div>
              <div className="text-[11px] text-slate-400">
                {new Date(successRecord.checkedInAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </div>
            </div>
          </div>

          <Link
            to="/student"
            className="mt-6 w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-slate-900 hover:bg-indigo-600 text-white text-sm font-semibold transition"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to My Dashboard
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-extrabold text-slate-900 tracking-tight">Smart Attendance Check-In</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Scan your lecturer&apos;s rotating QR code (or enter the session code) and verify your GPS location.
        </p>
      </div>

      {/* Step 1: Scan QR or Enter Code */}
      {!session ? (
        <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-5">
          <div className="flex rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setTab('qr')}
              className={`flex-1 inline-flex items-center justify-center gap-2 py-2.5 text-sm font-semibold rounded-lg transition ${
                tab === 'qr' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <ScanLine className="w-4 h-4" />
              Scan QR Code
            </button>
            <button
              type="button"
              onClick={() => setTab('code')}
              className={`flex-1 inline-flex items-center justify-center gap-2 py-2.5 text-sm font-semibold rounded-lg transition ${
                tab === 'code' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <Keyboard className="w-4 h-4" />
              Enter Session Code
            </button>
          </div>

          {tab === 'qr' ? (
            <QrScanner onScan={handleQrDecoded} />
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                lookupByCode(manualCode);
              }}
              className="space-y-4 py-4"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  6-Character Session Code
                </label>
                <input
                  type="text"
                  maxLength={8}
                  required
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value.toUpperCase())}
                  placeholder="e.g. X7K9P2"
                  className="w-full text-center font-mono text-2xl tracking-[0.35em] font-extrabold uppercase py-3.5 px-4 rounded-2xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
              <button
                type="submit"
                disabled={loadingSession}
                className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white text-sm font-bold shadow-md shadow-indigo-600/20 transition"
              >
                {loadingSession ? 'Finding Session...' : 'Find Attendance Session'}
              </button>
            </form>
          )}
        </div>
      ) : (
        /* Step 2: GPS Geofence Verification */
        <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="px-2.5 py-0.5 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-bold">
                {session.course_code}
              </span>
              <h2 className="text-lg font-extrabold text-slate-900 mt-1">{session.title}</h2>
              <p className="text-xs text-slate-500">
                {session.room} • Lecturer: {session.lecturer_name} • Geofence:{' '}
                <strong>{session.geofence_radius}m</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSession(null);
                setQrToken('');
                setOutOfRangeError(null);
              }}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800"
            >
              Change
            </button>
          </div>

          {alreadyCheckedIn ? (
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center gap-3 text-emerald-800 text-sm font-semibold">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              You already checked in to this session at{' '}
              {new Date(alreadyCheckedIn.checked_in_at).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}
              .
            </div>
          ) : !session.is_active ? (
            <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 flex items-center gap-3 text-rose-800 text-sm font-semibold">
              <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0" />
              This attendance session has already ended.
            </div>
          ) : (
            <>
              <GeofenceMap
                classroomLat={session.latitude}
                classroomLng={session.longitude}
                radius={session.geofence_radius}
                studentLat={gps?.lat ?? null}
                studentLng={gps?.lng ?? null}
                isInside={isInsidePreview}
                height="240px"
              />

              {/* Live GPS Status Card */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      gps
                        ? isInsidePreview
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-rose-100 text-rose-700'
                        : 'bg-indigo-100 text-indigo-700'
                    }`}
                  >
                    <MapPin className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-slate-900">
                      {locating
                        ? 'Acquiring high-accuracy GPS...'
                        : gps
                        ? isInsidePreview
                          ? `Inside Classroom Geofence (${previewDistance}m away)`
                          : `Outside Geofence (${previewDistance}m away)`
                        : 'Location Not Captured Yet'}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {gps
                        ? `GPS accuracy ±${gps.accuracy}m • Allowed radius: ${session.geofence_radius}m`
                        : gpsError || 'Click Refresh GPS to verify your physical presence.'}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={requestGps}
                  disabled={locating}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 shrink-0 transition"
                >
                  <LocateFixed className="w-3.5 h-3.5" />
                  {locating ? 'Locating...' : 'Refresh GPS'}
                </button>
              </div>

              {outOfRangeError && (
                <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <div>
                    <strong>Geofence Check Failed:</strong> Your device is{' '}
                    <strong>{outOfRangeError.distanceMeters}m</strong> from the classroom (maximum
                    allowed: <strong>{outOfRangeError.geofenceRadius}m</strong>). Move closer to the
                    classroom and retry.
                  </div>
                </div>
              )}

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={submitting || !gps}
                  onClick={() => submitCheckIn(false)}
                  className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-sm font-bold shadow-md shadow-emerald-600/20 transition"
                >
                  <ShieldCheck className="w-4 h-4" />
                  {submitting ? 'Verifying Check-In...' : 'Verify Location & Mark Attendance'}
                </button>

                {session.allow_demo_gps ? (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => submitCheckIn(true)}
                    className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100/70 text-indigo-700 text-xs font-semibold transition"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    Simulate Classroom GPS (Demo Mode Enabled by Lecturer)
                  </button>
                ) : null}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
