"""Build the four-string bass and poster: blender -b --factory-startup -P tools/bass.py"""
import base64
import json
import struct
import subprocess
from pathlib import Path

import bpy
from mathutils import Vector

root = Path(__file__).resolve().parents[1]
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
palette = ["381786", "ea569c", "ac86fa", "19122c", "db9c62", "abbedc", "fff3db", "68579f"]
violet, coral, lilac, black, maple, chrome, pearl, steel = range(len(palette))
materials = []
for color in palette:
    mat = bpy.data.materials.new(color)
    mat.diffuse_color = [(v / 255)**2.2 for v in bytes.fromhex(color)] + [1]
    mat.metallic = .65 if color == palette[chrome] else .15
    mat.roughness = .28
    materials.append(mat)


def finish(color, bevel=0):
    obj = bpy.context.object
    obj.data.materials.append(materials[color])
    if bevel:
        edge = obj.modifiers.new('Rounded edges', 'BEVEL')
        edge.width = bevel
        edge.segments = 3
    return obj


def box(x, y, z, width, length, depth, color, bevel=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x, y, z))
    bpy.context.object.dimensions = (width, length, depth)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    finish(color, bevel)


def rod(a, b, r, color, sides=10):
    axis = Vector(b) - Vector(a)
    bpy.ops.mesh.primitive_cylinder_add(vertices=sides, radius=r, depth=axis.length,
        location=(Vector(a) + Vector(b)) / 2, rotation=axis.to_track_quat('Z', 'Y').to_euler())
    finish(color)


def disc(x, y, z, r, h, color):
    rod((x,y,z), (x,y,z+h), r, color, 20)


def profile(points, z, depth, color, bevel, smooth=True):
    curve = bpy.data.curves.new('Outline', 'CURVE')
    curve.dimensions = '2D'
    curve.fill_mode = 'BOTH'
    curve.extrude = depth / 2
    curve.bevel_depth = bevel
    curve.bevel_resolution = 3
    curve.resolution_u = 6
    spline = curve.splines.new('BEZIER')
    spline.bezier_points.add(len(points)-1)
    spline.use_cyclic_u = True
    for p, (x, y) in zip(spline.bezier_points, points):
        p.co = (x,y,0)
        p.handle_left_type = p.handle_right_type = 'AUTO' if smooth else 'VECTOR'
    obj = bpy.data.objects.new('Profile', curve)
    scene.collection.objects.link(obj)
    obj.location.z = z
    curve.materials.append(materials[color])


body = [(-30,-198),(-65,-160),(-77,-81),(-96,-72),(-135,-149),(-105,-286),
        (-161,-475),(-117,-548),(1,-574),(116,-546),(158,-454),(96,-292),
        (124,-174),(101,-156),(55,-224),(27,-225)]
profile(body, 0, 28, violet, 9)
profile(body, 14, 1, coral, 4)
profile([(-27,-215),(-91,-145),(-77,-297),(-112,-435),(-67,-458),
         (48,-411),(103,-420),(57,-275),(20,-246)], 24, 3, lilac, 1)
profile([(-33,-233),(33,-233),(20,375),(-20,375)], 16, 22, maple, 3, False)
profile([(-33,-230),(33,-230),(20,369),(-20,369)], 32, 7, black, 1, False)
profile([(-19,364),(-35,392),(-4,546),(-12,571),(14,586),(48,561),
         (29,500),(20,371)], 18, 14, maple, 2)
box(0,368,37,44,5,6,pearl)
prev = 368
for fret in range(1,21):
    y = -496 + 864 * 2**(-fret/12)
    box(0,y,37,40+(368-y)*.042,1.7,1.5,chrome)
    if fret in (3,5,7,9,12,15,17,19):
        for x in ([-11,11] if fret == 12 else [0]):
            disc(x,(y+prev)/2,36,3.6,1,pearl)
    prev = y

for y in [-296,-389]:
    box(0,y,31,98,23,13,black,3)
    for x in range(-35,36,10):
        disc(x,y,37,2,1,chrome)
for x,y in [(82,-416),(95,-460),(80,-501)]:
    disc(x,y,23,15,12,steel)
    disc(x,y,35,12,4,chrome)
    box(x,y+6,39,2,9,1,black)
box(0,-501,26,86,47,6,chrome,2)
for i, radius in enumerate([1.95,1.7,1.45,1.2]):
    bridge = (i-1.5)*19
    nut = (i-1.5)*10
    x,y = nut-9, 401+45*i
    box(bridge,-497,34,14,18,11,steel,2)
    rod((bridge-7,-496,39),(bridge+7,-496,39),3,chrome)
    disc(x,y,26,9,4,chrome)
    disc(x,y,30,5,12,steel)
    disc(x,y,10,12,-6,chrome)
    rod((x,y,9),(x-36,y,9),4,chrome)
    box(x-42,y,9,18,28,8,chrome,4)
    rod((bridge,-505,43),(nut,368,41),radius,pearl)
    rod((nut,368,41),(x,y,39),radius,pearl)

# Use a tiny palette texture and the same normalized int16 vertex format as pack.py.
graph = bpy.context.evaluated_depsgraph_get()
data = dict(POSITION=[], NORMAL=[], TEXCOORD_0=[], indices=[])
for obj in list(scene.objects):
    mesh = obj.evaluated_get(graph).to_mesh()
    color = palette.index(mesh.materials[0].name)
    vertices = {}
    for tri in mesh.loop_triangles:
        for i in tri.loops:
            v = mesh.vertices[mesh.loops[i].vertex_index]
            normal = obj.matrix_world.to_3x3() @ mesh.corner_normals[i].vector
            key = (v.index, tuple(normal))
            if key not in vertices:
                vertices[key] = len(data['POSITION']) // 3
                data['POSITION'].extend(obj.matrix_world @ v.co / 620)
                data['NORMAL'].extend(normal)
                data['TEXCOORD_0'].extend(((color+.5)/len(palette),.5))
            data['indices'].append(vertices[key])

payload = {}
for name, values in data.items():
    indices = name == 'indices'
    numbers = values if indices else [round(x*32767) for x in values]
    raw = struct.pack(f"<{len(values)}{'H' if indices else 'h'}", *numbers)
    payload[name] = base64.b64encode(raw).decode()
texture = subprocess.check_output(['magick','-size','8x1','-depth','8','rgb:-','-sample','256x32!',
    '-define','webp:lossless=true','webp:-'], input=bytes.fromhex(''.join(palette)))
payload['texture'] = base64.b64encode(texture).decode()
(root/'bass.mesh.js').write_text('loadInterest("bass",'+json.dumps(payload)+');\n')

scene.render.engine = 'CYCLES'
scene.cycles.samples = 6
scene.cycles.use_denoising = False
scene.render.film_transparent = True
scene.world = bpy.data.worlds.new('Studio')
scene.world.color = (.55,.5,.7)
bpy.ops.object.camera_add(location=(0,0,1600))
scene.camera = bpy.context.object
scene.camera.data.type = 'ORTHO'
scene.camera.data.ortho_scale = 1300
scene.camera.data.clip_end = 4000
scene.camera.rotation_euler.z = .46
bpy.ops.object.light_add(type='SUN', rotation=(.45,-.55,0))
bpy.context.object.data.energy = 2
scene.render.resolution_x = scene.render.resolution_y = 900
scene.render.image_settings.file_format = 'WEBP'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.filepath = str(root/'bass.webp')
bpy.ops.render.render(write_still=True)
