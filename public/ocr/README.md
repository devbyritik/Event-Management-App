Text reader for the website (used by `lib/certificateOcr.web.js`), so certificates are read in the
browser and never leave it. Phones use Google ML Kit instead and never load these files.

- tesseract.js 7.0.0 (`dist/tesseract.min.js`, `dist/worker.min.js`), Apache-2.0
- tesseract.js-core 7.0.0 (the three `-lstm.wasm.js` builds), Apache-2.0
- @tesseract.js-data/eng `4.0.0_best_int/eng.traineddata.gz`, Apache-2.0

`public/scan` holds the QR reader of the website: zxing-wasm 3.1.9 (`dist/iife/reader`, `dist/reader`), MIT.
