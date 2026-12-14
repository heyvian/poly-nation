# Drawing workspace

Choose a drawing or document set in the top bar, where you can also switch the rendering mode, recall saved views, and reset styles. The sheet stays beside its inspector. Open **Drawing tools** to show the inspector on narrow screens.

**Site colour and fills** fades the colour of visible site surfaces toward the paper. Foreground terrain and other solid site geometry still hide the building behind them, including at 0% fill with site lines on. Use **Hide site** to remove the site from the drawing and reveal geometry behind it.

| Application | Workflow pattern | Application to Poly Nation |
| --- | --- | --- |
| Rhino | Layers expose display properties, and print setup sets physical widths and scale. [Layers](https://docs.mcneel.com/rhino/8/help/en-us/commands/layer.htm), [Print](https://docs.mcneel.com/rhino/8/help/en-us/commands/print.htm) | **Pens &amp; fills** puts widths in millimetres next to colour and opacity. **Sheet** handles paper and scale. **Fit view** changes the on-screen magnification independently. |
| Photoshop | The Layers panel exposes separate overall and fill opacity settings. [Layer opacity](https://helpx.adobe.com/photoshop/desktop/create-manage-layers/apply-layer-effects/set-layer-opacity-and-blending-modes.html) | **Layers** exposes separate line and fill opacity for the building and site. The sheet stays visible during edits. |
| Illustrator | Appearance controls expose fills and strokes and provide appearance defaults. [Appearance attributes](https://helpx.adobe.com/illustrator/desktop/special-effects-styles/apply-graphic-styles/edit-appearance-attributes.html) | Pen colours, sheet colours and section fills are editable at their respective controls. **Reset styles** restores the shared defaults and offers **Undo reset**. |
| Revit | Visibility and graphic overrides apply by category in a view. [Category graphic overrides](https://help.autodesk.com/cloudhelp/2026/ENU/Revit-DocumentPresent/files/GUID-CFE335EC-D17A-447C-999D-4D2E91C62C77.htm) | **View** and **Cuts** control model projection and geometry. **Layers** applies overrides to site, façade and interior categories. Saved views recall the setup while sharing the project pen palette. |

## Settings and output

| Drawing type | View or document options | Sheet format |
| --- | --- | --- |
| Single drawing | Projection, model source, scope, planes, cut fills and connection presets | Letter, Legal, Tabloid, ARCH A–E and E1, A0–A5. Portrait or landscape. Scale and plan centre when applicable. |
| Shared lobbies | Included views, local direction, adjacent context and rendering | Same flexible formats. Each view fits its own sheet. |
| Module cut plans | Individual cassette or all cassettes on a floor | Any format. Combined floors share one cassette orientation, grid and scale. Tabloid landscape is the starting format. |
| Site sections and below grade | Projected context strength or horizontal cut height | Any format. Composed sections start at Tabloid landscape and scale to the selected paper. |
| Programme, circulation, structure and crane | Layout and selected study options | Any format. The document fits its composed panels proportionally to the paper. |
| Phase 3 | Evidence and manual packet generation | Any format. The packet uses its A0 composition and updates numerical scales when fitted to different paper. |

Saved views include the projection, cuts, crop, paper and current document options. They travel with the project JSON and use the current project pen palette when recalled. SVG downloads and suggested PDF names include a short view description, the saved name when present, and the local date and time of export.

Under **Sheet → Paper size → Custom**, enter a width and height in millimetres or inches and select **Apply sheet size**. Both dimensions can be between 2 and 200 inches. The chosen size applies to the SVG, PDF and the master sheet used for tiled printing. Individual drawing sets and saved views remember their sizes.

The drawing crop is saved in model coordinates. If drawing preparation is interrupted and you reload the tab, the workspace retries once at the same position. **Retry drawing** stays available if the second attempt also stops.

Double-click a single drawing or choose **Orbit view** to navigate in the sheet. Drag to orbit, Shift-drag to pan, and scroll to zoom. Double-click the model to set the orbit centre. **Apply view** redraws the sheet from the new framing. **Cancel** or Escape returns to the original view.

The **Poses** tab fixes the gantry bearing and tower swing height for a single drawing. Chair tilt follows the ascent at the selected height. With Parcel 4 or the district visible, set the Ocean Motion boat angle, the train’s distance along the coaster loop, and the Ferris wheel’s rotation. The shaded preview follows the sheet’s projection and crop and updates as you drag. Choose **Finish posing** or switch tabs to update the vector sheet. Saved drawing views recall the poses for SVG and PDF output.

Use **Cuts → Add vertical cut** for a section or **Add horizontal cut** for a floor plan. Select a plane to edit it. Every plane in the list clips the final drawing. Use **Position in plan** to move a vertical cut or turn it with the arc, or **Position in elevation** to set a floor cut's height. The positioning view shows the uncut model and holds its framing while you move the handles. **Return to sheet** keeps the prior projection, scale and crop. **View section** or **View cut plan** aligns the output with the selected plane.

**Section and plan presets** includes fitted shared lobbies, the atrium dock stair and a cross section through the mast. In Project 609, **Across the canal through the mast** sets **189° / 0.0 m** with the canal on the left. Use **Reverse the kept side** to look from the other side of the same plane. Presets apply to the selected cut plane. Create a second drawing with **Saved views** when you want another cut without losing the first setup.

In the 609 placement, a vertical cut at **195°**, offset **+6.9 m**, passes across the public mooring deck, with the dock to the left. **185°**, offset **0.0 m**, cuts the deck and the mast centre and projects the stair behind the cut. **285°**, offset **+11.5 m**, runs along the bank and follows the stair onto the dock. The deck top shares the modelled canal waterline.

In Project 609, **189° / 0.0 m** cuts through both lift shafts, the mast centre and the public mooring deck. The building drawings show the lower car at a landing and the upper car between two served floors. Narrow wall cuts use the ordinary structural poché. A section along a broad shaft wall, such as the 185° dock view, uses a light diagonal wall hatch so the cut face reads as an enclosure. The continuous wall runs carry through the slab levels and the doors mark the landing openings. The walls are nominally 300 mm thick and fit to the available clearance.

The pen table in **Pens &amp; fills** shows a stroke sample, width, colour and opacity for each project pen. Technical studies map their assigned line roles to these pens. Schematic vector figures use them as relative adjustments to their authored strokes. Colour options accept a hex value and provide seven grayscale presets. Photographs and archived raster artwork retain their original appearance.

Choose **Technical linework** for the visible model edges, silhouettes and section cuts. Edges that meet in the model and share a pen form connected SVG paths in the preview, SVG and PDF. Colour modes project and clip model faces to create editable filled vector paths. Each colour follows the same geometry and view as the technical edges. Opaque fills use a 0.05 mm print trap to close antialias seams in SVG and PDF viewers.

**Layers → Building and site** gives each group independent line and fill sliders. At 100%, both use their full material colours and project pens, with any category overrides applied. **Building focus** sets site lines to 25% and fills to 35%. **Hide site** sets both to zero, including the site ground, water and canal lining. **Overall colour and texture** fades material colours and finish marks together. Preview, SVG and PDF use the same values. **Reset styles** restores colour, pens, opacity, rendering and section fills while preserving the current drawing setup and saved views.

**Site line weight** and **Building line weight** scale the widths set in **Pens &amp; fills**. At 50%, the affected strokes print at half their current width. Each group has its own optional line-colour override that applies across its pen widths. Line weight, colour and opacity apply to the sheet, SVG and PDF.

Single model drawings follow the season selected in Site. Winter adds snow to the top module roofs and unshoveled parts of the roof promenade. Roof snow follows the building sliders in the preview, SVG and PDF.

**Pens &amp; fills → Section fills and cut pens** controls section poché and the ground, water and mast service-zone patterns. The **Cuts** tab links directly to this group. Automatic ground fill hatches vertical cuts, including soil below the pool footings. Choose an explicit ground pattern to fill horizontal cuts as well. The water hatch follows visible surfaces in plans and the modelled water depth in sections. Ground and water have independent controls for fill colour, hatch colour and line weight. For a model section, enable **View → Show West Village terrain** to include the ground.

**Ground cut line** sets the width, colour and opacity of the sectioned ground profile. The **Site lines** slider scales that opacity. A blank width uses the heaviest project pen. Foundation slabs and walls intercepted by the same cut use the building cut pen.

The **Atrium mast service-zone hatch** screens the internal lattice where a section passes through the enclosed part of the mast. Select a mast pattern and set its fill and ink colours, opacity and line weight. Clear the mast hatch on a structural study to show the internal assembly.

Under **Section fills and cut pens → Module and core room poché**, set module interiors and core room interiors independently. **One style for all programs** gives the selected room type a common appearance. **By program** lets each program use its own fill colour, opacity, hatch pattern and hatch pen. Choose **None** for a program to show its interior detail. Use **Section → View section** to look squarely at a vertical cut. The treatment screens projected detail inside rooms the section cuts and leaves the structural cut fills readable in preview, SVG and print.

**Site pen and details** contains the site pen, furnishings, canal graffiti opacity, and the distant landmark strength for the Parcel 4 district section. Site context includes surrounding structures, landscape, banks, paths and rides. **Façade and interior** contains individual pens, glazing, finish joints and fit-out. Set the line width or opacity to zero to hide the marks. Clear a width to inherit project pens. Site and building sliders scale the corresponding hatch fills and strokes while the hatch settings define their own appearance.

**Canal graffiti opacity** fades tags, murals, lettering and overpaint in hybrid drawings and on the canal bank elevation sheet. Set it to 0% for clean concrete on the drawing. The setting applies to the preview, SVG and printed output.

**Sheet → Tiled printing** keeps the original drawing scale and prints it on smaller sheets. Choose the tile paper, orientation, overlap and printer margin. The diagram shows the tile order. Edge marks and light trim lines show where to cut each tile while retaining the full drawing dimensions after assembly.

**West Village site sections** includes cuts through the fitted Infinite Rinse injection network and the separate bank collection feed where those systems are present. These dedicated sheets show the buried pipes. General sections omit the buried runs so disconnected pipe profiles do not interrupt the ground hatch. The infrastructure sheets distinguish modeled pipe levels from reported ground conditions and link to the West Village plan and regional subsurface report. Layer elevations at Parcel 4 require boreholes. Site sections and single sections show the modeled concrete canal walls and footings. The concrete base follows the mapped canal bed at a schematic 340 mm drawing thickness.

The model still owns the current geometry. Drawing-mode changes update the selected sheet, and a Phase 3 packet regenerates when explicitly requested. Overall pen scale and the pen palette travel with the project JSON.

The progress card follows the visible sheet. Large pages limit resolution for visibility calculations and material fills while keeping the selected paper dimensions and vector line positions. Switching drawing types releases the previous preview's working data and any stale print copy. Leaving a 3D workspace releases its scene, including the scene held by the sound system. If the browser reloads while a drawing was being prepared, Drawings keeps the sheet settings and waits for a setting change or **Retry drawing** before generating it again.
