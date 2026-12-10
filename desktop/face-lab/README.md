# Facial motion laboratory

This study uses the actual Poly Nation `knit` seatmate proportions and MPFB’s published expression shapes. The browser laboratory has three synchronized panes for a CREMA-D source performance, the evaluated Poly Nation face, and the previous Studio rider take at corresponding normalized progress. The earlier take depicts a separate performance. The study includes 44 ARKit-named shape controls and the editable Blender specimen. It uses the original MPFB facial edge loops, eye and eyelash proxies, and authored teeth and tongue meshes. Teeth retain binary owner weights. The fitted dental joint follows a rigid rotation estimated from authored jaw deformation, and the upper teeth follow the head. The eight directional eye channels are reported separately.

## Capture and inspect

Serve the prepared lab folder over loopback and open `index.html`. The sample is available immediately. The lab can track a selected video locally using the supplied MediaPipe model or request webcam access. It can also import ARKit CSV or JSON, preserve raw data, and export the calibrated animation as JSON. CSV gaze and head rotation columns are retained as source metadata. The live comparison of a newly imported file previews the named coefficients on the shared face. Joint motion for newly captured data is evaluated in the offline Blender bake.

During video playback, the comparison follows the source video's clock, including when the playback speed changes. Coefficient-only takes use their recorded timestamps. Blank or omitted coefficient columns stay absent from processed samples. Starting or stopping a webcam recording locks the source controls while the camera changes state, and a failed recording setup releases the camera.

The export retains named channels, sample timestamps, raw and calibrated coefficients, landmarks, head transforms when available, and per-frame tracking availability. MediaPipe's per-blendshape scores are coefficients. Tracking availability is recorded without claiming a per-frame confidence number. Neutral calibration uses the median of the supplied neutral interval. Mirroring reflects head matrices and swaps left and right channels. Missing frames stay marked in the export. The specimen holds the last valid pose for those frames. The default preserves the timing of the captured blinks and uses no additional temporal smoothing.

For the offline specimen, supply `output`, `capture` and `targets` in a JSON job. Point `capture` to the lab’s saved take and `targets` to the extracted MPFB `targets/faceunits` directory. Run from the repository root.

```sh
blender -b -t 2 -P desktop/scripts/bake-visitors.py -- /path/to/mpfb/src /path/to/system /path/to/dresses /path/to/face-lab knit --face-trial /path/to/face-job.json
python desktop/face-lab/pack_study.py /path/to/face-lab desktop/viewer/visitors/knit.vat.zst
```

The sample packager expects `capture-crema.json`, `source-crema.mp4`, `previous.png` from the previous seatmate atlas, and the MediaPipe web task bundle, model and WASM files under `vendor`. Copy the lab HTML, stylesheet, and capture script beside `study.json`. The shared WebGL renderer is `desktop/animation-lab/mesh-view.js`.

## References and provenance

| Source | What it contributed |
| --- | --- |
| [Apple ARKit Face Tracking](https://developer.apple.com/documentation/ARKit/tracking-and-visualizing-faces) | Canonical semantic channels and left and right conventions. |
| [MediaPipe Face Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/face_landmarker) and [model](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task) | The locally run video tracker. The software license ships beside the model and web binaries. |
| [Tripo Face Rig](https://github.com/mdj128/facial-animation) and [Faceit workflow](https://www.youtube.com/watch?v=FSCjDZKQiY8) | Reference for landmarks, facial targets and inspection. No Tripo or Faceit tooling is required to build the study. |
| [CaptureForge](https://github.com/H0wZy/captureforge), [Miniface](https://github.com/minifaceorg/miniface-facial-motion-capture), [GazeForge](https://github.com/cankarakuzulu/GazeForge), and [Blender Face Motion Capture](https://github.com/philgatt/Blender-Face-Motion-Capture-AR-Kit) | Reference implementations for tracking, eye direction and Blender capture interchange. The Miniface idle sample exposes skeletal animation only. |
| [FacialMoCap](https://github.com/jihyunlee/FacialMoCap) and [FaceEmotionCapture](https://github.com/marine-kaufmann/FaceEmotionCapture) | Facial streaming and mobile capture references. The [published performer and original-rig demo](https://github.com/user-attachments/assets/3998f09d-0c24-4bbf-9dcd-e7f22dff8724) was inspected before the specimen was built. Its media stays with the publisher. |
| [Multiface](https://github.com/facebookresearch/multiface) | Research reference for synchronized facial geometry. The large dataset is outside this study. |
| [MPFB face units](https://static.makehumancommunity.org/assets/assetpacks.html) | The ARKit-compatible target geometry, provided by Mika Suominen under CC0. Studio mesh and clothing provenance is listed in `desktop/licenses/STUDIO-VISITORS.txt`. |
| [CREMA-D](https://github.com/CheyneyComputerScience/CREMA-D) | Recorded source `1001_DFA_HAP_XX.flv`, transcoded to `source-crema.mp4`. The database uses [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1.0/) and individual contents use the [Database Contents License](https://opendatacommons.org/licenses/dbcl/1.0/). |

The supplied nervous-smile CSV can be inspected as a coefficient take. Its recording provenance has not been established. The separate calm-smile README identifies that take as procedurally authored. Neither serves as the recorded baseline.

The rendered study verifies the asymmetric smile and blink controls and exposes artifacts around the mouth in the broad smile-and-jaw combination. Independent globe gaze, combined correctives and intersection diagnostics, calibrated speech layering, cross-identity visual validation, and live Studio integration require further work. The single-character study is isolated from the visitor simulation and left-rider presentation animation.
