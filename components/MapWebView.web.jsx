// Website version of the map's WebView: an iframe that speaks the same small protocol
// (window.ReactNativeWebView.postMessage → onMessage, injectJavaScript → runs in the page).
import { useEffect, useImperativeHandle, useMemo, useRef } from 'react';

const BRIDGE = `<script>window.ReactNativeWebView = { postMessage: function (m) { parent.postMessage({ hfMap: m }, '*'); } };</script>`;

export default function MapWebView({ ref, source, onMessage, title = 'Map' }) {
  const frame = useRef(null);
  const handler = useRef(onMessage);
  useEffect(() => { handler.current = onMessage; }, [onMessage]);

  useEffect(() => {
    const listen = (e) => {
      if (!frame.current || e.source !== frame.current.contentWindow || typeof e.data?.hfMap !== 'string') return;
      handler.current?.({ nativeEvent: { data: e.data.hfMap } });
    };
    window.addEventListener('message', listen);
    return () => window.removeEventListener('message', listen);
  }, []);

  useImperativeHandle(ref, () => ({
    injectJavaScript: (js) => {
      const doc = frame.current?.contentDocument;
      if (!doc?.body) return;
      const s = doc.createElement('script');
      s.textContent = js;
      doc.body.appendChild(s);
      s.remove();
    },
  }), []);

  const html = useMemo(() => source.html.replace('<head>', `<head><meta name="referrer" content="origin"/>${BRIDGE}`), [source.html]);
  return <iframe ref={frame} srcDoc={html} title={title} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0 }} />;
}
