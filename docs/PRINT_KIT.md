# 3D print study

Use **3D Print** to download the prepared 609 kit or turn the current design into a physical model. The generator uses the selected core perimeter, actual dock assignments, linked site if present, and gantry support choice. **Massing** prints solid model volumes. **Assembly** shows fitted rooms, corridors, atrium openings and projecting bays, and prints each occupied dock and module as one cassette. **Structure** exposes the separate load-bearing elements and gantry frame.

## Prepared 609 kit at 1:200

The full and canal section kits are laid out for the Bambu X1 Carbon. The core sectors and atrium floors print on their undersides with their walls upright. The dry wood floor surrounds the fitted canal opening. The wood basin pieces fit onto the dry floor in their numbered positions, including where the cut passes through a basin.

- The ring filament covers the core floor sectors, room partitions, outer façade and integrated cassettes. The four cassette roofs are flat, gable, shed and vault. The 21.04 mm tongue occupies 95% of the 22.15 mm dock width. Print the fit coupons first, then lower the floor sectors' underside seats onto the matching tongues. The cut faces and shallow roof slab edges join directly.
- The wood filament covers the internal atrium walls, lower mast, bridges, canal-cut floor and pools. The basin feet sit in 0.60 mm deep recesses in the floor.
- The silver silk filament covers the gantry, rails and supports, glazing frames and hollow upper mast. The upper mast prints as two complete 208.55 mm tubes. The curved track runs print upside down with their piers attached and the tread on the bed. The plates reserve 3 mm for a brim. V-shaped ends register the remaining track seams. The pitched atrium roof frame prints as one piece, eave-down, with support from the bed.

[Bambu Studio section project](../assets/print-kits/poly-nation-609-1-200-section.3mf) · [Canal section kit](../assets/print-kits/poly-nation-609-1-200-section.zip) · [Full kit](../assets/print-kits/poly-nation-609-1-200-full.zip)

Open the prepared 3MF in Bambu Studio using the X1 Carbon 0.4 mm nozzle and 0.28 mm Extra Draft presets. The layouts use actual projected part outlines, with room for brims and the cutter exclusion. The ZIP kits also include an assembly PDF, individual and arranged STLs, and 1:1 laser-cut glazing templates.

The section has one 21-plate project with a Bambu Studio estimate of 54 h 8 min. The 44-plate full kit estimates 93 h 49 min and includes two projects because the tested Bambu Studio version supports up to 36 plates in a project. Both estimates include printer startup on each plate. One upper mast tube fits inside the full roof frame's opening, with more than 22 mm between the tested support and mast brim paths.

Under **Model**, choose **Section model** for a printable half-model. Choose the atrium cut or its perpendicular and select which half to keep. The generator closes the cut faces and keeps floor and wall assemblies facing floor-down. A fitted canal dock helps locate the atrium cut and supplies the canal stair and lower deck. The prepared 609 section displays a static gantry on its tracks.

Garden trays print with three raised planters on either side of the centre path. Assembly, Structure and Section include fitted internal bridges and curved stairs. The atrium climbing wall is a separate piece when it falls on the retained half. Above the Assembly roof, the mast has raised X-braces on a continuous sleeve and keeps its keyed joints. The waterslide follows the project's slide path and prints as numbered hollow segments with shared end profiles.

In **Massing** and **Assembly**, the atrium-facing walls are separate pieces at every listed scale in both full and section models. Use the **Atrium walls** plates or individual wall STLs for your second filament. Dry-fit each numbered wall on its matching floor and sector before stacking the next level. Assembly retains the fitted openings and has separate pieces for projecting bays.

## Size and bed orientation

The X1 Carbon’s nominal build volume is 256 × 256 × 256 mm. The generator allocates 248 mm per part on each axis. The preview shows the overall assembled size, the orientation of the selected STL and the part's measured dimensions. It flags steep downward faces above the bed for review. Import the STLs as millimetres at 100%. Use the supplied bed layouts or arrange individual parts in Bambu Studio. Confirm that recentering, brims and supports leave the 18 × 28 mm front-left exclusion clear. [Bambu Studio X1 Carbon 0.4 mm nozzle profile](https://github.com/bambulab/BambuStudio/blob/master/resources/profiles/BBL/machine/Bambu%20Lab%20X1%20Carbon%200.4%20nozzle.json)

For other scales of the saved 609 layout on a Prusa MINI, use **1:400** for intact core-ring floors at about 151.5 mm across. At **1:250**, the core is split into sectors with a maximum span of about 173.5 mm before brims and supports. Arrange those individual STLs on a 180 × 180 mm MINI plate in PrusaSlicer. [Prusa MINI+ specifications](https://www.prusa3d.com/product/original-prusa-mini/)

The fabrication geometry is derived from the architecture. Thin elements can be enlarged, towers can be split into segments, and delicate features are represented schematically. Seams need to be kept square and test fitted. The generator checks each part's bounds, closed edge pairs, face winding, shell volume and contact with the print bed. A closed mesh can still require support or a fit adjustment. The gantry rail and spring shoes use deliberate model-scale profiles and hand operation. Use the coupon first and check that the shoe can flex and slide cleanly before printing the whole rail.

## Kit files

- **Print plates** previews the actual arrangement one bed at a time, including the cutter exclusion. **Download plate STL** gives you the previewed bed. **Download print plates** gives you the entire plate set and its schedule.
- `parts/` has one oriented binary STL for each numbered piece.
- `plates/` puts fit samples first and groups the remaining beds by material. Upright mast sections have an 8 mm brim allowance and slide segments have 4 mm of extra room on each side. `plates.csv` records each part's position, rotation and clearance, including X1 Carbon beds that need to keep their original coordinates.
- `parts.csv` maps file names to dimensions, groups and print notes.
- `assembly-guide.pdf` is a US Letter guide for the generated kit. It has print setup, a dry-fit sequence, numbered plan and elevation drawings, and notes for the joints and inserts in that kit. Download it separately with **Assembly guide PDF**, or find it inside the kit ZIP.
- `assembly.svg` shows how the parts locate in plan and elevation. `placement.json` holds their exact assembly transforms in millimetres.
- When clear-sheet seats fit, `acrylic/` has actual-size closed paths in SVG and DXF, a labeled printable reference, an insert schedule and fitting instructions. **Laser-cut files** downloads that folder on its own.

## Laser-cut inserts

1. Match the receiving STL in `acrylic/inserts.csv`. Measure the clear acrylic sheet and check its thickness against that row.
2. Import either `cut-paths.svg` or `cut-paths.dxf` in millimetres. Compare one imported outline with its listed dimensions before cutting. If using the paper reference, print `print-reference.svg` at 100% and measure its 20 mm check bar.
3. Cut one closed profile using the shop settings for the selected sheet. Check the cooled insert in the printed rebate and adjust the cutter's outside kerf compensation if needed.
4. Keep the insert numbers with the cut pieces and dry-fit them into their receiving STLs. Fit module and atrium bay panes while their front rebates are accessible, and roof panes before seating their cassettes in the atrium. At small scales, some bay frames leave an open front to preserve their printable edges.

The kit is intended for an architectural exhibit model. Physical fit depends on printer calibration, filament and slice settings. The fabrication geometry and joints have been checked in software. A sample print is needed to confirm the working fit on a specific machine.
