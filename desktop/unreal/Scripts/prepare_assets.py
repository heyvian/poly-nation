"""Create the cooked materials that shade the exact project geometry in Unreal."""

from pathlib import Path

import unreal


edit = unreal.MaterialEditingLibrary
assets = unreal.AssetToolsHelpers.get_asset_tools()


def import_surface_tiles():
    jobs = []
    for source in sorted(Path(__file__).resolve().with_name("tiles").glob("T_Surface_*.bmp")):
        job = unreal.AssetImportTask()
        job.set_editor_property("filename", str(source))
        job.set_editor_property("destination_path", "/Game/Studio")
        job.set_editor_property("automated", True)
        job.set_editor_property("replace_existing", True)
        jobs.append(job)
    if not jobs:
        raise RuntimeError("The project material tiles are missing")
    assets.import_asset_tasks(jobs)
    for job in jobs:
        textures = job.get_objects()
        if len(textures) != 1:
            raise RuntimeError(f"Could not import {job.get_editor_property('filename')}")
        textures[0].set_editor_property("srgb", False)
        unreal.EditorAssetLibrary.save_loaded_asset(textures[0], only_if_is_dirty=False)
    return unreal.EditorAssetLibrary.load_asset("/Game/Studio/T_Surface_0")


def make_material(name, glass, default_tile):
    path = f"/Game/Studio/{name}"
    material = unreal.EditorAssetLibrary.load_asset(path) if unreal.EditorAssetLibrary.does_asset_exist(path) else None
    if material is None:
        material = assets.create_asset(name, "/Game/Studio", unreal.Material, unreal.MaterialFactoryNew())
    if material is None:
        raise RuntimeError(f"Could not create {path}")
    edit.delete_all_material_expressions(material)
    material.set_editor_property("two_sided", True)
    color = edit.create_material_expression(material, unreal.MaterialExpressionVertexColor, -350, -100)
    tile = edit.create_material_expression(material, unreal.MaterialExpressionTextureSampleParameter2D, -600, -350)
    tile.set_editor_property("texture", default_tile)
    tile.set_editor_property("sampler_type", unreal.MaterialSamplerType.SAMPLERTYPE_LINEAR_COLOR)
    tile.set_editor_property("parameter_name", "Surface grain")
    brightness = edit.create_material_expression(material, unreal.MaterialExpressionAdd, -370, -350)
    brightness.set_editor_property("const_b", 0.5)
    detail = edit.create_material_expression(material, unreal.MaterialExpressionMultiply, -130, -160)
    edit.connect_material_expressions(tile, "R", brightness, "A")
    edit.connect_material_expressions(color, "", detail, "A")
    edit.connect_material_expressions(brightness, "", detail, "B")
    edit.connect_material_property(detail, "", unreal.MaterialProperty.MP_BASE_COLOR)
    if glass:
        material.set_editor_property("blend_mode", unreal.BlendMode.BLEND_TRANSLUCENT)
        material.set_editor_property("translucency_lighting_mode", unreal.TranslucencyLightingMode.TLM_SURFACE_PER_PIXEL_LIGHTING)
        edit.connect_material_property(color, "A", unreal.MaterialProperty.MP_OPACITY)
    for channel, default, y in [("Roughness", 0.76, 90), ("Metallic", 0.0, 200)]:
        value = edit.create_material_expression(material, unreal.MaterialExpressionScalarParameter, -350, y)
        value.set_editor_property("parameter_name", channel)
        value.set_editor_property("default_value", default)
        edit.connect_material_property(value, "", getattr(unreal.MaterialProperty, f"MP_{channel.upper()}"))
    edit.recompile_material(material)
    if not unreal.EditorAssetLibrary.save_loaded_asset(material, only_if_is_dirty=False):
        raise RuntimeError(f"Could not save {path}")


surface_tile = import_surface_tiles()
make_material("M_Surface", False, surface_tile)
make_material("M_Glazing", True, surface_tile)
