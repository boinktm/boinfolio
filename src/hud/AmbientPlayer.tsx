import { useEffect, useRef, useState } from 'react';
import { Pause, Play, SkipForward } from 'lucide-react';
import { useAudioSFX } from '../hooks/useAudioSFX';

const tracks = [
  { title: 'AMB_01_BLUE_HOUR.WAV', file: 'blue-hour.wav' },
  { title: 'AMB_02_SATELLITE.WAV', file: 'satellite.wav' },
  { title: 'AMB_03_RETURN_TO_ZERO.WAV', file: 'return-to-zero.wav' },
] as const;
const clock = (time: number) => `${String(Math.floor(time / 60)).padStart(2, '0')}:${String(Math.floor(time % 60)).padStart(2, '0')}`;

export function AmbientPlayer({ animate }: { animate: boolean }) {
  const { engine, status, muted } = useAudioSFX();
  const audio = useRef<HTMLAudioElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const analyser = useRef<AnalyserNode | null>(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [error, setError] = useState('');
  const track = tracks[index]!;

  useEffect(() => { const element = audio.current; return () => { if (element) { element.pause(); engine.disconnectMedia(element); } }; }, [engine]);
  useEffect(() => { if (status !== 'running') audio.current?.pause(); }, [status]);
  useEffect(() => {
    const element = canvas.current; const context = element?.getContext('2d');
    if (!element || !context) return;
    const data = new Uint8Array(64); let frame = 0; let phase = 0;
    const draw = () => {
      context.clearRect(0, 0, element.width, element.height);
      if (playing && !muted && analyser.current) analyser.current.getByteFrequencyData(data);
      const mid = element.height / 2; const bars = 40; const gap = element.width / bars;
      context.fillStyle = '#9fd6ff';
      for (let i = 0; i < bars; i++) {
        const envelope = Math.sin(i / (bars - 1) * Math.PI);
        const live = playing ? (data[Math.floor(i / bars * 48)] ?? 0) / 255 : 0;
        const idle = .12 + .08 * Math.sin(i * .9 + phase);
        const h = Math.max(1, (live * .9 + idle) * envelope * mid);
        context.globalAlpha = .45 + envelope * .55;
        context.fillRect(i * gap, mid - h, Math.max(1, gap * .45), h * 2);
      }
      phase += .05;
      if (animate) frame = requestAnimationFrame(draw);
    };
    draw(); return () => cancelAnimationFrame(frame);
  }, [playing, muted, animate]);

  async function play(next = index) {
    const element = audio.current; if (!element) return;
    try {
      setError('');
      await engine.unlock();
      analyser.current = engine.connectMedia(element);
      if (next !== index || !element.getAttribute('src')) {
        element.src = `${import.meta.env.BASE_URL}audio/${tracks[next]!.file}`; setIndex(next); setTime(0); setDuration(0);
      }
      await element.play();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Playback failed'); }
  }

  return <section className="hud-player hud-box" aria-label="Ambient audio player">
    <audio ref={audio} preload="none" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onTimeUpdate={event => setTime(event.currentTarget.currentTime)}
      onLoadedMetadata={event => setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0)}
      onEnded={() => void play((index + 1) % tracks.length)} onError={() => setError('Track unavailable')} />
    <button className="player-toggle" aria-label={playing ? 'Pause ambient track' : 'Play ambient track'} onClick={() => { if (playing) audio.current?.pause(); else void play(); }}>{playing ? <Pause size={18} /> : <Play size={18} />}</button>
    <div className="player-body">
      <div className="player-row"><span className="player-title">{track.title}</span><span>{clock(playing || time ? time : duration)}</span></div>
      <div className="player-progress"><i style={{ width: `${duration ? time / duration * 100 : 0}%` }} /></div>
      <div className="player-row small"><span>{error ? 'ERR // ' + error.toUpperCase() : playing ? 'STREAM // LIVE' : 'STANDBY'}</span><canvas ref={canvas} width={120} height={22} aria-hidden="true" /><button className="player-next" aria-label="Next track" onClick={() => void play((index + 1) % tracks.length)}><SkipForward size={12} /></button></div>
    </div>
  </section>;
}
