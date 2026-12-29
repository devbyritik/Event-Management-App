// lib/certificateOcr.web.js — reads an uploaded certificate in the browser.
// Same job and same result as lib/certificateOcr.js (phone, ML Kit). The text reader is
// Tesseract, served from public/ocr, so the picture never leaves the computer.
import { AnalysisError, analyseCertificate } from './certificateAnalysis';
import { drawToCanvas, loadImage, loadScript } from './webFiles';

export const canReadCertificates = () => typeof WebAssembly !== 'undefined' && typeof Worker !== 'undefined';

const OCR_SIDE = 2000;
const PIXEL_SIDE = 1000; // same as on the phone: lines and colours

let reader = null;
async function getReader() {
  if (!reader) {
    reader = (async () => {
      await loadScript('/ocr/tesseract.min.js');
      const at = (p) => new URL(p, window.location.origin).href;
      const worker = await window.Tesseract.createWorker('eng', 1, {
        workerPath: at('/ocr/worker.min.js'), corePath: at('/ocr'), langPath: at('/ocr'), workerBlobURL: false, gzip: true,
      });
      // 11 = find every piece of text wherever it is. The default looks for blocks of text and
      // skips short words between the dotted lines of a certificate ("at ____ on ____").
      await worker.setParameters({ tessedit_pageseg_mode: '11' });
      return worker;
    })();
    reader.catch(() => { reader = null; });
  }
  return reader;
}

export async function readCertificate(image) {
  const img = await loadImage(image.sourceUri || image.uri);
  const iw = img.naturalWidth;
  const ih = img.naturalHeight;
  const long = Math.max(iw, ih);
  const sized = (side) => drawToCanvas(img, (iw * side) / long, (ih * side) / long);

  const small = sized(PIXEL_SIDE);
  const pixels = small.getContext('2d').getImageData(0, 0, small.width, small.height);
  const big = sized(OCR_SIDE);

  let worker;
  try {
    worker = await getReader();
  } catch (e) {
    console.error('Text reader did not start:', e);
    throw new AnalysisError('The certificate reader could not start. Check your internet connection and try again.');
  }
  const { data } = await worker.recognize(big, {}, { blocks: true, text: false });
  const k = small.width / big.width;
  // Dashes and signatures misread as letters come back with a low confidence.
  const words = (data.blocks || [])
    .flatMap((b) => b.paragraphs || [])
    .flatMap((p) => p.lines || [])
    .flatMap((l) => l.words || [])
    .filter((w) => w.text?.trim() && w.confidence > 55 && w.bbox.x1 > w.bbox.x0)
    .map((w) => ({ text: w.text, x: w.bbox.x0 * k, y: w.bbox.y0 * k, w: (w.bbox.x1 - w.bbox.x0) * k, h: (w.bbox.y1 - w.bbox.y0) * k }));
  return analyseCertificate({ words, pixels: { width: pixels.width, height: pixels.height, data: pixels.data } });
}
