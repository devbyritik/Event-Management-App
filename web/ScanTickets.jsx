// Website: gate scanner. Uses the computer's (or phone browser's) camera, or a picture of the
// ticket. The QR reader is zxing, served from public/scan. Checking the ticket itself is the
// same code as in the app (onScanned in app/scanTickets/[id].jsx).
import { useCallback, useEffect, useRef, useState } from 'react';
import { formatDateTime } from '../constants/rewards';
import { HOLDER_ROLE_LABEL, isDaily } from '../lib/tickets';
import { loadScript } from '../lib/webFiles';
import { Btn, Card, Empty, Icon, Loading, Note, Page, Split } from './kit';

let reader = null;
function getReader() {
  if (!reader) {
    reader = loadScript('/scan/zxing-reader.js').then(async () => {
      const Z = window.ZXingWASM;
      await Z.prepareZXingModule({ overrides: { locateFile: (p, prefix) => (p.endsWith('.wasm') ? `/scan/${p}` : prefix + p) }, fireImmediately: true });
      return Z;
    });
    reader.catch(() => { reader = null; });
  }
  return reader;
}

async function readQr(source, width, height, thorough) {
  const Z = await getReader();
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);
  const found = await Z.readBarcodes(ctx.getImageData(0, 0, width, height), { formats: ['QRCode'], maxNumberOfSymbols: 1, tryHarder: thorough });
  return found.find((f) => f.isValid && f.text)?.text || '';
}

const CAMERA_ERRORS = {
  NotAllowedError: 'Camera access is blocked. Allow the camera from the icon next to the web address, then try again.',
  NotFoundError: 'No camera was found on this computer. You can upload a picture of the ticket instead.',
  NotReadableError: 'The camera is being used by another program. Close it and try again.',
};

