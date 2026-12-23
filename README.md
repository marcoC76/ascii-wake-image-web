# ASCII Wake — Image Studio

A browser-based ASCII image renderer inspired by ASCII Wake. Choose an image,
tune its character density and color, then download the result as PNG or copy
the ASCII text. Images are processed locally in your browser and are never
uploaded.

## Use it

Open the published GitHub Pages site, drop an image or choose one, adjust the
controls, and export the result. No account, server, or installation is needed.

To run locally, open `index.html` in a browser or start a static server:

```sh
python -m http.server 8000
```

Then visit `http://localhost:8000`.

## Development

The app is dependency-free HTML, CSS, and JavaScript. Every render happens on
the client using Canvas. Pushes to `main` deploy the site to GitHub Pages via
`.github/workflows/pages.yml`.
