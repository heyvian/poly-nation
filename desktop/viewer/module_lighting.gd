extends RefCounted

var levels: Dictionary = {}
var colors: Dictionary = {}
var _circuits: Array = []
var _targets: Dictionary = {}

func configure(data: Dictionary, nodes: Dictionary) -> void:
	levels.clear()
	colors.clear()
	_targets.clear()
	_circuits = data.get("circuits",[])
	var bindings: Dictionary = data.get("nodes",{})
	for circuit in _circuits:
		var id := int(circuit.id)
		colors[id] = Color(float(circuit.color[0]),float(circuit.color[1]),float(circuit.color[2]))
		var targets: Array[MeshInstance3D] = []
		for name in bindings.get(str(id),[]):
			if nodes.has(name):
				targets.push_back(nodes[name])
		_targets[id] = targets

func set_clock(minute: float, darkness: float, dimmer: float = 1.0) -> void:
	for circuit in _circuits:
		var id := int(circuit.id)
		var samples: Array = circuit.samples
		var at := fposmod(minute,1440.0)*float(samples.size())/1440.0
		var i := int(at)
		var level := lerpf(float(samples[i]),float(samples[(i+1)%samples.size()]),at-float(i))*dimmer/255.0
		levels[id] = level
		var color: Color = colors[id]
		color.a = level*lerpf(.36,.92,darkness)
		for mesh in _targets[id]:
			mesh.set_instance_shader_parameter("room_light",color)
