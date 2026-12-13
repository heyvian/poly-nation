# Drawing workspace

The workflow starts by choosing a drawing or set, then adjusting what it shows, setting up the paper, and checking output against the preview. Drawing tools live in one inspector. The design panel can be opened separately when the underlying model needs an edit.

| Application | Workflow pattern | Application to Poly Nation |
| --- | --- | --- |
| Photoshop | The canvas stays central. Panels provide persistent access to common functions, while options follow the active tool. [Adobe workspace guide](https://helpx.adobe.com/photoshop/using/workspace-basics.html) | The sheet stays visible as the View, Section, Sheet and Style tabs switch. Section lens controls appear for a compatible cut. |
| Illustrator | Artboards have dimensions, artwork has appearance, and output can target a particular artboard. Graphic styles support consistency across artwork. [Adobe artboard guide](https://helpx.adobe.com/illustrator/using/artboards.html) | The paper and scale label above the preview opens Sheet for paper setup, plan coordinates and print tiles. Style holds the common pen palette. |
| Bluebeam Revu | The active PDF page is the anchor. Profiles organize tools, and document navigation and markup properties serve different jobs. Reusable tools support consistent project standards. [Bluebeam Revu support](https://support.bluebeam.com/revu/) | The drawing or set selector stays above the workspace. Set-specific controls live in Contents, and Print or Export stays with the preview it acts on. |
| Rhino | A layout defines the page. Detail viewports carry views and scales, and print widths remain physical at output. [McNeel Layout and Print guides](https://docs.mcneel.com/rhino/8/help/en-us/commands/layout.htm) · [Print](https://docs.mcneel.com/rhino/8/help/en-us/commands/print.htm) | View governs projection and model scope. Section manages cut planes. The plan centre carries through the floor book at the selected scale. Saved views recall the drawing setup and page format by name. |
| Revit | A view has its own crop, detail and visibility properties. View templates share graphic conventions across views. Sheets assemble views into a deliverable. [Autodesk Revit help](https://help.autodesk.com/view/RVT/2026/ENU/?query=view%20templates) | The project shares line weights. Site sections keep their context strength and assigned line roles. Document presets compose the required figures and arrange them on their specified paper. |

## Settings and output

| Drawing type | View or document options | Sheet format |
| --- | --- | --- |
| Single drawing | Projection, model source, scope, planes, cut fills and connection presets | Letter, Legal, Tabloid, ARCH A–E and E1, A0–A5. Portrait or landscape. Scale and plan centre when applicable. |
| Shared lobbies | Included views, local direction, adjacent context and rendering | Same flexible formats. Each view fits its own sheet. |
| Module cut plans | Individual cassette or all cassettes on a floor | Any format. Combined floors share one cassette orientation, grid and scale. Tabloid landscape is the starting format. |
| Site sections and below grade | Projected context strength or horizontal cut height | Any format. Composed sections start at Tabloid landscape and scale to the selected paper. |
| Programme, circulation, structure and crane | Layout and selected study options | Any format. The document fits its composed panels proportionally to the paper. |
| Phase 3 | Evidence and manual packet generation | Any format. The packet uses its A0 composition and updates numerical scales when fitted to different paper. |

Saved views include the projection, cuts, crop, paper and current document options. They travel with the project JSON and use the current project pen palette when recalled. SVG downloads and suggested PDF names include a short view description and the saved name when present.

Use **Section → Add vertical cut** for a section or **Add horizontal cut** for a floor plan. Select a plane to edit it. Every plane in the list clips the final drawing. Use **Position in plan** to move a vertical cut or turn it with the arc, or **Position in elevation** to set a floor cut's height. The positioning view shows the uncut model and holds its framing while you move the handles. **Return to sheet** keeps the prior projection, scale and crop. **View section** or **View cut plan** aligns the output with the selected plane.

**Section and plan presets** includes fitted shared lobbies, the atrium dock stair and a perpendicular cut through the mast. The mast preset views the canal on the left in Project 609. Use **Reverse the kept side** to look from the other side of the same plane. Presets apply to the selected cut plane. Create a second drawing with **Saved views** when you want another cut without losing the first setup.

In the 609 placement, a vertical cut at **195°**, offset **+6.9 m**, passes across the public mooring deck, with the dock to the left. **185°**, offset **0.0 m**, cuts the deck and the mast centre and projects the stair behind the cut. **285°**, offset **+11.5 m**, runs along the bank and follows the stair onto the dock. The deck top shares the modelled canal waterline.

In Project 609, **191° / 0.0 m** cuts through both lift shafts and the mast centre. The building drawings park the cars at different served landings. Cut shaft walls use the ordinary structural poché. The continuous wall runs carry through the slab levels and the doors mark the landing openings. The walls are nominally 300 mm thick and fit to the available clearance.

The project pen widths and overall multiplier are available in Style for every drawing type. Technical studies map their assigned line roles to the project pens. Schematic vector figures use the project pens as relative adjustments to their authored strokes. Editable ink starts black in new settings and accepts a hex value, seven grayscale presets and an opacity setting. Photographs and archived raster artwork keep their original appearance. Individual model drawings, lobby sheets and module plans also expose pen assignments.

**Material and texture intensity** sets the opacity of model colour washes and the surface texture layer. These layers include finish joints, floor patterns and the fill on furniture. Preview, SVG and PDF use the same value. Saved views use the current project's intensity, which travels with the project JSON.

**Style → Section fills and cut pens** controls the shared section poché, including the concrete canal lining. It also holds separate ground, water and mast service-zone patterns. The Section tab links directly to this group. Automatic ground fill hatches vertical cuts, including soil below the pool footings. Choose an explicit ground pattern to fill horizontal cuts as well. The water hatch follows visible surfaces in plans and the modelled water depth in sections. Sections give the water surface a light ripple and use a subtly uneven edge for exposed natural grade. Ground and water have independent controls for fill colour, hatch colour and line weight. For a model section, enable **View → Show West Village terrain** to include the ground.

**Ground cut line** sets the width, colour and opacity of the sectioned ground profile independently of the soil hatch and site context. A blank width uses the heaviest project pen. Structure intercepted by the same cut, including foundation slabs and walls, uses the main building cut pen.

The **Atrium mast service-zone hatch** screens the internal lattice where a section passes through the enclosed part of the mast. Select a mast pattern and set its fill and ink colours, opacity and line weight. Clear the mast hatch on a structural study to show the internal assembly.

Under **Section fills and cut pens → Module and core room poché**, set module interiors and core room interiors independently. **One style for all programs** gives the selected room type a common appearance. **By program** lets each program use its own fill colour, opacity, hatch pattern and hatch pen. Choose **None** for a program to show its interior detail. Use **Section → View section** to look squarely at a vertical cut. The treatment screens projected detail inside rooms the section cuts and leaves the structural cut fills readable in preview, SVG and print.

**Style → Drawing detail and context** controls interior fit-out, surface textures and entourage. Site context includes the surrounding buildings, landscape, banks, paths and rides. Keep the building and its supporting structure prominent by reducing the Site context line opacity and fill opacity independently. Façade and interior details have their own controls. Set the line width or line opacity to zero to hide the marks, and set fill opacity to zero to clear the material wash. Clear the width field to use the project pens. The soil and site-water background colours can fade with the site wash. Their hatch strokes use the widths, colours and opacities in **Section fills and cut pens**. The water surface line uses the water hatch ink colour and opacity.

**Canal graffiti opacity** fades tags, murals, lettering and overpaint in hybrid drawings and on the canal bank elevation sheet. Set it to 0% for clean concrete on the drawing. The setting applies to the preview, SVG and printed output.

**Sheet → Tiled printing** keeps the original drawing scale and prints it on smaller sheets. Choose the tile paper, orientation, overlap and printer margin. The diagram shows the tile order. Edge marks and light trim lines show where to cut each tile while retaining the full drawing dimensions after assembly.

**West Village site sections** includes cuts through the fitted Infinite Rinse injection network and the separate bank collection feed where those systems are present. These dedicated sheets show the buried pipes. General sections omit the buried runs so disconnected pipe profiles do not interrupt the ground hatch. The infrastructure sheets distinguish modeled pipe levels from reported ground conditions and link to the West Village plan and regional subsurface report. Layer elevations at Parcel 4 require boreholes. Site sections and single sections show the modeled concrete canal walls and footings. The concrete base follows the mapped canal bed at a schematic 340 mm drawing thickness.

The model still owns the current geometry. Drawing-mode changes update the selected sheet, and a Phase 3 packet regenerates when explicitly requested. Overall pen scale and the pen palette travel with the project JSON.

The progress card follows the visible sheet. Large pages limit resolution for visibility calculations and material fills while keeping the selected paper dimensions and vector line positions. Switching drawing types releases the previous preview's working data and any stale print copy. Leaving a 3D workspace releases its scene, including the scene held by the sound system. If the browser reloads while a drawing was being prepared, Drawings keeps the sheet settings and waits for a setting change or **Retry drawing** before generating it again.
