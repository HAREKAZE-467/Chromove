# Surface coverage and selective restore

This interface is for the 0.2.3 development workbench. It uses the project's registered GLB faces and original 4096 × 4096 paint atlas.

## Workbench

Open **Surface selection**, pick a panel and use **Check coverage** in the selection palette or context menu. Enter the pattern and optional guard as integer pixels in the order x, y, width, height. The origin is the top left. Right and bottom edges are excluded. Click a face number to locate it on the model and UV map. The adjacent + or − button changes protection for this preview. Mirroring indicates UV winding. Only shared texels count toward overlap.

**Selection only** excludes a texel if any of its receivers lies outside the picked coverage. With selection restriction off, the workbench requests confirmation for shared writes. Explicit guards still apply. A preview does not save a selection or create a layer. Verify the writable and unknown counts before applying. The resulting colour fill has an editable UV mask. When moving a layer, use the same colour if restricted pixels retain the old fill. An unknown footprint prevents a commit.

Use the layer context menu for **Layer protection**. The four settings protect transforms, content, material and the layer's surface mask. They persist with the project. An external client cannot turn them off. The regular full layer lock remains available.

Save a design snapshot before an edit. **Restore from snapshot** can recover selected bands and the values of material layers that use their coverage anchors. Current transforms survive. Restoring the previous mask is optional. Review each affected layer and any conflicts, then confirm once. Undo and redo operate on the entire restore. A legacy snapshot with no verifiable surface registration cannot be used for this operation.

## Local project service

Use the existing local client identity and project scope. Send JSON by POST to `/api/projects/{id}/surface-design/impact`. Use the current project revision on each new preview. Use either an existing `selectionId` or a `selection` containing original face IDs and optional barycentric triangle coverage. A bare ID in a face record selects the whole triangle. Use current model and UV digests when carrying a selection between requests.

```json
{
  "action": "preview",
  "revision": 7,
  "selectionId": "saved-selection-id",
  "onlySelection": true,
  "items": [
    {"slot":"Port","name":"Band","box":[1024,1024,128,64],"color":"#3161b1","guards":[[1104,1024,32,64]]},
    {"slot":"Starboard","name":"Band","box":[1024,1024,128,64],"color":"#3161b1"}
  ]
}
```

- Use registered texture slots and optional stable `layerId` values for existing fills. Root `protectedFaces` contains original ID triples. Root `guards` apply to every slot. Item guards are combined within their slot.
- Read `groups` for unique texel counts, `masks` for half-open pixel rectangles, `samples` for conflict points, `receivers` for original faces and `items` for per-object results. Reasons may overlap. Only writable, excluded and unknown partition covered pixels.
- Repeat the same input with `action` set to `commit`, the response `token` and a unique `requestId`. Set `syncShared` to true only after explicit approval of a shared write with selection restriction off. For transport retries resend the identical body. On revision, binding or takeover conflicts acquire fresh state and preview again.
- The visual trial endpoint also accepts `scope.selectionId` in the start request. Existing `protectedRects` there use normalized UV coordinates. Hard-edged rectangular colour shapes can be clipped. Other shapes, text and images with uncertain protected coverage are skipped. Use a saved surface selection to check actual receivers. A rectangle-only atlas scope does not establish model ownership.
- For selective restore, use `action: "restore-preview"`, `revision`, `snapshotId` and `targets`. Each target gives `slot`, `layerId`, optional `effects` listing directly anchored material layer IDs and optional `restoreMask`. Check `conflicts`, `references`, `changes` and `ranges`. Only a conflict-free response can be repeated as `action: "restore"` with its token and a fresh request ID.

The workbench rechecks scope before publishing a single project revision. Raw native material writes and external history traversal are blocked when fine-grained locks are present. Use the regular project commands for permitted material edits. This version does not infer arbitrary projector, bitmap, feathered, procedural or cross-tile coverage.

## Joined canvas, number masters and path materials

In Surface selection choose **Joined canvas**. Expand **Join**. For each panel enter its UV box in native pixels and its anchor and physical width and height in a single shared unit. The initial sizes are pixel estimates. Calibrate them from the model. Place anchors side by side for continuity or leave gaps for separate blocks. Flip an axis to compensate for mirrored UVs. Duplicate a panel only to specify a disjoint UV box. The UV boxes and selected receivers become fixed on first apply.

