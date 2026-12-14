extends VBoxContainer

signal topic_requested(id: String)

const INK := Color("#172f29")
const BODY := Color("#384d45")
const MUTED := Color("#586d62")
const MOSS := Color("#1e5a47")
const LINE := Color("#d4ddd1")
const PAPER := Color("#f5f5ed")
const CARD := Color("#ffffff")
const WASH := Color("#e8eee2")
const BAKED_FIGURE := "data:image/png;base64,"

var textures: Dictionary = {}
var figures: Array[TextureRect] = []
var grids: Array[GridContainer] = []
var flows: Array[BoxContainer] = []
var measured_width := 0.0
var reading_height := 650.0
var fitting_figures := false

func set_width(available: float) -> void:
	if is_equal_approx(measured_width,available):
		return
	measured_width = available
	for grid in grids:
		_size_grid(grid)
	for flow in flows:
		_size_flow(flow)
	for art in figures:
		_size_figure(art)
	_schedule_figure_fit()

func set_reading_height(available: float) -> void:
	reading_height = available
	for art in figures:
		_size_figure(art)
	_schedule_figure_fit()

func show_slide(slide: Dictionary, available: float) -> void:
	for child in get_children():
		remove_child(child)
		child.queue_free()
	figures.clear()
	grids.clear()
	flows.clear()
	measured_width = available
	add_theme_constant_override("separation",10)
	var header := _column(5)
	add_child(header)
	var category := str(slide.get("eyebrow",slide.topic))
	header.add_child(label(category,12,MOSS,true))
	header.add_child(label(slide.title,34,INK,true))
	var lead := str(slide.get("lead",""))
	if not lead.is_empty():
		header.add_child(label(lead,16,BODY))
	header.add_child(HSeparator.new())
	var blocks: Array = slide.blocks
	match slide.id:
		"dr08":
			var examples := blocks.filter(func(block: Dictionary): return block.kind in ["bars","calculation"])
			if examples.size() == 2:
				blocks = [{"kind":"columns","items":examples.map(func(block: Dictionary): return [block])}]
				blocks.append_array(slide.blocks.filter(func(block: Dictionary): return block.kind not in ["bars","calculation"]))
		"dr09","dr10":
			if blocks.size() == 5 and blocks[0].kind == "figure" and blocks[3].kind == "heading":
				blocks = [blocks[0].merged({"height_fraction":.58}),
					{"kind":"columns","items":[blocks.slice(1,3),blocks.slice(3)]}]
		"dr11":
			if blocks.size() == 7 and blocks[0].kind == "figure":
				blocks = [blocks[0],{"kind":"columns","items":[blocks.slice(1,3),blocks.slice(3,5)]}] + blocks.slice(5)
		"dr04":
			var drawings := blocks.filter(func(block: Dictionary): return block.kind == "figure")
			if drawings.size() == 2:
				blocks = [{"kind":"comparison","items":drawings}]
				blocks.append_array(slide.blocks.filter(func(block: Dictionary): return block.kind != "figure"))
		"drAtrium":
			var stacked := []
			for block: Dictionary in blocks:
				var entries: Array = block.items if block.kind == "comparison" else [block]
				for entry: Dictionary in entries:
					stacked.append(entry.merged({"full_width":true,"show_tooltip":false})
						if entry.kind == "figure" else entry)
			blocks = stacked
		"drStructure":
			var comparison := blocks.find_custom(func(block: Dictionary): return block.kind == "comparison")
			var headings := range(comparison+1,blocks.size()).filter(func(index: int): return blocks[index].kind == "heading")
			if comparison >= 0 and headings.size() == 4:
				blocks = blocks.slice(0,headings[0]) + [
					{"kind":"columns","items":[blocks.slice(headings[0],headings[2]),blocks.slice(headings[2])]}]
	_show_blocks(self,blocks,slide)
	_schedule_figure_fit()

