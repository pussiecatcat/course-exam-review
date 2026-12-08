# Third-party notices

## KaTeX

This repository bundles KaTeX under `assets/katex/` for offline formula rendering.

- Project: https://katex.org/
- Source: https://github.com/KaTeX/KaTeX
- License: MIT
- Copyright: 2013–2020 Khan Academy and other contributors

The full license text is included at [`assets/katex/LICENSE`](assets/katex/LICENSE).

## markdown-it

This repository bundles markdown-it 14.1.0 (`reader/vendor/markdown-it.min.js`) to build the page-by-page reader. It runs only at build time and is not copied into generated sites.

- Source: https://github.com/markdown-it/markdown-it
- License: MIT

The full license text is included at [`reader/vendor/markdown-it.LICENSE`](reader/vendor/markdown-it.LICENSE).

## Python dependencies

The scripts depend on third-party Python packages (PyMuPDF, python-pptx, python-docx, Pillow; optionally OpenCV). They are not bundled in this repository. Install them with pip; each package retains its own license.