Choose a path or text from the list and drag it on the canvas. Path points are comma-separated x,y pairs. Check coverage to see the sampled mask with unsuitable pixels excluded. Use Apply and inspect the actual model. Reopen from the output layer's context menu. An independently changed output layer blocks regeneration. Review its edits before undoing them or using a new board. Do not use the old single-fill restore on generated board layers.

- **Create master** turns a text object into a reusable number. Select its entry to edit all linked instances. Duplicate a model instance or add a flat or poster instance. Each print has its own 1024 × 512 image document available to the artwork and poster tools. A detached print stays a static image. Use the normal undo command to revert a detach.
- **Linked material** accepts optional metallic and roughness values. The layer's native coverage controls every enabled channel. A blank value leaves that channel to the lower layers. An existing independent colour fill or decal can also take scalar values from a chosen snapshot. Preview the transfer and its target. Applying removes that snapshot and uses the colour layer's mask. Detach to keep a separate material copy. Complex maps require independent editing.
- Under **Path relief** set the profile, depth and bevel width in the same units as the path. Turn off Write colour for a normal-only detail. Use the same camera and raking light to compare changes. The editor displays coverage. Normals are generated on apply.
- Create a project snapshot before making changes. On the board choose Restore item, Restore material or Restore master to stage a local change. Check the result, then apply it as one undoable edit.

### Agent requests

Use the same authenticated project impact endpoint described above. Read the current revision, registered face IDs and available texture sets before planning. The following example assumes two 128 × 164 pixel panels with equal real-world dimensions. Replace all sample IDs, coordinates and names with project values.

```json
{
  "action": "canvas-preview", "revision": 0,
  "selection": {"faces": [{"id":[0,0,0]}, {"id":[0,0,1]}, {"id":[1,0,0]}, {"id":[1,0,1]}]},
  "panels": [
    {"slot":"Port","box":[1024,983,128,164],"origin":[0,0],"span":[128,128]},
    {"slot":"Starboard","box":[1024,983,128,164],"origin":[128,0],"span":[128,128],"flipX":false}
  ],
  "items": [
    {"id":"band","color":"#168ecd","points":[[4,40],[252,92]],"width":10,
     "material":{"metallic":0.8,"roughness":0.2},"relief":{"kind":"raised","depth":3,"bevel":4}},
    {"id":"number","masterId":"serial","box":[94,4,68,24]}
  ],
  "masters":[{"id":"serial","text":"R17","color":"#da5724"}],
  "prints":[{"id":"poster","role":"poster","masterId":"serial","box":[160,120,680,225],
             "rotation":12,"crop":[0,0,1,1],"scope":[0,0,1024,512]}]
}
```

1. Inspect `outputs[].rects`, `excluded`, `unknown` and the changed print IDs in `prints`. Each rectangle is x,y,width,height. Outputs describe authorized geometry before opacity and visibility. Receiver exclusions, protected faces and guards are applied in the native frame.
2. Repeat the same payload with action `canvas`, the returned `token` and a fresh `requestId`. Retry a lost response with the identical request. Fetch the new revision after a commit. A stale token, missing reference, changed protected layer or divergent instance requires review.
3. Read `paint.designSystem.boards`. Supply `boardId` and the board's panels on updates. Send complete arrays for collections you change. Omitted items, masters and prints are retained. For each item use `visible`, `opacity`, `colorEnabled` and a design-space `scope` rectangle as needed. Text accepts a normalized crop rectangle and clockwise rotation in degrees. Profile choices are `seam`, `inset`, `raised`, `bevel` or null.
4. Use `detach:["poster"]` to freeze a print. To keep a separate scalar copy of a path, clear its material and send `freeze:["band"]`. Use `restore:{"snapshotId":"…","itemIds":["band"],"materialIds":["band"]}` for the old band and relief while keeping the newer number. `masterIds` selects source numbers independently.
5. For ordinary independent layers send `material-preview` with revision, slot, layerId and exactly one of material, snapshotId or detach set to true. Inspect the proposed channel patch. Repeat with action `material` and the token. Re-read the layer before any retry.

Supported targets are registered square 4096 atlases with non-overlapping rectangular UV windows per slot. Text on the model uses a binary alpha threshold. Normal maps assume orthogonal axes, with physical density specified per panel. WT imported layouts use the existing output packer with smoothness in R, inverted normal Y in G, metallic in B and normal X in A. Never invert Y again in the source artwork.