func _show_blocks(parent: VBoxContainer, blocks: Array, slide: Dictionary, pair_width := 0) -> void:
	var paragraph: VBoxContainer
	for block in blocks:
		match block.kind:
			"body":
				if paragraph == null:
					paragraph = _column(5)
					parent.add_child(paragraph)
				paragraph.add_child(label(block.text,14,BODY))
			"heading","kicker":
				paragraph = _column(5)
				parent.add_child(paragraph)
				paragraph.add_child(label(block.text,18,INK,true))
			"columns":
				paragraph = null
				var grid := _grid(parent,640)
				for group in block.items:
					var column := _column(10)
					grid.add_child(column)
					_show_blocks(column,group,slide,640)
			_:
				paragraph = null
				var illustration: Dictionary = block
				if slide.id == "drSite":
					if block.kind == "diagram" and block.get("title","") == "The northern river edge":
						illustration = block.merged({"site_map":"river","north":slide.river_north})
					elif block.kind == "figure" and block.get("image","") == "assets/rationale/registered-site.webp":
						illustration = block.merged({"site_map":"parcel","north":90.0})
				_graphic(parent,illustration,pair_width)

func _graphic(parent: VBoxContainer, block: Dictionary, pair_width: int) -> void:
	match block.kind:
		"figure","diagram":
			_figure(parent,block,pair_width)
		"placement_flow":
			_placement_flow(parent,block.flow)
		"comparison":
			var grid := _grid(parent,840,3) if block.items.size() == 3 else _grid(parent)
			for item in block.items:
				var column := _column(6)
				grid.add_child(column)
				_figure(column,item,440)
		"bars":
			var box := _card(parent,block.title)
			for row in block.rows:
				_bar(box,row)
			_note(box,block)
		"flow":
			var box := _card(parent,block.title)
			if block.steps.size() <= 4 and block.steps.all(func(group: Array): return group.size() == 1):
				var flow := BoxContainer.new()
				flow.add_theme_constant_override("separation",6)
				box.add_child(flow)
				for group in block.steps:
					if flow.get_child_count() > 0:
						var arrow := label("↓",16,MOSS,true)
						arrow.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
						arrow.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
						flow.add_child(arrow)
					var step := _column(0)
					flow.add_child(step)
					_entry(_card(step,"",WASH),group[0])
				flows.append(flow)
				_size_flow(flow)
				_note(box,block)
				return
			var step := 0
			for group in block.steps:
				step += 1
				if step>1:
					var arrow := label("↓",17,MOSS,true)
					arrow.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
					box.add_child(arrow)
				if group.size()==1:
					_entry(_card(box,"",WASH),group[0])
				else:
					var grid := _grid(box)
					for choice in group:
						var branch := _column(4)
						grid.add_child(branch)
						_entry(_card(branch,"",WASH),choice)
			_note(box,block)
		"calculation","table":
			var box := _card(parent,str(block.get("title","")))
			var intro := str(block.get("intro",""))
			if not intro.is_empty():
				box.add_child(label(intro,14,BODY))
			for index in block.rows.size():
				var cells: Array = block.rows[index]
				var summary: bool = block.kind == "calculation" and index == block.rows.size()-1
				var line := HBoxContainer.new()
				line.add_theme_constant_override("separation",8)
				_card(box,"",WASH if summary else PAPER).add_child(line)
				for col in cells.size():
					var value := label(str(cells[col]),17 if summary else 13,INK,summary or col == 0)
					value.size_flags_horizontal = Control.SIZE_EXPAND_FILL
					if col>0:
						value.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
					line.add_child(value)
			_note(box,block)
		"cards":
			var grid := _grid(parent,440,3 if block.items.size() == 3 else 2)
			for item in block.items:
				var group := _column(0)
				grid.add_child(group)
				_entry(_card(group),item)
			_note(parent,block)
		"evidence":
			var box := _card(parent,block.title)
			var grid := _grid(box,600,3)
			for item in block.items:
				var column := _column(4)
				grid.add_child(column)
				var view := TextureRect.new()
				view.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
				view.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
				view.custom_minimum_size = Vector2(94,54)
				view.texture = _image(str(item.get("image","")))
				column.add_child(view)
				var button := Button.new()
				button.text = str(item.text)
				button.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
				button.alignment = HORIZONTAL_ALIGNMENT_LEFT
				button.size_flags_horizontal = Control.SIZE_EXPAND_FILL
				button.pressed.connect(func(): topic_requested.emit(str(item.href).trim_prefix("#")))
				column.add_child(button)
		"list":
			var box := _card(parent)
			for item in block.items:
				_entry(box,item)
		"link":
			var link := LinkButton.new()
			link.text = str(block.text)
			var path := str(block.href)
			link.uri = asset_file(path) if path.begins_with("assets/") else path
			link.add_theme_color_override("font_color",MOSS)
			link.add_theme_font_size_override("font_size",16)
			parent.add_child(link)

