// lib/certificateOcr.js — reads an uploaded certificate on the phone.
// Google ML Kit (expo-mlkit-ocr) reads the text; the image never leaves the device.
// ML Kit is native code: it is in development / preview / production builds, but NOT in Expo Go.
import { requireOptionalNativeModule } from 'expo';
import * as ImageManipulator from 'expo-image-manipulator';
import jpeg from 'jpeg-js';
import { AnalysisError, analyseCertificate } from './certificateAnalysis';

// Optional: null in Expo Go / on the web, so the rest of the app keeps working there.
const Ocr = requireOptionalNativeModule('ExpoMlkitOcr');

export const canReadCertificates = () => !!Ocr;

const OCR_SIDE = 1600; // sharp enough for small print
const PIXEL_SIDE = 1000; // enough to find lines and colours, quick to decode

const bytesOf = (base64) => {
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
};

// image = { sourceUri, width, height } from pickTemplateImage()
// → { fields, detected, notes } (see lib/certificateAnalysis.js)
export async function readCertificate(image) {
  if (!Ocr) {
    throw new AnalysisError('Reading certificates needs the installed HeckFest app. It is not available in Expo Go or on the web.');
  }
  const fit = (side) => {
    const landscape = image.width >= image.height;
    return [{ resize: landscape ? { width: side } : { height: side } }];
  };
  const { JPEG } = ImageManipulator.SaveFormat;
  const forOcr = await ImageManipulator.manipulateAsync(image.sourceUri, fit(OCR_SIDE), { compress: 0.95, format: JPEG });
  const small = await ImageManipulator.manipulateAsync(image.sourceUri, fit(PIXEL_SIDE), { compress: 0.9, format: JPEG, base64: true });

  const text = await Ocr.recognizeText(forOcr.uri);
  const pixels = jpeg.decode(bytesOf(small.base64), { useTArray: true });
  const k = pixels.width / forOcr.width;
  const words = (text?.blocks || [])
    .flatMap((b) => b.lines || [])
    .flatMap((l) => (l.elements?.length ? l.elements : [l]))
    .filter((e) => e.text && e.boundingBox?.width)
    .map((e) => ({
      text: e.text, x: e.boundingBox.x * k, y: e.boundingBox.y * k, w: e.boundingBox.width * k, h: e.boundingBox.height * k,
    }));
  return analyseCertificate({ words, pixels });
}
