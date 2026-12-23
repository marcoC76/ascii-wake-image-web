# ASCII Wake — Image Studio

A browser-based ASCII image renderer inspired by ASCII Wake. Choose an image,
tune its character density and color, then download upscaled 2K, 4K, 6K, or 8K
PNG/JPEG or copy the ASCII text. Images are processed locally in your browser
and are never uploaded.

Install it as a Progressive Web App to use the editor offline. Rendering tools
include brightness, contrast, sharpening, Floyd–Steinberg dithering, hue and
saturation adjustments, editable character ramps, and independent background
and glyph colors.

## Use it

Open the published GitHub Pages site, drop an image or choose one, adjust the
controls, and export the result. Browser memory limits cap maximum output at
8,192 px on the long edge and 48 megapixels. Upscaling increases pixel
dimensions, not detail absent from the source image.

To run locally, open `index.html` in a browser or start a static server:

```sh
python -m http.server 8000
```

Then visit `http://localhost:8000`.

## Development

The app is dependency-free HTML, CSS, and JavaScript. Every render happens on
the client using Canvas. The web app manifest and service worker provide
installability and an offline app shell. GitHub Pages serves the repository
root from `main`, so pushes to that branch publish the latest site.