func _entry(parent: VBoxContainer, copy: Dictionary) -> void:
	var title := str(copy.get("title",""))
	var content := str(copy.get("text",""))
	if not title.is_empty():
		parent.add_child(label(title,15,INK,true))
	if not content.is_empty():
		parent.add_child(label(content,13,BODY))

func _placement_flow(parent: VBoxContainer, flow: Dictionary) -> void:
	var diagram := _column(3)
	parent.add_child(diagram)
	for stage: Dictionary in flow.stages:
		if diagram.get_child_count() > 0:
			_placement_connector(diagram)
		var heading := _column(0)
		diagram.add_child(heading)
		if stage.has("note"):
			var line := HBoxContainer.new()
			line.add_theme_constant_override("separation",7)
			heading.add_child(line)
			var title := label(stage.title,13,MOSS,true)
			title.autowrap_mode = TextServer.AUTOWRAP_OFF
			line.add_child(title)
			var note := label(stage.note,12,MUTED)
			note.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			line.add_child(note)
		else:
			heading.add_child(label(stage.title,13,MOSS,true))
		var grid := _grid(diagram)
		grid.set_meta("placement_columns",stage.cards.size())
		grid.add_theme_constant_override("h_separation",6)
		grid.add_theme_constant_override("v_separation",6)
		_size_grid(grid)
		for item: Dictionary in stage.cards:
			var fill := CARD
			match item.get("tone",""):
				"blocked": fill = Color("#f5e7dd")
				"preferred": fill = WASH
			var frame := PanelContainer.new()
			frame.add_theme_stylebox_override("panel",panel(fill,5.0))
			frame.size_flags_horizontal = Control.SIZE_EXPAND_FILL
			grid.add_child(frame)
			var copy := _column(1)
			frame.add_child(copy)
			copy.add_child(label(item.title,13,INK,true))
			var details := label(item.text,12,BODY)
			details.add_theme_constant_override("line_spacing",0)
			copy.add_child(details)
	_placement_connector(diagram)
	var outcome := _card(diagram,"",MOSS)
	outcome.add_child(label(flow.result,15,Color.WHITE,true))
	outcome.add_child(label(flow.note,12,Color("#e7f0e9")))

func _placement_connector(diagram: VBoxContainer) -> void:
	var arrow := Control.new()
	arrow.custom_minimum_size.y = 8
	arrow.mouse_filter = Control.MOUSE_FILTER_IGNORE
	arrow.draw.connect(func():
		var base := Vector2(arrow.size.x*.5,7.0)
		arrow.draw_line(base-Vector2(0,7),base,MOSS,1.0,true)
		arrow.draw_polyline(PackedVector2Array([base-Vector2(3,3),base,base+Vector2(3,-3)]),MOSS,1.0,true))
	diagram.add_child(arrow)

func _bar(box: VBoxContainer, row: Dictionary) -> void:
	var line := HBoxContainer.new()
	line.add_theme_constant_override("separation",8)
	box.add_child(line)
	var legend := label(row.label,12,BODY)
	legend.custom_minimum_size.x = 110.0
	legend.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	legend.size_flags_stretch_ratio = 1.25
	legend.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	line.add_child(legend)
	var track := ColorRect.new()
	track.custom_minimum_size = Vector2(44,10)
	track.color = WASH
	track.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	track.size_flags_vertical = Control.SIZE_SHRINK_CENTER
	track.mouse_filter = Control.MOUSE_FILTER_IGNORE
	line.add_child(track)
	var bar := ColorRect.new()
	bar.color = _css_color(row.color)
	bar.mouse_filter = Control.MOUSE_FILTER_IGNORE
	track.add_child(bar)
	bar.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	bar.anchor_right = clampf(float(row.amount),0.0,1.0)
	var number := label(row.value,13,INK,true)
	number.custom_minimum_size.x = 25
	number.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	number.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	line.add_child(number)

func _css_color(value: String) -> Color:
	if not value.begins_with("rgb("):
		return Color.from_string(value,MOSS)
	var values := value.trim_prefix("rgb(").trim_suffix(")").split(",")
	if values.size() != 3:
		return MOSS
	return Color8(int(values[0].strip_edges()),int(values[1].strip_edges()),int(values[2].strip_edges()))

