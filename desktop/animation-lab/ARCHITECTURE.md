# Studio locomotion audit

Studio creates the visitor bodies and clothing with MakeHuman and MPFB in Blender. Each body has an MPFB `game_engine` armature fitted to its proportions. Skinning and garment deformation run in Blender. The native app receives the resulting vertex positions and normals in a pose texture. Its MultiMeshes share the texture across instances and send a transform, colour and animation sample per visitor. There is no Skeleton3D or imported FBX action in the live crowd.

The previous walking bake used the FBX to produce small arrays of measurements. It discarded the source bone transforms, reconstructed the feet and knees with a fixed 1.24 m stride and procedural sole targets, and built or fitted the arms separately. Some ordinary visitors received measurements from carrying, limping or stylized takes. Studio also scaled stride geometry, blended toward a standing pose, and rotated upper vertices in the shader. Those steps could change the captured timing and coordination substantially even with a smooth path and plausible foot contact.

The production animation boundary should remain the pose texture. Derive the poses from source skeletal keys and evaluate them on the actual MPFB skin offline. This retains body shape, clothing and the existing crowd rendering model. The target rigs share a bone naming convention across people, but their rest matrices and limb lengths vary. A shared mapping is feasible. The correction matrices and a fitted mesh bake remain per character.

The circulation graph and steering already determine where a visitor can travel. The animation controller should advance by measured clip displacement, with a scaled clip trajectory or a matched in-place clip. The simulation applies world translation once. Contact diagnostics should run on the raw source and retargeted target before any ground correction. A complex source take can remain independently inspectable without being eligible for general pedestrian selection.

## Evidence sequence

1. Read the supplied FBX and its original action with Blender's FBX importer. Preserve the archive and per-file hash.
2. Record the unedited source rig at its native frame times and verify its playback independently.
3. Derive rest-frame transforms from the two skeletons and compare one target take on flat ground.
4. Measure phase, ground contact and discontinuities before introducing correction, wider imports or runtime use.
