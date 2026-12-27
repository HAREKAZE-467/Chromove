# Spatial Edit · Chromove 0.2.1 development build

Adapted 2026-12-26 from FallfeatherQL's Spatial Edit 0.1.0 for Arachne, [PR 51](https://github.com/AvroraCL/arachne/pull/51), [original source](https://github.com/AvroraCL/arachne/blob/04663c03e9b8856abb393b253fb398a16472107d/examples/plugins/spatial-edit/panel.html). See Spatial-Edit-LICENSE.txt for GNU GPL version 3.

The modified geometry module uses the original box, pinning and transformation math. Chromove supplies a viewport adapter, a worker for clipping triangles and finding connected surfaces, a new UI and native selection, UV and modeling integrations. The original AEP panel and host protocol are not loaded. Source modules are included at resources/workspace/workbench/console/public/spatial51-*.mjs.