func _figure(parent: VBoxContainer, block: Dictionary, pair_width: int) -> void:
	var box := _card(parent,str(block.get("title","")))
	var texture: Texture2D
	if block.kind == "diagram":
		var svg := str(block.svg)
		if not textures.has(svg):
			var image := Image.new()
			if image.load_svg_from_string(svg,1.25)==OK:
				textures[svg] = ImageTexture.create_from_image(image)
		texture = textures.get(svg)
	else:
		texture = _image(block.image)
	var site_map := str(block.get("site_map",""))
	var legend: AtlasTexture
	if texture != null and site_map == "parcel":
		# Keep the ring, parcel boundary and riverside destinations in the window.
		legend = _map_strip(texture,.940,1.0)
		texture = _map_strip(texture,.17,.82)
	if texture != null:
		var art := TextureRect.new()
		art.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		art.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		art.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		art.texture = texture
		art.accessibility_name = str(block.get("description",""))
		if block.get("show_tooltip",true):
			art.tooltip_text = art.accessibility_name
		art.set_meta("pair_width",pair_width)
		art.set_meta("height_fraction",float(block.get("height_fraction",.44)))
		if block.get("full_width",false):
			art.set_meta("full_width",true)
		if not site_map.is_empty():
			art.set_meta("site_map",site_map)
		box.add_child(art)
		if block.has("north"):
			_north_arrow(art,float(block.north))
		figures.append(art)
		_size_figure(art)
	if legend != null:
		var key := TextureRect.new()
		key.texture = legend
		key.expand_mode = TextureRect.EXPAND_IGNORE_SIZE
		key.stretch_mode = TextureRect.STRETCH_KEEP_ASPECT_CENTERED
		key.custom_minimum_size.y = 25
		box.add_child(key)
	_note(box,block)

func _map_strip(texture: Texture2D, top: float, bottom: float) -> AtlasTexture:
	var strip := AtlasTexture.new()
	strip.atlas = texture
	var extent := texture.get_size()
	strip.region = Rect2(0,roundf(extent.y*top),extent.x,roundf(extent.y*(bottom-top)))
	strip.filter_clip = true
	return strip

func _north_arrow(art: TextureRect, angle: float) -> void:
	var badge := PanelContainer.new()
	badge.mouse_filter = Control.MOUSE_FILTER_IGNORE
	badge.add_theme_stylebox_override("panel",panel(Color("#f9faf4ed"),4.0))
	art.add_child(badge)
	badge.set_anchors_and_offsets_preset(Control.PRESET_TOP_RIGHT)
	badge.offset_left = -54
	badge.offset_right = -4
	badge.offset_top = 4
	var row := HBoxContainer.new()
	badge.add_child(row)
	var arrow := TextureRect.new()
	var image := Image.new()
	image.load_svg_from_string(('<svg xmlns="http://www.w3.org/2000/svg" width="26" height="26">'
		+ '<path d="M13 23V4m-4 5 4-5 4 5" transform="rotate(%.2f 13 13)" fill="none" stroke="#172f29" stroke-width="2"/></svg>') % angle)
	arrow.texture = ImageTexture.create_from_image(image)
	row.add_child(arrow)
	var north := label("N",13,INK,true)
	north.vertical_alignment = VERTICAL_ALIGNMENT_CENTER
	row.add_child(north)

func _note(box: VBoxContainer, block: Dictionary) -> void:
	var note := str(block.get("text","")).trim_suffix(" Enlarge drawing")
	if not note.is_empty():
		box.add_child(label(note,12,BODY))
	var credit := str(block.get("credit",""))
	if not credit.is_empty():
		box.add_child(label(credit,11,MUTED))

func _size_figure(art: TextureRect) -> void:
	if art.has_meta("full_width"):
		var aspect := float(art.texture.get_height())/art.texture.get_width()
		art.custom_minimum_size.y = maxf(1.0,measured_width-20.0)*aspect
		return
	var width := measured_width-30.0
	var pair_width: int = art.get_meta("pair_width")
	if pair_width > 0 and measured_width >= pair_width:
		width = width*.5-20.0
	var image_height := width*float(art.texture.get_height())/art.texture.get_width()
	if art.has_meta("site_map"):
		var available := maxf(188.0,reading_height-(280.0 if measured_width >= 520 else 332.0))
		var river: bool = art.get_meta("site_map") == "river"
		var limit := minf(116.0,available*.29) if river else minf(295.0,available*.71)
		art.custom_minimum_size.y = clampf(image_height,46.0,limit)
	else:
		var fraction: float = art.get_meta("height_fraction")
		art.custom_minimum_size.y = clampf(image_height,72.0,clampf(reading_height*fraction,240.0,410.0 if fraction <= .44 else 530.0))

