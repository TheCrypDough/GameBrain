extends RefCounted

const DIR := [Vector3i(0,0,-1),Vector3i(1,0,0),Vector3i(0,0,1),Vector3i(-1,0,0)]

var data: Dictionary
var blocks: PackedByteArray
var side: int
var height: int
var at: int
var target := 1
var steps := 0
var jumps := 0
var crossings := 0
var won := false

func _init(source: Dictionary) -> void:
    data = source
    side = int(data.side)
    height = int(data.height)
    blocks = Marshalls.base64_to_raw(data.blocks)
    assert(blocks.size() == side * side * height)
    at = int(data.points[0].at)

func cell(x: int, y: int, z: int) -> int:
    return x + side * (y + z * height)

func spot(i: int) -> Vector3i:
    return Vector3i(i % side, floori(float(i) / side) % height, floori(float(i) / (side * height)))

func to_stage(i: int) -> Vector3:
    var offset := 0.5 - side * 0.5
    return (Vector3(spot(i)) + Vector3(offset, 1.0, offset)) * float(data.metres)

func block(x: int, y: int, z: int) -> int:
    if x < 0 or z < 0 or x >= side or z >= side or y < 0 or y >= height:
        return 0
    return blocks[cell(x,y,z)]

func clear_area(x: int, z: int, bottom: int, top: int) -> bool:
    for y in range(bottom,top+1):
        if block(x,y,z):
            return false
    return true

# Cells identify the surface supporting the feet. Zero is air, not a platform.
func landing(start: int, action: int) -> int:
    if action < 0 or action > 7:
        return -1
    var p := spot(start) + Vector3i.UP
    var d: Vector3i = DIR[action % 4]
    var step := 2 if action >= 4 else 1
    var a := p.x + d.x * step
    var b := p.z + d.z * step
    if a < 0 or a >= side or b < 0 or b >= side:
        return -1
    var top := p.y
    if action >= 4:
        top += int(data.rise)
        if not clear_area(p.x,p.z,p.y+2,top+1) or not clear_area(p.x+d.x,p.z+d.z,top,top+1):
            return -1
    elif block(a,p.y,b):
        top += 1
        if block(p.x,p.y+2,p.z):
            return -1
    if not clear_area(a,b,top,top+1):
        return -1
    for y in range(top-1,maxi(0,p.y-int(data.drop)-1)-1,-1):
        var id := block(a,y,b)
        if id:
            return -1 if id == int(data.water) else cell(a,y,b)
    return -1

func move(action: int) -> bool:
    if won:
        return false
    var to := landing(at,action)
    if to < 0:
        return false
    var p := spot(at)
    var q := spot(to)
    if p.x >> 4 != q.x >> 4 or p.y >> 4 != q.y >> 4 or p.z >> 4 != q.z >> 4:
        crossings += 1
    at = to
    steps += 1
    if action >= 4:
        jumps += 1
    if at == int(data.points[target].at):
        target += 1
        won = target >= data.points.size()
    return true

func recover() -> void:
    if not won:
        at = int(data.points[target-1].at)
