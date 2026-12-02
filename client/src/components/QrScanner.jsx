import React, { useEffect, useId, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { Camera, CameraOff, AlertTriangle } from 'lucide-react';

export default function QrScanner({ onScan }) {
  const reactId = useId().replace(/:/g, '');
  const elementId = `geo-qr-reader-${reactId}`;
  const scannerRef = useRef(null);
  const [active, setActive] = useState(false);
  const [error, setError] = useState('');

  async function stopScanner() {
    if (scannerRef.current) {
      try {
        if (scannerRef.current.isScanning) {
          await scannerRef.current.stop();
        }
        scannerRef.current.clear();
      } catch {
        // Ignore cleanup errors
      }
      scannerRef.current = null;
    }
    setActive(false);
  }

  async function startScanner() {
    setError('');
    try {
      const scanner = new Html5Qrcode(elementId);
      scannerRef.current = scanner;
      setActive(true);

      await scanner.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        (decodedText) => {
          stopScanner();
          onScan?.(decodedText);
        },
        () => {
          // Ignore per-frame decode misses
        }
      );
    } catch (err) {
      setActive(false);
      setError(
        err?.message?.includes('NotAllowedError') || String(err).includes('Permission')
          ? 'Camera permission was denied. Allow camera access or use the 6-character Session Code tab.'
          : 'Could not start camera. Make sure you are on HTTPS or localhost, or use the Session Code tab.'
      );
    }
  }

  useEffect(() => {
    return () => {
      stopScanner();
    };
  }, []);

  return (
    <div className="space-y-3">
      <div className="relative rounded-2xl overflow-hidden bg-slate-950 border border-slate-800 min-h-[260px] flex flex-col items-center justify-center">
        <div id={elementId} className="w-full" />
        {!active && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center">
            <div className="w-14 h-14 rounded-2xl bg-indigo-500/20 text-indigo-300 flex items-center justify-center mb-3">
              <Camera className="w-7 h-7" />
            </div>
            <p className="text-sm font-medium text-slate-200 mb-1">Ready to Scan Classroom QR</p>
            <p className="text-xs text-slate-400 max-w-xs mb-4">
              Point your camera at the rotating QR code displayed by your lecturer.
            </p>
            <button
              type="button"
              onClick={startScanner}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-semibold shadow-lg shadow-indigo-600/30 transition"
            >
              <Camera className="w-4 h-4" />
              Open Camera Scanner
            </button>
          </div>
        )}
      </div>

      {active && (
        <button
          type="button"
          onClick={stopScanner}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-sm font-medium transition"
        >
          <CameraOff className="w-4 h-4" />
          Stop Camera
        </button>
      )}

      {error && (
        <div className="flex items-start gap-2.5 p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
