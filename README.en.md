# Chromove

**Design liveries directly on 3D models.** Rotate the model to judge the composition, paint masks along its contours, and refine edges in the 2D texture view. Chromove started with War Thunder liveries and also supports surface design for vehicles, props, and other 3D assets.

**Windows x64 · [Download the 0.2.4 cumulative update](https://github.com/HAREKAZE-467/Chromove/releases/tag/v0.2.4)** · [中文](README.md) · [Changelog](CHANGELOG.md) · [Report an issue](https://github.com/HAREKAZE-467/Chromove/issues/new)

Run known actions directly with the [Rust CLI](workbench/console/VISUAL.md). To locate the running workbench, use `./Chromove-CLI.cmd ai connect` from the updated installation directory. Keep a connection open with `ai pipe` and request images when needed.

[Batch editing and visual review](workbench/console/VISUAL.md) combines related changes in one undoable request. Review rendered views before keeping or revising a design.

| Starting point | Install the base and cumulative update |
| --- | --- |
| New install or 0.1.x | [Download the portable 0.2.0 base](https://github.com/HAREKAZE-467/Chromove/releases/download/v0.2.0/Chromove-0.2.0-Windows-x64.zip), extract it to a new writable folder, run `Chromove.exe`, then check for updates. |
| Already on 0.2.0 through 0.2.3 | Save your project. Open **Settings → Check for updates**, download the patch and restart. |
| Offline update | [Download the signed 0.2.4 patch](https://github.com/HAREKAZE-467/Chromove/releases/download/v0.2.4/chromove-preview-windows-x64.arcpatch). Import it from the update panel. |

Use the files above to install the app. GitHub’s automatic source archives contain historical repository snapshots.

![Chromove with the J-35 Nagato Shiromuku livery in a metallic finish](docs/images/Chromove-J35.png)

*Cover artwork · J-35, Nagato in Shiromuku, metallic finish*

Where should Nagato’s face sit so a change in the surface angle won’t distort it? Can you still read the lettering along the wing from an oblique view? With the model as your canvas, you can check both as you work.

## 0.2.4 · Larger paint stacks and more reliable previews

- Paint stacks can exceed 64 layers per texture set. **Versions through 0.2.3 cannot open projects with larger stacks.** Save a separate copy first if you need backward compatibility.
- Text and stripes on shared UVs remain visible in 1024 and 2048 previews. Model observations report actual sampling size. Check rectangular DDS exports on the model when bindings are known.
- Resume edits by layer ID and reuse PNG import results. Run `ai stats` to view local totals, `ai stats off` to disable collection or `ai stats clear` to reset the counters.

## 0.2.3 · Review a skin and move a project

Use the [CLI and assistant](workbench/console/VISUAL.md) for direct edits, standard input and persistent sessions. Reuse current views when reviewing the artwork. Canvas selections and clipboard data stay in the session.

Use the [surface tools](docs/surface-impact.md) to check shared UVs before editing linked panels. In game skin export, open **Inspect skin** to compare files on disk against a reference. In project export, **Dependencies** lists missing originals and lets you select observations to include. [Readback and transfer guide](docs/review.md).

## 0.2.2 · Compare views and try edits in a separate candidate

Place a number on a side panel and check the result from the player's usual angle. If an attachment hides a digit, move the lettering and take another picture from the same camera. Brightness and detail measurements help locate areas worth inspecting. You decide which edits to keep.

Manual capture and comparison work locally. To involve a visual agent, specify the editable area first. Try the changes in a separate candidate and retain the editable layers and before-and-after views. See the [visual workflow guide](workbench/console/VISUAL.md) for commands, permissions and limitations.

## What's new in 0.2.1

To place a number across several armor panels, use **Surface Box** to select the area, adjust the handles and press Enter for a 4K preview. Place numbers and stripes from the element library. Press E to mask out a sight port and keep the original image intact.

- **4K previews** start at 1024 during interaction and refine to 2048 and 4096 when idle.
- **Wide artwork** can be imported as one image, edited in sections and applied as a separate layer.
- **Studio** controls include lens shift, bow waves and wakes. Models with separate parts and pivots support turret and barrel adjustments.

![The seven changes in Chromove 0.2.1](docs/images/Chromove-0.2.1-en.png)

Press Esc to dismiss the release notes. Reopen them in Settings or select any of the seven tutorial steps.

## From Arachne to Chromove

Chromove builds on [AvroraCL’s Arachne](https://github.com/AvroraCL/arachne). We thank the upstream contributors for their open-source work.

**Arachne** brings general-purpose modeling, material painting, lighting, and rendering into a shared project. It also lets designers and AI assistants edit individual layers.

**Chromove** focuses on artists who already have a model and want to design its finish. Decals, layers, assets, and export controls stay close to the canvas. Modeling tools have their own workspace, and you can open the model hierarchy and texture sets when needed. Our main priorities are texture editing and hands-on control over AI-assisted revisions.

## Design on the surface

- **Paint in 3D.** Move, scale, and rotate decals directly on the model. Paint a mask to hide a small overlap without erasing the source art.
- **Edit one decal in two views.** Select a decal on the model and find it in the flattened UV view. Check the composition from several angles, then zoom in on seams and lettering.
- **Keep your layout.** Work with separate layers for colors, artwork, and text. Replace a draft with a higher-resolution source of the same aspect ratio while keeping its position, size, and rotation. Switch between unlit color and material previews.
- **Check the output.** Save an editable project, export multiple DDS texture sets, and inspect the files referenced by a War Thunder BLK. Reapply a color DDS to check the result on the model.

## Work with an AI assistant

Select a layer, paste a reference into the floating assistant, and choose a connected model. For example, ask it to try the dark red from the reference on the pattern and show a preview while keeping the original.

1. **Describe the change.** Use the same input for questions, image analysis, and edits. Review the recipient and attachments before sending material to an external service.
2. **Follow the work.** Locate a layer from the activity log. Pause external writes to take over. If the project has changed, an approval for an earlier revision expires.
3. **Choose a result.** Inspect a candidate from several angles or compare two options with their sources hidden. For posters, keep the studio render locked while trying a generated background. Titles remain editable.

Manual editing requires no AI account. You can connect your own provider or use the CLI with an external agent. The release includes a [public workbench guide](skills/chromove-workbench/SKILL.md). Private workflows, accounts, and service credits are excluded.

## Try your first decal

1. Install the base package and check for updates using the instructions above.
2. Open the sample project, switch to the dual view, and drag a transparent PNG onto the model.
3. Drag inside the frame to move the decal, drag a corner to resize, or drag the round handle to rotate. Press `Ctrl + T` for Free Transform, `Enter` to confirm, or `Esc` to cancel.
4. Rotate the model and check the edges in 2D. Save a project copy before exporting textures.

> Save a copy before editing older projects. Faces sharing UV pixels share edits. Check seams before exporting.

## Source availability

The 0.2.4 source builds on 0.2.3 and includes the Rust CLI and workbench modules. Tags v0.2.0 and v0.2.1 still point to an earlier commit. Some native D2 sources are missing, so local builds can differ from the distributed binaries. See [build notes](docs/build.md).

## Feedback and feature requests

[Open an issue](https://github.com/HAREKAZE-467/Chromove/issues/new) or [browse existing reports](https://github.com/HAREKAZE-467/Chromove/issues). What were you trying to do, and where did you get stuck?

For bugs, include the version, OS, GPU, steps to reproduce, and expected and actual results. For feature requests, describe the step you would like to simplify. Remove personal information from screenshots. Never share credentials or private project data.

## Credits and license

Chromove retains Arachne’s license and third-party notices. The two-point placement interaction draws on WT SKIN GO.

[GPL-3.0-only](LICENSE) · [Third-party notices](THIRD_PARTY.md) · [Changelog](CHANGELOG.md)
