# Muscle atlas 3D models: licence and provenance

Files covered: `body.glb` (the atlas model), `body.rig.glb` (the same meshes
rigged), the exercise animations in `clips/` (one file per exercise),
`manifest.json` (names and ids) and `pull.json` (lines of pull).

The pictures and videos of the model published on muscle.fyi (the exercise
previews, the stills and the link images) are rendered from these files and
are under the same licence.

## Licence

These files are licensed under the Creative Commons Attribution-ShareAlike 4.0
International licence (CC BY-SA 4.0):
https://creativecommons.org/licenses/by-sa/4.0/

You may copy, redistribute and adapt them, including commercially, provided you
give the attribution below, link to the licence, say what you changed, and
release your adaptation under the same licence.

## Attribution

- "Z-Anatomy, the libre 3D atlas of anatomy", by Gauthier Kervyn (design, 3D,
  anatomy) and Marcin Zielinski (Blender add-on), CC BY-SA 4.0.
  https://github.com/Z-Anatomy/Models-of-human-anatomy
- Z-Anatomy is itself derived from "BodyParts3D", (c) The Database Center for
  Life Science, licensed under CC BY-SA 2.1 Japan.
  https://dbarchive.biosciencedbc.jp/en/bodyparts3d/download.html
- Anatomical terms: Terminologia Anatomica 2 table distributed with Z-Anatomy.
- This adaptation: muscle.fyi, CC BY-SA 4.0. https://muscle.fyi

If you use or adapt these files, credit all three, with their links and the
licence. For this adaptation, write "muscle.fyi" and link it to
https://muscle.fyi. For example:

> 3D models: muscle.fyi (https://muscle.fyi), CC BY-SA 4.0, derived from
> Z-Anatomy by Gauthier Kervyn and Marcin Zielinski (CC BY-SA 4.0) and
> BodyParts3D, (c) The Database Center for Life Science.

## Source files

Repository commit `4b9e36c710196c7f4f93f8ce9384bd72491494da` of
`Z-Anatomy/Models-of-human-anatomy`:

| File | SHA-256 | Used for |
|---|---|---|
| `Z-Anatomy.zip` (`Startup.blend`) | `e029688545627bd0214b269e1063143abb580aad72b2c2445d6d8a9a0d9da736` | muscle and skeleton meshes, muscle attachment areas |
| `Z-Biomechanics.7z` (`Startup.blend`) | `0a74b2fa3c47db925b06241fa38c89b0811e58a78ee28ec440cd460e279cf22b` | the armature of the rigged model |
| `TA2.csv` | | English and Latin terms |

Only the skeleton, a few joint cartilages and the muscular system are taken
from Z-Anatomy. The inner-ear and kidney models it includes under
non-commercial licences are not part of these files.

## What was changed

- Selected the skeleton and the skeletal muscles; left out fasciae, bursae,
  tendon sheaths, and the muscles of the eye, larynx, pharynx, tongue, soft
  palate and perineum.
- Renamed every mesh to a stable id; the original Z-Anatomy object name is kept
  as `source` in `manifest.json`.
- Applied modifiers and world transforms, set smooth shading, reduced the
  triangle count, quantized and compressed the geometry (meshopt).
- Reduced materials to four tissue classes: muscle, tendon, bone, cartilage.
- Added a per-vertex fibre direction (`_FIBER`) computed from Z-Anatomy's
  attachment areas.
- Split five muscles into fibre groups that Z-Anatomy models as one mesh:
  gluteus maximus, gluteus medius, latissimus dorsi, serratus anterior, rectus
  abdominis.
- `body.rig.glb` only: parented the bones to the Z-Biomechanics armature and
  computed skin weights for the muscles.
- `clips/`: authored the exercise animations for that armature. They are
  schematic and are not motion capture.

## ELBERG adaptation

ELBERG re-packaged the 179 movement clips as `clips-*.js` bundles (unchanged
motion data), adapted the display colors and camera, and rendered
`../approved/front-raise.mp4` and `../approved/lateral-raise.mp4` from the rig
with modified muscle colors and lighting. The adapted model visualizations and
videos are also CC BY-SA 4.0, with all credits above retained.
