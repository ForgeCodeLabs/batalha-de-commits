"""
Batalha de Commits - cenario 3D da arena Midnight Purple para Blender.

Uso no PC (Blender 5.3):
    blender --background --python cenario.py
Ou, dentro do Blender, no console Python (uma vez so):
    __file__=r'C:\\batalha-de-commits\\blender\\cenario.py';exec(open(__file__,encoding='utf-8').read())

Gera renders/cenario-arena.png (1800x840, mesma proporcao do card
900x420) ao lado deste arquivo, mais cenario.blend editavel.

Composicao pensada para o card: a arena fica deslocada para a esquerda
(portal atras do VS, em x~290 do card; chao ate x~560), deixando o
lado direito escuro e livre para o ranking de vencedores. Para usar o
render no SVG, copie o PNG para assets/cenario-arena.png do projeto:
o src/render.mjs detecta o arquivo e o coloca atras dos personagens
(sem o arquivo, ele desenha a mesma arena em vetor).
"""

import math
import os
import random

import bpy
from mathutils import Vector


# ---------------------------------------------------------------------------
# Cores Midnight Purple
# ---------------------------------------------------------------------------

def srgb(hex_color):
    """Converte '#RRGGBB' para RGBA linear aceito pelos materiais."""
    hex_color = hex_color.lstrip("#")
    values = [int(hex_color[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    linear = [
        value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4
        for value in values
    ]
    return (*linear, 1.0)


def make_material(name, color, metallic=0.0, roughness=0.55, emission=0.0):
    material = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    material.use_nodes = True
    bsdf = next(
        (n for n in material.node_tree.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if bsdf is None:
        bsdf = material.node_tree.nodes.new("ShaderNodeBsdfPrincipled")
    rgba = srgb(color)
    bsdf.inputs["Base Color"].default_value = rgba
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    # Blender 4.x/5.x usa Emission Color; versoes antigas usam Emission.
    emission_input = bsdf.inputs.get("Emission Color") or bsdf.inputs.get("Emission")
    if emission_input:
        emission_input.default_value = rgba
    strength_input = bsdf.inputs.get("Emission Strength")
    if strength_input:
        strength_input.default_value = emission
    return material


MATS = {}


def materials():
    if not MATS:
        MATS.update({
            "stone": make_material("arena-stone", "#241243", 0.05, 0.8),
            "stone_dark": make_material("arena-stone-dark", "#150a30", 0.05, 0.9),
            "floor": make_material("arena-floor", "#1d0f3d", 0.15, 0.55),
            "floor_ring": make_material("arena-floor-ring", "#2a1650", 0.2, 0.5),
            "purple": make_material("arena-purple", "#5B21B6", 0.2, 0.4),
            "glow": make_material("arena-glow", "#A855F7", 0.0, 0.25, 3.0),
            "glow_soft": make_material("arena-glow-soft", "#7C3AED", 0.0, 0.3, 1.6),
            "crystal": make_material("arena-crystal", "#C084FC", 0.1, 0.2, 1.2),
            "gold": make_material("arena-gold", "#F59E0B", 0.9, 0.25, 0.35),
            "portal_core": make_material("arena-portal-core", "#2E1065", 0.0, 0.4, 0.9),
            "star": make_material("arena-star", "#E8E4FF", 0.0, 0.3, 2.2),
        })
    return MATS


# ---------------------------------------------------------------------------
# Primitivas low-poly (mesmo padrao de personagens.py)
# ---------------------------------------------------------------------------

def link_object(obj, collection, material=None):
    for users_collection in list(obj.users_collection):
        users_collection.objects.unlink(obj)
    collection.objects.link(obj)
    if material and hasattr(obj.data, "materials"):
        obj.data.materials.append(material)
    return obj


def finish(obj, collection, name, material, bevel=0.0):
    obj.name = name
    if bevel > 0 and obj.type == "MESH":
        modifier = obj.modifiers.new("Soft low-poly edges", "BEVEL")
        modifier.width = bevel
        modifier.segments = 2
    return link_object(obj, collection, material)


def cube(collection, name, location, scale, material, rotation=(0, 0, 0), bevel=0.02):
    bpy.ops.mesh.primitive_cube_add(location=location, rotation=rotation)
    obj = bpy.context.object
    obj.dimensions = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(obj, collection, name, material, bevel)


def cone(collection, name, location, radius1, radius2, depth, material,
         rotation=(0, 0, 0), vertices=8, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_cone_add(
        vertices=vertices, radius1=radius1, radius2=radius2, depth=depth,
        location=location, rotation=rotation)
    obj = bpy.context.object
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(obj, collection, name, material)


def cylinder(collection, name, location, radius, depth, material,
             rotation=(0, 0, 0), vertices=24, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=vertices, radius=radius, depth=depth,
        location=location, rotation=rotation)
    obj = bpy.context.object
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(obj, collection, name, material)


def ico(collection, name, location, radius, material, scale=(1, 1, 1),
        rotation=(0, 0, 0)):
    bpy.ops.mesh.primitive_ico_sphere_add(
        subdivisions=1, radius=radius, location=location, rotation=rotation)
    obj = bpy.context.object
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(obj, collection, name, material)


def torus(collection, name, location, major_radius, minor_radius, material,
          rotation=(0, 0, 0), scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_torus_add(
        major_segments=48, minor_segments=8,
        major_radius=major_radius, minor_radius=minor_radius,
        location=location, rotation=rotation)
    obj = bpy.context.object
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(obj, collection, name, material)


# ---------------------------------------------------------------------------
# Arena: centro deslocado para a esquerda do card (x = -2.7)
# ---------------------------------------------------------------------------

ARENA_X = -2.7


def build_floor(collection, mats):
    # Chao infinito escuro e disco da arena em degraus elipticos.
    cube(collection, "Ground plane", (0, 2.0, -0.32), (34, 22, 0.1),
         mats["stone_dark"], bevel=0)
    cylinder(collection, "Arena step outer", (ARENA_X, 0.4, -0.16), 5.1, 0.32,
             mats["stone_dark"], vertices=36, scale=(1, 0.62, 1))
    cylinder(collection, "Arena floor", (ARENA_X, 0.4, -0.02), 4.65, 0.28,
             mats["floor"], vertices=36, scale=(1, 0.62, 1))
    cylinder(collection, "Arena inner disc", (ARENA_X, 0.4, 0.1), 3.5, 0.1,
             mats["floor_ring"], vertices=36, scale=(1, 0.62, 1))
    # Aneis de energia no chao, onde os lutadores ficam.
    torus(collection, "Arena glow ring outer", (ARENA_X, 0.4, 0.17), 4.25, 0.035,
          mats["glow_soft"], scale=(1, 0.62, 1))
    torus(collection, "Arena glow ring inner", (ARENA_X, 0.4, 0.17), 2.9, 0.03,
          mats["glow"], scale=(1, 0.62, 1))
    torus(collection, "Arena gold ring", (ARENA_X, 0.4, 0.17), 1.55, 0.025,
          mats["gold"], scale=(1, 0.62, 1))
    # Ranhuras radiais brilhantes saindo do centro.
    for i in range(8):
        angle = i * math.pi / 4
        x = ARENA_X + math.cos(angle) * 3.55
        y = 0.4 + math.sin(angle) * 2.2
        cube(collection, f"Arena rune line {i}", (x, y, 0.16), (1.15, 0.07, 0.03),
             mats["glow_soft"], rotation=(0, 0, angle), bevel=0)


def build_portal(collection, mats):
    # Portal atras do VS: anel de pedra, anel de energia, nucleo roxo,
    # cristais orbitando e degraus ate ele.
    center = (ARENA_X, 3.1, 2.55)
    torus(collection, "Portal stone ring", center, 2.05, 0.22, mats["stone"],
          rotation=(math.radians(90), 0, 0))
    torus(collection, "Portal glow ring", (ARENA_X, 2.95, 2.55), 1.82, 0.07,
          mats["glow"], rotation=(math.radians(90), 0, 0))
    torus(collection, "Portal gold ring", (ARENA_X, 2.9, 2.55), 1.58, 0.035,
          mats["gold"], rotation=(math.radians(90), 0, 0))
    cylinder(collection, "Portal core", (ARENA_X, 3.25, 2.55), 1.78, 0.12,
             mats["portal_core"], rotation=(math.radians(90), 0, 0), vertices=36)
    # Espiral de energia no nucleo: aneis menores deslocados.
    for i, (radius, dx, dz) in enumerate([(1.15, 0.15, 0.1), (0.75, -0.1, -0.12),
                                          (0.4, 0.05, 0.05)]):
        torus(collection, f"Portal swirl {i}", (ARENA_X + dx, 3.05, 2.55 + dz),
              radius, 0.045, mats["glow_soft"],
              rotation=(math.radians(90), 0, math.radians(i * 35)))
    ico(collection, "Portal heart crystal", (ARENA_X, 2.9, 2.55), 0.3,
        mats["crystal"], scale=(0.7, 0.7, 1.5), rotation=(0.3, 0, 0.4))
    # Cristais orbitando o portal.
    for i in range(8):
        angle = i * math.pi / 4 + 0.2
        x = ARENA_X + math.cos(angle) * 2.55
        z = 2.55 + math.sin(angle) * 2.55
        ico(collection, f"Portal orbit crystal {i}", (x, 2.85, z), 0.22,
            mats["crystal"] if i % 2 else mats["gold"],
            scale=(0.55, 0.55, 1.6), rotation=(0.4, 0, angle))
    # Degraus e base do portal.
    for i, (width, y, z) in enumerate([(4.6, 2.2, 0.12), (3.8, 2.55, 0.3),
                                       (3.0, 2.85, 0.48)]):
        cube(collection, f"Portal step {i}", (ARENA_X, y, z), (width, 0.85, 0.24),
             mats["stone"] if i % 2 else mats["floor_ring"])


def build_pillar(collection, mats, name, x, y, height, broken=False):
    cube(collection, f"{name} base", (x, y, 0.22), (0.95, 0.95, 0.44), mats["stone"])
    cylinder(collection, f"{name} shaft", (x, y, 0.44 + height / 2), 0.34,
             height, mats["stone"], vertices=10)
    # Frisos de energia no fuste.
    for i, frac in enumerate([0.3, 0.62, 0.9]):
        if broken and frac > 0.65:
            continue
        torus(collection, f"{name} glow band {i}",
              (x, y, 0.44 + height * frac), 0.37, 0.03, mats["glow_soft"])
    top = 0.44 + height
    if broken:
        cone(collection, f"{name} broken top", (x, y, top + 0.22), 0.34, 0.05,
             0.45, mats["stone"], vertices=7, rotation=(0.12, 0.08, 0))
        # Pedaco caido ao lado.
        cylinder(collection, f"{name} fallen piece", (x + 0.85, y - 0.5, 0.3),
                 0.3, 1.1, mats["stone"], vertices=9,
                 rotation=(math.radians(90), 0, 0.5))
    else:
        cube(collection, f"{name} capital", (x, y, top + 0.16), (0.95, 0.95, 0.32),
             mats["stone"])
        ico(collection, f"{name} crystal", (x, y, top + 0.75), 0.34,
            mats["crystal"], scale=(0.65, 0.65, 1.7), rotation=(0.15, 0, 0.3))
        torus(collection, f"{name} crystal halo", (x, y, top + 0.72), 0.48, 0.025,
              mats["gold"], rotation=(math.radians(75), 0, 0.3))


def build_crystals(collection, mats):
    # Aglomerados de cristais roxos/dourados nas bordas da arena.
    rng = random.Random(17)
    clusters = [(-7.3, 1.6), (-6.6, -0.9), (1.9, 1.9), (2.5, -0.6),
                (-5.9, 3.4), (0.9, 3.8), (5.6, 2.6), (6.8, 0.4)]
    for ci, (cx, cy) in enumerate(clusters):
        for i in range(4):
            h = rng.uniform(0.55, 1.5) * (1.0 if ci < 6 else 0.7)
            x = cx + rng.uniform(-0.4, 0.4)
            y = cy + rng.uniform(-0.3, 0.3)
            cone(collection, f"Crystal cluster {ci}-{i}", (x, y, h / 2), 0.2, 0.0,
                 h, mats["crystal"] if i % 3 else mats["gold"], vertices=6,
                 rotation=(rng.uniform(-0.22, 0.22), rng.uniform(-0.22, 0.22), 0),
                 scale=(1, 0.7, 1))
    # Cristais flutuantes no ceu da arena.
    for i, (x, y, z, s) in enumerate([(-6.4, 3.6, 4.4, 0.3), (1.2, 3.9, 4.7, 0.26),
                                      (-4.9, 4.2, 5.3, 0.2), (2.8, 4.0, 3.9, 0.2),
                                      (6.2, 4.4, 4.8, 0.24)]):
        ico(collection, f"Floating crystal {i}", (x, y, z), s, mats["crystal"],
            scale=(0.6, 0.6, 1.7), rotation=(0.4, 0.2, i * 0.7))


def build_sky(collection, mats):
    # Estrelas e lua de cristal ao fundo (lado direito mais vazio: ranking).
    rng = random.Random(42)
    for i in range(70):
        x = rng.uniform(-11, 11)
        z = rng.uniform(2.6, 8.5)
        ico(collection, f"Star {i}", (x, 8.5, z), rng.uniform(0.03, 0.08),
            mats["star"])
    ico(collection, "Crystal moon", (6.4, 8.0, 6.6), 0.85, mats["crystal"],
        scale=(1, 0.35, 1), rotation=(0.2, 0, 0.5))
    torus(collection, "Moon halo", (6.4, 7.9, 6.6), 1.25, 0.04, mats["gold"],
          rotation=(math.radians(80), 0, 0.4))


# ---------------------------------------------------------------------------
# Cena, camera, luzes e render
# ---------------------------------------------------------------------------

def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete()
    for collection in list(bpy.data.collections):
        bpy.data.collections.remove(collection)
    MATS.clear()


def look_at(obj, target):
    direction = Vector(target) - obj.location
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def setup_scene():
    scene = bpy.context.scene
    # Blender 5.3: o enum e BLENDER_EEVEE (BLENDER_EEVEE_NEXT nao existe).
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 1800
    scene.render.resolution_y = 840
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = False
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.compression = 15
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = 0.1
    scene.view_settings.gamma = 1.0

    if scene.world is None:
        scene.world = bpy.data.worlds.new("Batalha de Commits World")
    scene.world.use_nodes = True
    background = scene.world.node_tree.nodes.get("Background")
    if background:
        background.inputs[0].default_value = srgb("#0a0518")
        background.inputs[1].default_value = 0.5

    camera_data = bpy.data.cameras.new("Arena Camera")
    camera = bpy.data.objects.new("Arena Camera", camera_data)
    scene.collection.objects.link(camera)
    camera.location = (0, -14.5, 4.3)
    camera_data.lens = 35
    look_at(camera, (0, 0.6, 1.55))
    scene.camera = camera

    lights = [
        ("Key Light", (-6.5, -5.5, 7.5), 1400, "#FFF1D6", 6.0),
        ("Fill Light", (5.5, -5.0, 4.5), 500, "#BFD7FF", 6.0),
        ("Portal Light", (ARENA_X, 1.2, 3.4), 1100, "#A855F7", 4.0),
        ("Rim Light", (0, 6.5, 6.5), 900, "#7C3AED", 7.0),
    ]
    for name, location, energy, color, size in lights:
        light_data = bpy.data.lights.new(name, "AREA")
        light_data.energy = energy
        light_data.color = srgb(color)[:3]
        light_data.shape = "DISK"
        light_data.size = size
        light = bpy.data.objects.new(name, light_data)
        scene.collection.objects.link(light)
        light.location = location
        look_at(light, (ARENA_X, 0.4, 1.2))


def output_directory():
    try:
        script_dir = os.path.dirname(os.path.abspath(__file__))
    except NameError:
        script_dir = r"C:\batalha-de-commits\blender"
    directory = os.path.join(script_dir, "renders")
    os.makedirs(directory, exist_ok=True)
    return script_dir, directory


def main():
    clear_scene()
    setup_scene()
    mats = materials()

    arena = bpy.data.collections.new("Arena Midnight Purple")
    bpy.context.scene.collection.children.link(arena)
    build_floor(arena, mats)
    build_portal(arena, mats)
    # Pilares flanqueando os lutadores; um quebrado para contar historia.
    build_pillar(arena, mats, "Pillar left", -6.35, 2.3, 3.9)
    build_pillar(arena, mats, "Pillar right", 0.95, 2.3, 3.9)
    build_pillar(arena, mats, "Pillar far left", -7.6, 3.6, 2.6, broken=True)
    build_pillar(arena, mats, "Pillar far right", 2.3, 3.6, 3.1)
    build_crystals(arena, mats)
    build_sky(arena, mats)

    script_dir, directory = output_directory()
    filepath = os.path.join(directory, "cenario-arena.png")
    bpy.context.scene.render.filepath = filepath
    print(f"Renderizando cenario: {filepath}")
    bpy.ops.render.render(write_still=True)
    try:
        bpy.ops.wm.save_as_mainfile(
            filepath=os.path.join(script_dir, "cenario.blend"))
    except Exception as error:  # o PNG e o que importa
        print(f"Nao salvou o .blend: {error}")
    print("Concluido: copie renders/cenario-arena.png para "
          "assets/cenario-arena.png do projeto para o SVG usar o render.")


if __name__ == "__main__":
    main()
