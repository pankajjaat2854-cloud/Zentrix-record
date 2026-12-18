import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createVoicePipeline,
  VOICE_EFFECTS,
  type VoiceEffectId,
  type VoicePipeline,
} from './audio/voiceEffects';
import { FloatingRecorderPanel, formatDuration } from './components/FloatingRecorderPanel';
import { RedTickOverlay } from './components/RedTickOverlay';

interface RecordedVideo {
  url: string;
  filename: string;
  ext: 'mp4' | 'webm';
  sizeBytes: number;
  durationSeconds: number;
  effectName: string;
}

function getSupportedVideoMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4;codecs=avc1,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return '';
}

function getSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4'];
  for (const type of candidates) {
    if (MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return '';
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function triggerAutoDownload(url: string, filename: string) {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  window.setTimeout(() => {
    document.body.removeChild(link);
  }, 150);
}

function EffectGlyph({ id, active }: { id: VoiceEffectId; active: boolean }) {
  const stroke = active ? '#EF4444' : '#94A3B8';
  const common = {
    width: 18,
    height: 18,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke,
    strokeWidth: 1.85,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  };

  switch (id) {
    case 'normal':
      return (
        <svg {...common}>
          <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
          <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
          <line x1="12" y1="19" x2="12" y2="22" />
        </svg>
      );
    case 'deep-man':
      return (
        <svg {...common}>
          <path d="M4 14v-4" />
          <path d="M8 17V7" />
          <path d="M12 20V4" />
          <path d="M16 17V7" />
          <path d="M20 14v-4" />
        </svg>
      );
    case 'child':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="8" />
          <path d="M9 10h.01" />
          <path d="M15 10h.01" />
          <path d="M9.5 14.5a3.5 3.5 0 0 0 5 0" />
        </svg>
      );
    case 'robot':
      return (
        <svg {...common}>
          <rect x="4" y="7" width="16" height="12" rx="3" />
          <path d="M12 7V3" />
          <circle cx="9.5" cy="12.5" r="1" />
          <circle cx="14.5" cy="12.5" r="1" />
          <path d="M9 16h6" />
        </svg>
      );
    case 'echo':
      return (
        <svg {...common}>
          <path d="M6 12a6 6 0 0 1 6-6" />
          <path d="M3 12a9 9 0 0 1 9-9" />
          <circle cx="12" cy="12" r="2.5" />
          <path d="M18 12a6 6 0 0 1-6 6" />
          <path d="M21 12a9 9 0 0 1-9 9" />
        </svg>
      );
    case 'cave':
      return (
        <svg {...common}>
          <path d="M3 20h18" />
          <path d="M5 20V11a7 7 0 0 1 14 0v9" />
          <path d="M9 20v-5a3 3 0 0 1 6 0v5" />
        </svg>
      );
    case 'radio':
      return (
        <svg {...common}>
          <rect x="3" y="8" width="18" height="12" rx="2" />
          <path d="M7 8 15 3" />
          <circle cx="8.5" cy="14" r="2" />
          <path d="M14 12h4" />
          <path d="M14 16h4" />
        </svg>
      );
    case 'alien':
      return (
        <svg {...common}>
          <path d="M12 3c4.5 0 7.5 3.4 7.5 7.6 0 4.5-3.9 9.4-7.5 10.4-3.6-1-7.5-5.9-7.5-10.4C4.5 6.4 7.5 3 12 3Z" />
          <path d="M8.5 11.5c.8 1 2 1.2 2.5.5" />
          <path d="M15.5 11.5c-.8 1-2 1.2-2.5.5" />
        </svg>
      );
    case 'whisper':
      return (
        <svg {...common}>
          <path d="M3 10h10a3 3 0 1 0-3-3" />
          <path d="M3 14h14a3 3 0 1 1-3 3" />
          <path d="M3 18h6" />
        </svg>
      );
    case 'monster':
      return (
        <svg {...common}>
          <path d="M5 9 3 4l4 2" />
          <path d="M19 9l2-5-4 2" />
          <rect x="5" y="7" width="14" height="13" rx="4" />
          <path d="M9 12h.01" />
          <path d="M15 12h.01" />
          <path d="M8.5 16.5h7" />
        </svg>
      );
    case 'chipmunk':
      return (
        <svg {...common}>
          <path d="M4 16c2-5 4-9 8-9s6 4 8 9" />
          <path d="M8 16v3" />
          <path d="M16 16v3" />
          <circle cx="12" cy="11" r="1.5" />
        </svg>
      );
    case 'telephone':
      return (
        <svg {...common}>
          <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6 19.8 19.8 0 0 1-3.1-8.7A2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.4 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2Z" />
        </svg>
      );
  }
}

export default function App() {
  const [selectedEffect, setSelectedEffect] = useState<VoiceEffectId>('normal');
  const [isRecording, setIsRecording] = useState(false);
  const [isPreparing, setIsPreparing] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [recordedVideo, setRecordedVideo] = useState<RecordedVideo | null>(null);
  const [micLevel, setMicLevel] = useState(0);
  const [voiceTestState, setVoiceTestState] = useState<'idle' | 'recording' | 'playing'>('idle');
  const [testAudioUrl, setTestAudioUrl] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const displayStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const pipelineRef = useRef<VoicePipeline | null>(null);
  const timerIntervalRef = useRef<number | null>(null);
  const meterRafRef = useRef<number | null>(null);
  const recordingStartTimeRef = useRef<number>(0);
  const chunksRef = useRef<Blob[]>([]);

  // Voice test refs
  const testRecorderRef = useRef<MediaRecorder | null>(null);
  const testStreamRef = useRef<MediaStream | null>(null);
  const testContextRef = useRef<AudioContext | null>(null);
  const testPipelineRef = useRef<VoicePipeline | null>(null);
  const testTimeoutRef = useRef<number | null>(null);
  const testAudioElRef = useRef<HTMLAudioElement | null>(null);

  const stopMeter = useCallback(() => {
    if (meterRafRef.current !== null) {
      cancelAnimationFrame(meterRafRef.current);
      meterRafRef.current = null;
    }
    setMicLevel(0);
  }, []);

  const startMeter = useCallback((analyser: AnalyserNode) => {
    stopMeter();
    const data = new Uint8Array(analyser.frequencyBinCount);
    const tick = () => {
      analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) {
        const v = (data[i] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / data.length);
      setMicLevel(Math.min(1, rms * 3.8));
      meterRafRef.current = requestAnimationFrame(tick);
    };
    meterRafRef.current = requestAnimationFrame(tick);
  }, [stopMeter]);

  const cleanupRecordingResources = useCallback(() => {
    if (timerIntervalRef.current !== null) {
      window.clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
    stopMeter();

    pipelineRef.current?.cleanup();
    pipelineRef.current = null;

    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }

    displayStreamRef.current?.getTracks().forEach((track) => track.stop());
    displayStreamRef.current = null;

    micStreamRef.current?.getTracks().forEach((track) => track.stop());
    micStreamRef.current = null;
  }, [stopMeter]);

  const cleanupVoiceTest = useCallback(() => {
    if (testTimeoutRef.current !== null) {
      window.clearTimeout(testTimeoutRef.current);
      testTimeoutRef.current = null;
    }
    if (testRecorderRef.current && testRecorderRef.current.state !== 'inactive') {
      try {
        testRecorderRef.current.stop();
      } catch {
        // Ignore stop errors
      }
    }
    testRecorderRef.current = null;
    testPipelineRef.current?.cleanup();
    testPipelineRef.current = null;

    if (testContextRef.current) {
      testContextRef.current.close().catch(() => {});
      testContextRef.current = null;
    }
    testStreamRef.current?.getTracks().forEach((t) => t.stop());
    testStreamRef.current = null;
    stopMeter();
  }, [stopMeter]);

  useEffect(() => {
    return () => {
      cleanupRecordingResources();
      cleanupVoiceTest();
    };
  }, [cleanupRecordingResources, cleanupVoiceTest]);

  const stopRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    } else {
      cleanupRecordingResources();
      setIsRecording(false);
    }
  }, [cleanupRecordingResources]);

  const startRecording = async () => {
    if (isRecording || isPreparing) return;

    setErrorMessage(null);
    cleanupVoiceTest();
    if (testAudioElRef.current) {
      testAudioElRef.current.pause();
    }
    setVoiceTestState('idle');

    if (!navigator.mediaDevices?.getDisplayMedia || !navigator.mediaDevices?.getUserMedia) {
      setErrorMessage(
        'Screen or microphone capture is not supported in this browser. Please open this page in Chrome, Edge, Firefox, or a supported mobile browser over HTTPS.'
      );
      return;
    }

    if (typeof MediaRecorder === 'undefined') {
      setErrorMessage('Video recording (MediaRecorder) is not supported in this browser.');
      return;
    }

    setIsPreparing(true);

    try {
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          frameRate: { ideal: 30, max: 60 },
        },
        audio: true,
      });
      displayStreamRef.current = displayStream;

      let micStream: MediaStream;
      try {
        micStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
      } catch (micErr) {
        displayStream.getTracks().forEach((t) => t.stop());
        displayStreamRef.current = null;
        throw micErr;
      }
      micStreamRef.current = micStream;

      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioCtx();
      audioContextRef.current = audioCtx;

      const pipeline = await createVoicePipeline(audioCtx, micStream, selectedEffect, displayStream);
      pipelineRef.current = pipeline;
      startMeter(pipeline.analyser);

      const combinedStream = new MediaStream([
        ...displayStream.getVideoTracks(),
        ...pipeline.outputStream.getAudioTracks(),
      ]);

      const mimeType = getSupportedVideoMimeType();
      const recorder = mimeType
        ? new MediaRecorder(combinedStream, { mimeType })
        : new MediaRecorder(combinedStream);

      mediaRecorderRef.current = recorder;
      chunksRef.current = [];
      const activeEffectPreset = VOICE_EFFECTS.find((e) => e.id === selectedEffect);
      const activeEffectName = activeEffectPreset?.name ?? 'Normal';

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const finalDuration = Math.max(
          1,
          Math.round((Date.now() - recordingStartTimeRef.current) / 1000)
        );
        const resolvedMime = recorder.mimeType || mimeType || 'video/webm';
        const ext: 'mp4' | 'webm' = resolvedMime.toLowerCase().includes('mp4') ? 'mp4' : 'webm';
        const blob = new Blob(chunksRef.current, { type: resolvedMime });
        chunksRef.current = [];

        const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        const safeEffectSlug = activeEffectName.toLowerCase().replace(/\s+/g, '-');
        const filename = `screencast-${safeEffectSlug}-${timestamp}.${ext}`;
        const url = URL.createObjectURL(blob);

        setRecordedVideo((prev) => {
          if (prev?.url) URL.revokeObjectURL(prev.url);
          return {
            url,
            filename,
            ext,
            sizeBytes: blob.size,
            durationSeconds: finalDuration,
            effectName: activeEffectName,
          };
        });

        triggerAutoDownload(url, filename);
        cleanupRecordingResources();
        setIsRecording(false);
      };

      // Stop cleanly if the user ends screen sharing from browser chrome
      const videoTrack = displayStream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
            mediaRecorderRef.current.stop();
          }
        };
      }

      recordingStartTimeRef.current = Date.now();
      setElapsedSeconds(0);
      setIsRecording(true);
      recorder.start(250);

      timerIntervalRef.current = window.setInterval(() => {
        const secs = Math.floor((Date.now() - recordingStartTimeRef.current) / 1000);
        setElapsedSeconds(secs);
      }, 250);
    } catch (err) {
      cleanupRecordingResources();
      setIsRecording(false);
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError') {
        setErrorMessage(
          'Permission was declined. Please allow both screen sharing and microphone access to record.'
        );
      } else if (name === 'NotFoundError') {
        setErrorMessage('No microphone was found on this device.');
      } else {
        setErrorMessage(
          err instanceof Error && err.message
            ? err.message
            : 'Unable to start screen recording on this device.'
        );
      }
    } finally {
      setIsPreparing(false);
    }
  };

  const handleVoiceTest = async () => {
    if (isRecording || isPreparing) return;
    setErrorMessage(null);

    if (voiceTestState === 'recording') {
      if (testTimeoutRef.current !== null) {
        window.clearTimeout(testTimeoutRef.current);
        testTimeoutRef.current = null;
      }
      if (testRecorderRef.current && testRecorderRef.current.state !== 'inactive') {
        testRecorderRef.current.stop();
      }
      return;
    }

    if (voiceTestState === 'playing') {
      testAudioElRef.current?.pause();
      setVoiceTestState('idle');
      return;
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMessage('Microphone access is not supported in this browser.');
      return;
    }

    try {
      const micStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });
      testStreamRef.current = micStream;

      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      testContextRef.current = ctx;

      const pipeline = await createVoicePipeline(ctx, micStream, selectedEffect);
      testPipelineRef.current = pipeline;
      startMeter(pipeline.analyser);

      const audioMime = getSupportedAudioMimeType();
      const recorder = audioMime
        ? new MediaRecorder(pipeline.outputStream, { mimeType: audioMime })
        : new MediaRecorder(pipeline.outputStream);

      testRecorderRef.current = recorder;
      const audioChunks: Blob[] = [];

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) audioChunks.push(e.data);
      };

      recorder.onstop = () => {
        const blob = new Blob(audioChunks, {
          type: recorder.mimeType || audioMime || 'audio/webm',
        });

        pipeline.cleanup();
        testPipelineRef.current = null;
        ctx.close().catch(() => {});
        testContextRef.current = null;
        micStream.getTracks().forEach((t) => t.stop());
        testStreamRef.current = null;
        stopMeter();

        if (blob.size === 0) {
          setVoiceTestState('idle');
          return;
        }

        const nextUrl = URL.createObjectURL(blob);
        setTestAudioUrl((prev) => {
          if (prev) URL.revokeObjectURL(prev);
          return nextUrl;
        });

        const audio = new Audio(nextUrl);
        testAudioElRef.current = audio;
        setVoiceTestState('playing');
        audio.onended = () => setVoiceTestState('idle');
        audio.onerror = () => setVoiceTestState('idle');
        audio.play().catch(() => setVoiceTestState('idle'));
      };

      setVoiceTestState('recording');
      recorder.start();

      testTimeoutRef.current = window.setTimeout(() => {
        if (testRecorderRef.current && testRecorderRef.current.state !== 'inactive') {
          testRecorderRef.current.stop();
        }
      }, 3200);
    } catch {
      cleanupVoiceTest();
      setVoiceTestState('idle');
      setErrorMessage('Could not access microphone for voice preview. Please check permissions.');
    }
  };

  useEffect(() => {
    return () => {
      if (testAudioUrl) URL.revokeObjectURL(testAudioUrl);
    };
  }, [testAudioUrl]);

  const activePreset = VOICE_EFFECTS.find((e) => e.id === selectedEffect) ?? VOICE_EFFECTS[0];

  return (
    <div className="min-h-screen bg-[#090A0F] text-[#F4F5F7]">
      <RedTickOverlay />

      {/* Minimal Top Bar */}
      <header className="border-b border-white/[0.08] bg-[#090A0F]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-red-600/15 border border-red-500/30"
              aria-hidden="true"
            >
              <span className="h-2.5 w-2.5 rounded-full bg-red-500" />
            </span>
            <h1 className="truncate text-base font-bold tracking-tight text-white sm:text-lg">
              ScreenCast Studio
            </h1>
          </div>

          <div className="hidden items-center gap-2 text-xs text-slate-400 sm:flex shrink-0">
            <span>Screen &amp; Mic Capture</span>
            <span aria-hidden="true">·</span>
            <span>Echo &amp; Noise Filter Active</span>
          </div>
        </div>
      </header>

      {/* Main Studio Workspace */}
      <main className="mx-auto max-w-6xl px-4 py-5 pb-24 sm:px-6 sm:py-8">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
          {/* Left Column: Capture Controls & 12 Voice Effects */}
          <div className="space-y-6 lg:col-span-7">
            {/* Primary Capture Card */}
            <section className="rounded-2xl border border-white/[0.08] bg-[#12141C] p-4 sm:p-6">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-lg font-semibold tracking-tight text-white sm:text-xl">
                    Screen &amp; Voice Recorder
                  </h2>
                  <p className="mt-1 text-sm text-slate-400">
                    Active effect:{' '}
                    <span className="font-medium text-white">{activePreset.name}</span>
                    <span className="mx-1.5 text-slate-600" aria-hidden="true">
                      ·
                    </span>
                    <span>{activePreset.subtitle}</span>
                  </p>
                </div>

                {/* Live Input Meter */}
                <div className="flex items-center gap-2.5 sm:justify-end">
                  <span className="text-xs font-medium text-slate-400 whitespace-nowrap">
                    Mic Level
                  </span>
                  <div
                    className="h-2 w-28 overflow-hidden rounded-full bg-white/[0.07]"
                    aria-hidden="true"
                  >
                    <div
                      className="h-full rounded-full bg-red-500 transition-transform duration-75 origin-left"
                      style={{ transform: `scaleX(${Math.max(0.04, micLevel)})` }}
                    />
                  </div>
                </div>
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="mt-4 rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-sm text-red-200"
                >
                  {errorMessage}
                </div>
              )}

              {/* Primary Buttons */}
              <div className="mt-5 flex flex-col gap-3 sm:flex-row">
                {!isRecording ? (
                  <button
                    type="button"
                    onClick={startRecording}
                    disabled={isPreparing}
                    className="flex min-h-[52px] flex-1 items-center justify-center gap-2.5 whitespace-nowrap rounded-xl bg-red-600 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-red-500 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#12141C]"
                  >
                    <span className="h-3 w-3 rounded-full bg-white" aria-hidden="true" />
                    <span>{isPreparing ? 'Requesting Permissions...' : 'Start Recording'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={stopRecording}
                    className="flex min-h-[52px] flex-1 items-center justify-center gap-2.5 whitespace-nowrap rounded-xl bg-red-600 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-red-500 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#12141C]"
                  >
                    <span className="h-3 w-3 rounded-[2px] bg-white" aria-hidden="true" />
                    <span>Stop Recording ({formatDuration(elapsedSeconds)})</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleVoiceTest}
                  disabled={isRecording || isPreparing}
                  className="flex min-h-[52px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-white/12 bg-[#191C27] px-5 py-3 text-sm font-medium text-slate-100 transition-colors hover:border-white/25 hover:bg-[#202433] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#12141C]"
                >
                  {voiceTestState === 'idle' && <span>Test Voice (3s)</span>}
                  {voiceTestState === 'recording' && (
                    <span className="text-red-400">Listening... Tap to Play</span>
                  )}
                  {voiceTestState === 'playing' && (
                    <span className="text-emerald-400">Playing Effect...</span>
                  )}
                </button>
              </div>
            </section>

            {/* 12 Voice Effects Grid */}
            <section className="rounded-2xl border border-white/[0.08] bg-[#12141C] p-4 sm:p-6">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold tracking-tight text-white sm:text-lg">
                    Voice Effects
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-400 sm:text-sm">
                    Select one of 12 real-time Web Audio voice presets before you start recording.
                  </p>
                </div>
                <span className="text-xs text-slate-400">
                  {isRecording ? 'Locked while recording' : '12 presets ready'}
                </span>
              </div>

              <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4">
                {VOICE_EFFECTS.map((effect) => {
                  const isSelected = selectedEffect === effect.id;
                  return (
                    <button
                      key={effect.id}
                      type="button"
                      disabled={isRecording || isPreparing}
                      onClick={() => setSelectedEffect(effect.id)}
                      aria-pressed={isSelected}
                      className={`group flex min-h-[68px] flex-col items-start justify-between rounded-xl border p-3 text-left transition-colors active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-55 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#12141C] ${
                        isSelected
                          ? 'border-red-500/80 bg-red-500/12 text-white'
                          : 'border-white/[0.08] bg-[#171A24] text-slate-200 hover:border-white/20 hover:bg-[#1D212E]'
                      }`}
                    >
                      <div className="flex w-full items-center justify-between gap-2">
                        <EffectGlyph id={effect.id} active={isSelected} />
                        {isSelected && (
                          <span className="text-[11px] font-semibold text-red-400">Active</span>
                        )}
                      </div>
                      <div className="mt-2 w-full">
                        <div className="truncate text-sm font-semibold leading-tight whitespace-nowrap">
                          {effect.name}
                        </div>
                        <div className="mt-0.5 truncate text-[11px] text-slate-400">
                          {effect.subtitle}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Right Column: Video Preview Player & Quick Workflow */}
          <div className="space-y-6 lg:col-span-5">
            <section className="rounded-2xl border border-white/[0.08] bg-[#12141C] p-4 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-base font-semibold tracking-tight text-white sm:text-lg">
                  Recording Preview
                </h2>
                {recordedVideo && (
                  <button
                    type="button"
                    onClick={() => {
                      if (recordedVideo.url) URL.revokeObjectURL(recordedVideo.url);
                      setRecordedVideo(null);
                    }}
                    className="min-h-[44px] shrink-0 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-medium text-slate-400 transition-colors hover:bg-white/[0.06] hover:text-white"
                  >
                    Clear
                  </button>
                )}
              </div>

              {recordedVideo ? (
                <div className="mt-4 space-y-4">
                  <div className="overflow-hidden rounded-xl border border-white/10 bg-black">
                    <video
                      key={recordedVideo.url}
                      src={recordedVideo.url}
                      controls
                      playsInline
                      className="aspect-video w-full bg-black object-contain"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
                    <span className="font-medium text-slate-200">{recordedVideo.effectName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">
                      {formatDuration(recordedVideo.durationSeconds)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">
                      {formatFileSize(recordedVideo.sizeBytes)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="uppercase">{recordedVideo.ext}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => triggerAutoDownload(recordedVideo.url, recordedVideo.filename)}
                    className="flex min-h-[48px] w-full items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-white/12 bg-[#191C27] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:border-white/25 hover:bg-[#222636] active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 focus-visible:ring-offset-2 focus-visible:ring-offset-[#12141C]"
                  >
                    <svg
                      width="17"
                      height="17"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                      <polyline points="7 10 12 15 17 10" />
                      <line x1="12" y1="15" x2="12" y2="3" />
                    </svg>
                    <span>Download Video Again</span>
                  </button>
                </div>
              ) : (
                <div className="mt-4 flex flex-col items-center justify-center rounded-xl border border-dashed border-white/12 bg-[#0E1017] px-5 py-12 text-center">
                  <div
                    className="flex h-12 w-12 items-center justify-center rounded-full border border-white/10 bg-[#171A24] text-slate-400"
                    aria-hidden="true"
                  >
                    <svg
                      width="22"
                      height="22"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <polygon points="5 3 19 12 5 21 5 3" />
                    </svg>
                  </div>
                  <p className="mt-3 text-sm font-medium text-slate-200">
                    Your finished recording appears here
                  </p>
                  <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-400">
                    When you press Stop, the video automatically downloads to your Downloads folder
                    and loads in this preview player.
                  </p>
                </div>
              )}
            </section>

            {/* Concise Capture Guide */}
            <section className="rounded-2xl border border-white/[0.08] bg-[#12141C] p-4 sm:p-6">
              <h2 className="text-sm font-semibold text-white">How It Works</h2>
              <ol className="mt-3 space-y-2.5 text-xs leading-relaxed text-slate-400 sm:text-sm">
                <li className="flex gap-2.5">
                  <span className="font-mono-tabular font-semibold text-red-400">01.</span>
                  <span>
                    Pick any of the 12 voice effects and optionally tap{' '}
                    <strong className="font-medium text-slate-200">Test Voice</strong> to hear it.
                  </span>
                </li>
                <li className="flex gap-2.5">
                  <span className="font-mono-tabular font-semibold text-red-400">02.</span>
                  <span>
                    Tap <strong className="font-medium text-slate-200">Start Recording</strong> and
                    allow screen share plus microphone access (echo cancellation &amp; noise
                    suppression enabled).
                  </span>
                </li>
                <li className="flex gap-2.5">
                  <span className="font-mono-tabular font-semibold text-red-400">03.</span>
                  <span>
                    Use the floating corner <strong className="font-medium text-slate-200">Stop</strong>{' '}
                    button anytime to save your video automatically and preview it right away.
                  </span>
                </li>
              </ol>
            </section>
          </div>
        </div>
      </main>

      {/* Floating Corner Panel During Recording */}
      {isRecording && (
        <FloatingRecorderPanel elapsedSeconds={elapsedSeconds} onStop={stopRecording} />
      )}
    </div>
  );
}
