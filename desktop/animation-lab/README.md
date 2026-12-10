# Locomotion laboratory

The laboratory compares the original FBX skeleton, one Poly Nation body driven by the same motion, and the previous Studio walk. Blender evaluates the source action at its original sample times. The lab uses Canvas for skeletons and plots and WebGL2 for textured mesh playback. Studio uses Godot's instanced vertex animation textures.

## Run the study

The prepared lab includes two side-by-side comparisons and all 64 original walking and swagger takes. Serve its folder over loopback and open `index.html`. Use **Matched cycle** on a comparison to synchronize the three views. Turn on **Ground-adapt target** to compare the additional floor adjustment to the raw retarget.

To build the study from the supplied archives and the existing MPFB source assets, start at the repository root. The required external tools are Blender 4.3 with MPFB, Python with NumPy, and `zstd`.

```sh
blender -b -t 2 -P desktop/animation-lab/audit_fbx.py -- /path/to/source-zips /path/to/walk-lab --walks-only
```

Copy `index.html`, `lab.js`, `lab.css`, and `mesh-view.js` into the generated folder. Open the original takes on their source rigs before starting a comparison. `animation-manifest.json` contains rig measurements, bind and rest transforms, source property and channel metadata, sample rates, displacement, and loop deltas. Source hashes refer to the untouched archive members.

The retarget job JSON takes `library`, `output`, and `clip`. `frames` optionally specifies inclusive, zero-based indices into the source sample cache. `sampleStep` sets the sampling interval in source frames and keeps both endpoints. `loopOverlapFrames` blends matching captured frames around an optional loop boundary. `alignGroundAxes` keeps the captured floor level across the source and target world frames. `alignHeadToPath` removes the average horizontal head turn relative to the captured route and eases the neck between the torso and the route. It preserves captured head pitch and frame-to-frame head motion. The `output` folder must be inside the laboratory when used with `pack_comparison.py`. Use the same fitted visitor model, asset versions, and atlas as Studio.

```sh
blender -b -t 2 -P desktop/scripts/bake-visitors.py -- /path/to/mpfb/src /path/to/system /path/to/dresses /path/to/walk-lab/comparison tied --retarget-trial /path/to/job.json
python desktop/animation-lab/pack_comparison.py /path/to/walk-lab desktop/viewer/visitors/tied.vat.zst --study comparison
python desktop/animation-lab/pack_native.py /path/to/walk-lab /path/to/walk-lab/comparison desktop/viewer/visitors/tied.vat.zst /path/to/private-motion-library/tied.pnm --ground-adapt
```

The compiler derives each orientation conversion from corresponding rest frames and solves the desired orientations over the target hierarchy. The Xsens take ends at the wrists, so its neutral forearm directions provide the source palm axes. The captured wrist rotations still drive the motion. The compiler scales transferred pelvis travel by fitted leg lengths and retains the source’s other pelvis channels. Ground adaptation offsets the whole body using changes in captured toe clearance. The lab retains the raw result alongside this optional floor adjustment. Shoe drift is estimated near the floor from tracked shoe mesh vertices. An orientation residual measures agreement with the retarget transform, and a loop positional residual measures the seam with root travel removed. Visual inspection and ground contact still need independent checks.

Studio reads its fitted `.pnm` clips from `res://visitors/walks`. Set `POLY_NATION_MOTION_LIBRARY` to use a different private capture folder for a study. The `.pnm` file validates its pose texture layout against the matching character. The simulation moves the actor in world space and advances the animation by measured travel. A captured position table relates each phase to its original distance. The walker blends toward a fitted idle as the actor slows and uses the existing steering for turns. A missing or mismatched pack leaves the existing cast behaviour available.

Version 2 packs store modular 32-bit differences between successive texture frames before Zstandard compression. Studio reconstructs the original position and normal texture bytes and can still read version 1 packs. To convert a private pack, run `python desktop/animation-lab/native_motion.py source.pnm destination.pnm`. The converter compares the decoded textures before saving.

The current casual walk uses the complete 30 Hz cycle in Mixamo’s Male Standard Walk FBX. Use clip `9e871f92499eb4-0` with `alignGroundAxes` enabled and bake it for each cast into `desktop/viewer/visitors/walks`. The FBX supplies the loop and the head, hand and body performance. Export the `short` bake as Explorer’s fitted joint samples with `python desktop/animation-lab/export_web_walk.py /path/to/walk-lab /path/to/short-bake src/casual-walk.js`. Check both shoe contacts separately before accepting a capture. The comparison lab includes earlier retargets of the supplied Xsens and Swagger recordings. Keep the original FBX private. [Male Standard Walk](https://github.com/SeedeXR/fbx-animations-curated/blob/main/animations/locomotion/walk/male-standard-walk.fbx) · [Adobe Mixamo FAQ](https://helpx.adobe.com/creative-cloud/faq/mixamo-faq.html)

### Compare the evaluated walk with Studio's renderer

Use the `Male Standard Walk.fbx` already approved for the project. The supplied FBX contains a skeleton and action. Its original Mixamo adjustment settings were unavailable. To record the comparison, audit the archive and bake the `short` cast with these settings:

```json
{
  "library": "/path/to/walk-lab",
  "output": "/path/to/short-bake",
  "clip": "9e871f92499eb4-0",
  "alignGroundAxes": true
}
```

Use the Blender command above with the new job and `short` as the cast. Then run:

```sh
python desktop/animation-lab/compare_production.py /path/to/walk-lab /path/to/short-bake desktop/viewer/visitors/walks/short.pnm /path/to/proof
godot --path desktop/viewer --script "$PWD/desktop/animation-lab/record_source_to_gpu.gd" --audio-driver Dummy -- /path/to/proof /path/to/proof/frames
ffmpeg -framerate 30 -i /path/to/proof/frames/%04d.png -c:v libx264 -pix_fmt yuv420p /path/to/proof/source-to-gpu.mp4
ffmpeg -i /path/to/proof/source-to-gpu.mp4 -vf 'setpts=4*PTS' -r 30 -c:v libx264 -pix_fmt yuv420p /path/to/proof/source-to-gpu-quarter-speed.mp4
```

The Godot capture requires a display. The three views share the original 30 Hz sample times and a 25 cm floor grid. The quarter-speed video makes individual steps easier to inspect. The source skeleton uses one constant display scale and axis conversion. The middle view uses the Blender mesh with the same inspected flat-ground offsets used at packing. Studio uses the ordinary instanced renderer with opacity set to 100% and motion trails disabled. `source-to-gpu-report.json` records source provenance, evaluated-to-packed vertex error, and the estimated flat-ground toe drift. It measures one straight cycle and its seam.
