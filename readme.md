# MOSFET Probe Station

This browser-based lab lets you explore how transistor bias changes charge, electric field, and current. A companion DC–DC converter bench connects switching waveforms to the current path through a power stage.

## Open the lab

After cloning or downloading the repository, open either HTML file directly in your browser.

- [MOSFET Probe Station](MOSFET-Probe-Station.html) lets you vary gate and drain bias, inspect the silicon cross-section, and compare the result with the curve tracer. Guided lessons also cover switching and automated test measurements.
- [DC–DC Converter Bench](dc-dc-converter-diagrams.html) lets you select a buck, boost, inverting buck–boost, or four-switch buck–boost converter. Select a point on a waveform to see which devices carry current at that instant.

The [MOSFET Physics Lab Plan](output/pdf/MOSFET-Physics-Lab-Plan.pdf) accompanies the lab.

## Work on the probe station

The static site lives in [sites/mosfet-probe-station/dist](sites/mosfet-probe-station/dist). Open its `index.html` to try changes to the HTML, CSS, or JavaScript. The [field model sources](sites/mosfet-probe-station/model-sources/fields) and [verification scripts](sites/mosfet-probe-station/tests) are alongside it.

From the repository root, run the physics checks with Node.js.

```sh
node sites/mosfet-probe-station/tests/check-physics.cjs
```

To bundle the current site into the portable HTML file, run the build script.

```sh
node sites/mosfet-probe-station/scripts/build-offline.cjs sites/mosfet-probe-station/dist MOSFET-Probe-Station.html
```
