// The picture editor on the website: a window over the page. The logic and the picture itself are
// in components/ImageCropper.jsx.
import { Btn, Icon, Seg } from './kit';

const KEYS = { ArrowLeft: [-8, 0], ArrowRight: [8, 0], ArrowUp: [0, -8], ArrowDown: [0, 8] };

export default function ImageCropper({ title, hint, stage, ready, error, shapes, shape, setShape, level, setLevel, turnIt, flipIt, reset, another, nudge, cancel, done, saving }) {
  const off = !ready || saving;
  return (
    <div className="w-popwrap">
      <div className="w-pop w-cropwin">
        <div className="w-cardhead"><h2>{title}</h2><Btn kind="n" icon="x" label="Close" disabled={saving} onClick={cancel} /></div>
        <div
          className="w-cropstage" tabIndex={0} role="group" aria-label="Picture. Use the arrow keys to move it."
          onKeyDown={(e) => { const k = KEYS[e.key]; if (k && !off) { e.preventDefault(); nudge(...k); } }}
        >
          {stage}
        </div>
        <div className="w-croptools">
          <p className={error ? 'w-croperr' : 'w-sub'} role={error ? 'alert' : undefined}>{error || hint}</p>
          <div className="w-cropzoom">
            <Icon n="minus" s={18} />
            <input type="range" min="0" max="100" step="1" aria-label="Zoom" value={Math.round(level * 100)} disabled={off} onChange={(e) => setLevel(Number(e.target.value) / 100)} />
            <Icon n="plus" s={18} />
          </div>
          {shapes ? <div className="w-croprow"><Seg options={shapes} value={shape} onChange={setShape} disabled={off} /></div> : null}
          <div className="w-croprow">
            <Btn kind="g" small icon="rotate" disabled={off} onClick={turnIt}>Rotate</Btn>
            <Btn kind="g" small icon="flip" disabled={off} onClick={flipIt}>Flip</Btn>
            <Btn kind="g" small icon="reset" disabled={off} onClick={reset}>Reset</Btn>
            <Btn kind="g" small icon="image" disabled={saving} onClick={another}>Another picture</Btn>
          </div>
        </div>
        <div className="w-popactions"><Btn kind="g" disabled={saving} onClick={cancel}>Cancel</Btn><Btn icon="check" busy={saving} disabled={!ready} onClick={done}>Use this picture</Btn></div>
      </div>
    </div>
  );
}
