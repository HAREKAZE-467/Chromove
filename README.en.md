# Chromove

**Design liveries directly on 3D models.** Rotate the model to judge the composition, paint masks along its contours, and refine edges in the 2D texture view. Chromove started with War Thunder liveries and also supports surface design for vehicles, props, and other 3D assets.

[Download the Windows x64 Alpha](https://github.com/HAREKAZE-467/Chromove/releases/tag/v0.1.6) · [Report an issue](https://github.com/HAREKAZE-467/Chromove/issues/new) · [Build instructions (Chinese)](docs/build.md) · [中文说明](README.md)

![Chromove with the J-35 Nagato Shiromuku livery in a metallic finish](docs/images/Chromove-J35.png)

*Cover artwork · J-35, Nagato in Shiromuku, metallic finish*

Where should Nagato’s face sit so a change in the surface angle won’t distort it? Can you still read the lettering along the wing from an oblique view? With the model as your canvas, you can check both as you work.

**0.1.6 public test**　Search a local War Thunder installation, import vehicles, wrap decals around surfaces, erase in the UV view and install 4K skins. On 0.1.5, use Check for updates, download and restart. Choose a parent folder and launch the updated app from the new directory. Earlier versions require the portable ZIP. [Changelog in Chinese](CHANGELOG.md)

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

1. Under **Assets** on the [release page](https://github.com/HAREKAZE-467/Chromove/releases/tag/v0.1.6), download `Chromove-0.1.6-Windows-x64.zip` and `SHA256SUMS.txt`. Verify the SHA-256, extract the entire ZIP to a new directory, and open `Chromove.exe`.
2. Open the sample project, switch to the dual view, and drag a transparent PNG onto the model.
3. Drag inside the frame to move the decal, drag a corner to resize, or drag the round handle to rotate. Press `Ctrl + T` for Free Transform, `Enter` to confirm, or `Esc` to cancel.
4. Rotate the model and check the edges in 2D. Save a project copy before exporting textures.

> **Alpha notice**
>
> The v0.1.6 Windows x64 portable build is unsigned. Work on copies and inspect exports in a separate directory before replacing game files. Some UV seams need manual review. AI editing and layer separation are experimental. In-game and clean-system installation checks are still pending.

## Feedback and feature requests

[Open an issue](https://github.com/HAREKAZE-467/Chromove/issues/new) or [browse existing reports](https://github.com/HAREKAZE-467/Chromove/issues). What were you trying to do, and where did you get stuck?

For bugs, include the version, OS, GPU, steps to reproduce, and expected and actual results. For feature requests, describe the step you would like to simplify. Remove personal information from screenshots. Never share credentials or private project data.

## Credits and license

Chromove retains Arachne’s license and third-party notices. The two-point placement interaction draws on WT SKIN GO.

[GPL-3.0-only](LICENSE) · [Third-party notices](THIRD_PARTY.md) · [Changelog](CHANGELOG.md)