export default function ScanTickets({ state, event, busy, result, look, admitted, onScanned, onNext }) {
  const video = useRef(null);
  const [camera, setCamera] = useState('idle'); // idle | starting | on
  const [error, setError] = useState('');
  const [facing, setFacing] = useState('environment');
  const [reading, setReading] = useState(false);
  const stream = useRef(null);
  const file = useRef(null);
  const wanted = useRef(0);

  const stop = useCallback(() => {
    wanted.current += 1;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  }, []);

  const start = useCallback(async (side) => {
    stop();
    const turn = wanted.current;
    setError('');
    setCamera('starting');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamera('idle');
      setError('The camera works only on a secure (https) address. You can upload a picture of the ticket instead.');
      return;
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: side }, width: { ideal: 1280 }, height: { ideal: 720 } } });
      if (turn !== wanted.current) { s.getTracks().forEach((t) => t.stop()); return; } // left the page meanwhile
      stream.current = s;
      video.current.srcObject = s;
      await video.current.play();
      setCamera('on');
    } catch (e) {
      if (turn !== wanted.current) return;
      stop();
      setCamera('idle');
      setError(CAMERA_ERRORS[e?.name] || 'The camera could not be started. You can upload a picture of the ticket instead.');
    }
  }, [stop]);

  useEffect(() => stop, [stop]); // leaving the page turns the camera off

  // Look for a QR in the picture a few times a second, only while waiting for a ticket.
  const scanned = useRef(onScanned);
  useEffect(() => { scanned.current = onScanned; });
  const waiting = camera === 'on' && !result && !busy;
  useEffect(() => {
    if (!waiting) return undefined;
    let alive = true;
    let timer;
    const look1 = async () => {
      const v = video.current;
      if (v?.videoWidth) {
        try {
          const k = Math.min(1, 960 / v.videoWidth);
          const data = await readQr(v, Math.round(v.videoWidth * k), Math.round(v.videoHeight * k), false);
          if (alive && data) { scanned.current({ data }); return; }
        } catch (e) {
          if (alive) setError(e?.message || 'The QR reader could not start.');
          return;
        }
      }
      if (alive) timer = setTimeout(look1, 150);
    };
    look1();
    return () => { alive = false; clearTimeout(timer); };
  }, [waiting]);

  const fromPicture = async (e) => {
    const picked = e.target.files?.[0];
    e.target.value = '';
    if (!picked) return;
    setReading(true);
    setError('');
    try {
      const img = await createImageBitmap(picked);
      const long = Math.max(img.width, img.height);
      let data = '';
      for (const side of [1600, 800, 2600]) { // large photos and small screenshots
        const k = Math.min(1, side / long);
        data = await readQr(img, Math.round(img.width * k), Math.round(img.height * k), true);
        if (data) break;
      }
      if (data) await onScanned({ data });
      else setError('No QR code was found in that picture. Use a sharp picture that shows the whole code.');
    } catch {
      setError('That picture could not be read. Use a PNG or JPG.');
    } finally {
      setReading(false);
    }
  };

  const back = { href: '/manageEvents', label: 'Manage events' };
  if (state !== 'ok') {
    return (
      <Page title="Scan tickets" back={back}>
        {state === 'loading' ? <Loading /> : <Empty icon="lock" title={event ? 'Not allowed' : 'Event not found'}>{event ? 'Only the people running this event can scan its tickets.' : 'It may have been removed.'}</Empty>}
      </Page>
    );
  }
  const t = result?.ticket;
  return (
    <Page title="Scan tickets" sub={`${event.title}, ends ${formatDateTime(event.endDate)}${isDaily(event) ? '. Each ticket works once a day' : ''}`} back={back}>
      <Split
        main={(
          <div className="w-cam">
            <video ref={video} muted playsInline className={facing === 'user' ? 'w-cam-mirror' : ''} style={{ visibility: camera === 'on' ? 'visible' : 'hidden' }} />
            {camera === 'on' ? <><div className="w-cam-frame" /><p className="w-cam-hint" role="status">{busy ? 'Checking…' : result ? 'Press Scan next to continue' : 'Hold the ticket QR in front of the camera'}</p></> : (
              <div className="w-cam-off">
                <Icon n="camera" s={36} />
                <p>{camera === 'starting' ? 'Starting the camera…' : 'Start the camera to scan tickets.'}</p>
                {camera === 'idle' ? <Btn icon="camera" onClick={() => start(facing)}>Start camera</Btn> : null}
              </div>
            )}
          </div>
        )}
        side={(
          <>
            {error ? <Note tone="warn">{error}</Note> : null}
            {result ? (
              <Card>
                <div className="w-scan-result" role="status" style={{ '--tone': look.color, '--soft': look.bg }}>
                  <span className="w-scan-icon"><Icon n={result.ok ? 'check' : result.code === 'used' ? 'clock' : 'x'} s={34} /></span>
                  <h2>{look.title}</h2>
                  {t && result.code !== 'wrong-event' ? (
                    <>
                      <strong>{t.teamName ? `Team ${t.teamName}` : t.holderName}</strong>
                      <p>{t.teamName ? `Admits ${t.teamSize || 1} ${(t.teamSize || 1) === 1 ? 'person' : 'people'}, leader ${t.holderName}` : HOLDER_ROLE_LABEL[t.holderRole] || 'Individual'}</p>
                      {t.teamName && t.memberNames?.length ? <p>{t.memberNames.join(', ')}</p> : null}
                    </>
                  ) : null}
                  <p>{result.code === 'used' && t?.checkedInAt && !isDaily(event) ? `Checked in ${formatDateTime(t.checkedInAt)}${t.checkedInByName ? ` by ${t.checkedInByName}` : ''}.` : result.message}</p>
                  <Btn icon="qr" full onClick={onNext}>Scan next</Btn>
                </div>
              </Card>
            ) : null}
            <Card title="This session">
              <p className="w-scan-count"><strong>{admitted}</strong> {admitted === 1 ? 'ticket' : 'tickets'} let in</p>
            </Card>
            <Card title="Other ways">
              <input ref={file} type="file" accept="image/*" hidden onChange={fromPicture} aria-label="Picture of the ticket" />
              <div className="w-stack">
                <Btn kind="s" icon="image" full busy={reading} disabled={!!result || busy} onClick={() => file.current.click()}>Upload a picture of the ticket</Btn>
                {camera === 'on' ? <Btn kind="g" icon="reply" full onClick={() => { const next = facing === 'user' ? 'environment' : 'user'; setFacing(next); start(next); }}>Switch camera</Btn> : null}
                {camera === 'on' ? <Btn kind="g" icon="x" full onClick={() => { stop(); setCamera('idle'); }}>Turn camera off</Btn> : null}
              </div>
            </Card>
          </>
        )}
      />
    </Page>
  );
}
