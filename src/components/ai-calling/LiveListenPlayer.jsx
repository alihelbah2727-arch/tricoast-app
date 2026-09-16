import React, { useEffect, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Loader2, Headphones, Volume2, VolumeX, X, AlertTriangle, Radio, Mic } from 'lucide-react';

/**
 * Listen-in dialog for an AI call.
 *
 * - While the Vapi call is live (monitor.listenUrl present), streams raw call
 *   audio over a WebSocket and plays it through the Web Audio API.
 * - Polls the call status; once the call ends, closes the stream and switches
 *   to the finished recording via getAICallRecordingUrl.
 * - If the Vapi assistant's monitor plan is not enabled, shows a clear message.
 *
 * Props: { callLogId?, queueId?, recordingUrl?, customerName, onClose }
 */
const SAMPLE_RATES = [8000, 16000, 24000, 48000];

export default function LiveListenPlayer({ callLogId, queueId, recordingUrl, customerName, onClose }) {
  const [phase, setPhase] = useState('loading'); // loading | live | recording | error
  const [error, setError] = useState('');
  const [listenUrl, setListenUrl] = useState('');
  const [callStatus, setCallStatus] = useState('');
  const [muted, setMuted] = useState(false);
  const [sampleRate, setSampleRate] = useState(8000);
  const [format, setFormat] = useState('pcm16'); // pcm16 | mulaw

  const wsRef = useRef(null);
  const audioCtxRef = useRef(null);
  const nextTimeRef = useRef(0);
  const gainRef = useRef(null);
  const pollRef = useRef(null);
  const recordingUrlState = useRef(recordingUrl);
  const resolvedCallLogIdRef = useRef(callLogId || '');
  const formatRef = useRef('pcm16');
  const sampleRateRef = useRef(8000);
  const [finalRecordingUrl, setFinalRecordingUrl] = useState(null);

  // μ-law → linear PCM decode table (G.711 μ-law)
  const mulawTable = useRef(null);
  if (!mulawTable.current) {
    const table = new Int16Array(256);
    for (let i = 0; i < 256; i++) {
      let b = ~i;
      const sign = b & 0x80;
      let exponent = (b >> 4) & 0x07;
      let mantissa = b & 0x0f;
      let sample = (mantissa << 3) + 8;
      sample = sample << exponent;
      sample = sign ? -(sample + 0x100) : sample + 0x100;
      if (sample > 32767) sample = 32767;
      if (sample < -32768) sample = -32768;
      table[i] = sample;
    }
    mulawTable.current = table;
  }

  // Keep refs in sync so live dropdown changes take effect on the running stream.
  useEffect(() => { formatRef.current = format; }, [format]);
  useEffect(() => { sampleRateRef.current = sampleRate; }, [sampleRate]);

  const decodePcm = (buf, fmt) => {
    const view = new DataView(buf);
    const len = fmt === 'mulaw' ? buf.byteLength : Math.floor(buf.byteLength / 2);
    const out = new Float32Array(len);
    if (fmt === 'mulaw') {
      const table = mulawTable.current;
      for (let i = 0; i < len; i++) out[i] = table[view.getUint8(i)] / 32768;
    } else {
      for (let i = 0; i < len; i++) out[i] = view.getInt16(i * 2, true) / 32768;
    }
    return out;
  };

  const scheduleAudio = (buf) => {
    const ctx = audioCtxRef.current;
    if (!ctx) return;
    const fmt = formatRef.current;
    const rate = sampleRateRef.current;
    const float = decodePcm(buf, fmt);
    if (!float.length) return;
    const audioBuf = ctx.createBuffer(1, float.length, rate);
    audioBuf.copyToChannel(float, 0);
    const src = ctx.createBufferSource();
    src.buffer = audioBuf;
    src.connect(gainRef.current);
    const now = ctx.currentTime;
    const startAt = Math.max(now, nextTimeRef.current);
    src.start(startAt);
    nextTimeRef.current = startAt + audioBuf.duration;
  };

  const stopStream = () => {
    if (wsRef.current) {
      try { wsRef.current.close(); } catch (_) {}
      wsRef.current = null;
    }
    if (pollRef.current) {
      clearInterval(pollRef.current);
      pollRef.current = null;
    }
    if (audioCtxRef.current) {
      try { audioCtxRef.current.close(); } catch (_) {}
      audioCtxRef.current = null;
    }
    nextTimeRef.current = 0;
  };

  const startStream = (url) => {
    stopStream();
    const Ctx = window.AudioContext || window.webkitAudioContext;
    audioCtxRef.current = new Ctx();
    const gain = audioCtxRef.current.createGain();
    gain.gain.value = muted ? 0 : 1;
    gain.connect(audioCtxRef.current.destination);
    gainRef.current = gain;
    nextTimeRef.current = audioCtxRef.current.currentTime;

    const ws = new WebSocket(url);
    wsRef.current = ws;
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => { if (audioCtxRef.current?.state === 'suspended') audioCtxRef.current.resume(); };
    ws.onmessage = (ev) => {
      if (ev.data instanceof ArrayBuffer) scheduleAudio(ev.data);
    };
    ws.onerror = () => setError('Live audio stream error');
    ws.onclose = () => { /* status poll will decide next phase */ };
    setPhase('live');
  };

  const switchToRecording = async () => {
    stopStream();
    setPhase('recording');
    if (recordingUrlState.current) { setFinalRecordingUrl(recordingUrlState.current); return; }
    const logId = resolvedCallLogIdRef.current || callLogId;
    if (!logId) { setError('Recording is not available for this call yet'); return; }
    try {
      const r = await base44.functions.invoke('getAICallRecordingUrl', { call_log_id: logId });
      const res = r?.data || r;
      if (res?.url) setFinalRecordingUrl(res.url);
      else setError(res?.error || 'No recording available');
    } catch (e) {
      setError(e?.message || 'Failed to load recording');
    }
  };

  const pollStatus = async () => {
    try {
      const payload = callLogId ? { call_log_id: callLogId } : { queue_id: queueId };
      const r = await base44.functions.invoke('getAICallListenUrl', payload);
      const res = r?.data || r;
      if (res?.error) return;
      setCallStatus(res.status || '');
      // Call ended → switch to recording playback.
      if (!res.is_live) {
        switchToRecording();
      }
    } catch (_) { /* keep streaming on transient poll errors */ }
  };

  // Initial load: fetch the listen url and start streaming if live.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const payload = callLogId ? { call_log_id: callLogId } : { queue_id: queueId };
        const r = await base44.functions.invoke('getAICallListenUrl', payload);
        const res = r?.data || r;
        if (cancelled) return;
        if (res?.error) { setError(res.error); setPhase('error'); return; }
        if (res?.call_log_id) resolvedCallLogIdRef.current = res.call_log_id;
        setCallStatus(res.status || '');
        // If a recording was already passed in and the call isn't live, just play it.
        if (!res.is_live && recordingUrlState.current) {
          setFinalRecordingUrl(recordingUrlState.current);
          setPhase('recording');
          return;
        }
        if (!res.is_live) {
          // Ended but no recording url provided — try to fetch recording.
          switchToRecording();
          return;
        }
        if (!res.listenUrl) {
          setError('Live monitoring is not enabled for this Vapi assistant. Enable the monitor plan in the Vapi dashboard to use live listen-in.');
          setPhase('error');
          return;
        }
        setListenUrl(res.listenUrl);
        startStream(res.listenUrl);
        pollRef.current = setInterval(pollStatus, 10000);
      } catch (e) {
        if (cancelled) return;
        setError(e?.message || 'Failed to start listen-in');
        setPhase('error');
      }
    })();
    return () => { cancelled = true; stopStream(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [callLogId, queueId]);

  // Apply mute toggle live.
  useEffect(() => {
    if (gainRef.current && audioCtxRef.current) {
      gainRef.current.gain.setValueAtTime(muted ? 0 : 1, audioCtxRef.current.currentTime);
    }
  }, [muted]);

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/50" />
      <div
        className="relative w-full max-w-md rounded-2xl bg-white shadow-2xl border border-[#e0e5f4] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#eceef5] bg-[linear-gradient(135deg,#f8f7ff,#fff)]">
          <h3 className="m-0 text-[16px] font-semibold flex items-center gap-2">
            <Headphones className="w-4 h-4 text-[#6259d9]" /> Listen-in
            {customerName && <span className="text-[#7a84a2] font-normal text-[12px]">· {customerName}</span>}
          </h3>
          <button type="button" onClick={onClose} className="border-0 bg-[#eef0fa] text-[#444f82] rounded-[8px] w-[28px] h-[28px] cursor-pointer hover:bg-[#6259d9] hover:text-white">
            <X className="w-4 h-4 mx-auto" />
          </button>
        </div>

        <div className="p-5">
          {phase === 'loading' && (
            <div className="flex items-center gap-2 text-[13px] text-[#7a84a2] py-6 justify-center">
              <Loader2 className="w-4 h-4 animate-spin" /> Connecting to live call…
            </div>
          )}

          {phase === 'live' && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-[12px] font-semibold text-[#27724c] bg-[#e8f4ed] rounded-lg px-3 py-2">
                <Radio className="w-4 h-4" /> LIVE
                <span className="ml-auto text-[#7a84a2] font-normal">{callStatus || 'streaming'}</span>
              </div>
              <p className="m-0 text-[12px] text-[#687394] leading-[1.5]">
                Streaming live call audio in real time. When the call ends, this automatically switches to the full recording.
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#e0e5f3] bg-white text-[12px] font-semibold cursor-pointer hover:bg-[#f7f8ff]"
                >
                  {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
                  {muted ? 'Unmute' : 'Mute'}
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#e0e5f3] bg-white text-[12px] font-semibold text-[#d65340] cursor-pointer hover:bg-[#fff5f3]"
                >
                  <X className="w-3.5 h-3.5" /> Stop
                </button>
              </div>
              <div className="flex items-center gap-3 pt-1 border-t border-[#f0f1f7]">
                <label className="text-[11px] text-[#7a84a2] flex items-center gap-1.5">
                  Audio format:
                  <select value={format} onChange={(e) => setFormat(e.target.value)} className="border border-[#e0e5f3] rounded-md text-[11px] px-1.5 py-1 bg-white">
                    <option value="pcm16">PCM 16-bit</option>
                    <option value="mulaw">μ-law</option>
                  </select>
                </label>
                <label className="text-[11px] text-[#7a84a2] flex items-center gap-1.5">
                  Sample rate:
                  <select value={sampleRate} onChange={(e) => setSampleRate(Number(e.target.value))} className="border border-[#e0e5f3] rounded-md text-[11px] px-1.5 py-1 bg-white">
                    {SAMPLE_RATES.map((sr) => <option key={sr} value={sr}>{sr} Hz</option>)}
                  </select>
                </label>
              </div>
              <p className="m-0 text-[10px] text-[#9aa3bd] leading-[1.4]">
                If audio sounds distorted or pitched wrong, switch the format / sample rate above.
              </p>
            </div>
          )}

          {phase === 'recording' && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-[12px] font-semibold text-[#1b2a4a] bg-[#eef0fa] rounded-lg px-3 py-2">
                <Mic className="w-4 h-4 text-[#6259d9]" /> Recording
                <span className="ml-auto text-[#7a84a2] font-normal">call ended</span>
              </div>
              {finalRecordingUrl ? (
                <audio controls autoPlay src={finalRecordingUrl} className="w-full" />
              ) : error ? (
                <p className="m-0 text-[12px] text-[#b44545]">{error}</p>
              ) : (
                <div className="flex items-center gap-2 text-[12px] text-[#7a84a2] py-2">
                  <Loader2 className="w-4 h-4 animate-spin" /> Loading recording…
                </div>
              )}
            </div>
          )}

          {phase === 'error' && (
            <div className="flex items-start gap-2 text-[12px] text-[#b44545] py-3">
              <AlertTriangle className="w-4 h-4 mt-[1px] shrink-0" />
              <span className="leading-[1.5]">{error || 'Could not start listen-in.'}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}