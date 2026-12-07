extends RefCounted

const PITCH_LIMIT := 1.56

var heading := Vector2.ZERO
var velocity := Vector3.ZERO

func start(camera: Camera3D) -> void:
	stop()
	var forward := -camera.global_basis.z
	heading = Vector2(atan2(-forward.x,-forward.z),asin(clampf(forward.y,-1.0,1.0)))

func stop() -> void:
	velocity = Vector3.ZERO

func fly(camera: Camera3D, delta: float, controls: Vector3, fast: bool) -> void:
	var direction := controls.limit_length().rotated(Vector3.UP,heading.x)
	velocity = velocity.lerp(direction*(28.0 if fast else 8.0),1.0-exp(-8.0*delta))
	camera.global_position += velocity*delta

func look(camera: Camera3D, motion: Vector2) -> void:
	heading.x = wrapf(heading.x-motion.x*0.0024,-PI,PI)
	heading.y = clampf(heading.y-motion.y*0.0024,-PITCH_LIMIT,PITCH_LIMIT)
	camera.global_rotation = Vector3(heading.y,heading.x,0.0)

static func controls() -> Vector3:
	return Vector3(
		int(Input.is_physical_key_pressed(KEY_D))-int(Input.is_physical_key_pressed(KEY_A)),
		int(Input.is_physical_key_pressed(KEY_E))-int(Input.is_physical_key_pressed(KEY_Q)),
		int(Input.is_physical_key_pressed(KEY_S))-int(Input.is_physical_key_pressed(KEY_W)))