func _schedule_figure_fit() -> void:
	if fitting_figures or measured_width < 640.0 or figures.size() != 1:
		return
	fitting_figures = true
	_fit_figures.call_deferred()

func _fit_figures() -> void:
	# Read the wrapped text and cards after the containers have laid them out.
	await get_tree().process_frame
	fitting_figures = false
	if measured_width < 640.0 or figures.size() != 1:
		return
	var art := figures[0]
	if art.has_meta("site_map") or int(art.get_meta("pair_width")) > 0:
		return
	var overflow := ceilf(get_combined_minimum_size().y + 5.0 - reading_height)
	var height := art.custom_minimum_size.y
	if overflow > 0.0 and overflow <= minf(height*.22,height-110.0):
		art.custom_minimum_size.y = height-overflow

func _grid(parent: VBoxContainer, pair_width := 440, wide_columns := 2) -> GridContainer:
	var grid := GridContainer.new()
	grid.set_meta("pair_width",pair_width)
	grid.set_meta("wide_columns",wide_columns)
	_size_grid(grid)
	grid.add_theme_constant_override("h_separation",9)
	grid.add_theme_constant_override("v_separation",9)
	parent.add_child(grid)
	grids.append(grid)
	return grid

func _size_grid(grid: GridContainer) -> void:
	var placement: int = grid.get_meta("placement_columns",0)
	if placement > 0:
		grid.columns = placement if measured_width >= placement*148.0 else 2 if measured_width >= 395.0 else 1
		return
	var wide: int = grid.get_meta("wide_columns")
	grid.columns = 1 if measured_width < float(grid.get_meta("pair_width")) else 2
	if wide > 2 and measured_width >= 720.0:
		grid.columns = wide

func _size_flow(flow: BoxContainer) -> void:
	flow.vertical = measured_width < 660.0
	for child in flow.get_children():
		if child is Label:
			child.text = "↓" if flow.vertical else "→"

func _column(separation: int) -> VBoxContainer:
	var column := VBoxContainer.new()
	column.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	column.add_theme_constant_override("separation",separation)
	return column

func _card(parent: VBoxContainer, heading := "", fill := CARD) -> VBoxContainer:
	var frame := PanelContainer.new()
	frame.add_theme_stylebox_override("panel",panel(fill,10.0))
	parent.add_child(frame)
	var stack := _column(6)
	frame.add_child(stack)
	if not heading.is_empty():
		stack.add_child(label(heading,16,INK,true))
	return stack

static func panel(fill: Color, margin: float) -> StyleBoxFlat:
	var style := StyleBoxFlat.new()
	style.bg_color = fill
	style.set_border_width_all(1)
	style.border_color = LINE
	style.set_corner_radius_all(5)
	style.content_margin_left = margin
	style.content_margin_right = margin
	style.content_margin_top = margin
	style.content_margin_bottom = margin
	return style

static func label(text: String, size: int, color: Color, strong := false) -> Label:
	var item := Label.new()
	item.text = text
	item.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	item.add_theme_font_size_override("font_size",size)
	item.add_theme_color_override("font_color",color)
	item.add_theme_constant_override("line_spacing",2)
	if strong:
		var font := FontVariation.new()
		font.base_font = ThemeDB.fallback_font
		font.variation_embolden = .50
		item.add_theme_font_override("font",font)
	return item

static func asset_file(path: String) -> String:
	var location := OS.get_executable_path().get_base_dir().path_join("generator").path_join(path)
	if not FileAccess.file_exists(location):
		location = ProjectSettings.globalize_path("res://").path_join("../../").path_join(path).simplify_path()
	return location

func _image(path: String) -> Texture2D:
	if path.is_empty():
		return null
	if textures.has(path):
		return textures[path]
	var image: Image
	if path.begins_with(BAKED_FIGURE):
		image = Image.new()
		if image.load_png_from_buffer(Marshalls.base64_to_raw(path.trim_prefix(BAKED_FIGURE))) != OK:
			return null
	else:
		var location := asset_file(path)
		if not FileAccess.file_exists(location):
			return null
		image = Image.load_from_file(location)
	if image == null or image.is_empty():
		return null
	if image.get_width()>1500:
		image.resize(1500,roundi(1500.0*image.get_height()/image.get_width()),Image.INTERPOLATE_LANCZOS)
	var texture := ImageTexture.create_from_image(image)
	textures[path] = texture
	return texture
