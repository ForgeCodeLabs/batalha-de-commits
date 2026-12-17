"""
Batalha de Commits - personagens low-poly estilizados para Blender - VERSAO REFINADA 5.

Uso:
    blender --background --python personagens5.py

Tambem pode ser executado em Scripting > Run Script dentro do Blender.
Gera um PNG transparente por personagem em C:\batalha-de-commits\blender\renders-refinado (nao sobrescreve os renders atuais):
    campeao-midnight-purple.png
    cavaleiro-azul.png
    mago-gelo.png
    arqueiro-verde.png
    berserker-vermelho.png

Os cinco personagens ficam em colecoes separadas na mesma cena. O script
renderiza uma colecao por vez, ocultando as demais apenas no render.
"""

import math
import os

import bpy
from mathutils import Vector


# ---------------------------------------------------------------------------
# Cores presetadas (RGB linear aproximado a partir de valores sRGB)
# ---------------------------------------------------------------------------

def srgb(hex_color):
    """Converte '#RRGGBB' para RGBA linear aceito pelos materiais do Blender."""
    hex_color = hex_color.lstrip("#")
    values = [int(hex_color[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    linear = [
        value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4
        for value in values
    ]
    return (*linear, 1.0)


PALETTES = {
    "campeao": {
        "primary": "#5B21B6",    # Midnight Purple
        "secondary": "#2E1065",
        "accent": "#C084FC",
        "glow": "#A855F7",
        "metal": "#312E81",
        "cloth": "#17102B",
    },
    "cavaleiro": {
        "primary": "#2563EB",
        "secondary": "#1E3A8A",
        "accent": "#93C5FD",
        "glow": "#38BDF8",
        "metal": "#CBD5E1",
        "cloth": "#172554",
    },
    "mago": {
        "primary": "#67E8F9",
        "secondary": "#155E75",
        "accent": "#ECFEFF",
        "glow": "#22D3EE",
        "metal": "#A5F3FC",
        "cloth": "#164E63",
    },
    "arqueiro": {
        "primary": "#22C55E",
        "secondary": "#14532D",
        "accent": "#BBF7D0",
        "glow": "#4ADE80",
        "metal": "#92400E",
        "cloth": "#052E16",
    },
    "berserker": {
        "primary": "#DC2626",
        "secondary": "#7F1D1D",
        "accent": "#FCA5A5",
        "glow": "#F97316",
        "metal": "#57534E",
        "cloth": "#292524",
    },
}

SKIN = "#D9A066"
DARK = "#111827"
GOLD = "#F59E0B"


# ---------------------------------------------------------------------------
# Materiais e primitivas
# ---------------------------------------------------------------------------

def make_material(name, color, metallic=0.0, roughness=0.55, emission=0.0):
    material = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    material.use_nodes = True
    bsdf = next((n for n in material.node_tree.nodes if n.type=="BSDF_PRINCIPLED"), None)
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


def materials_for(key):
    palette = PALETTES[key]
    return {
        "primary": make_material(f"{key}-primary", palette["primary"], 0.15, 0.42),
        "secondary": make_material(f"{key}-secondary", palette["secondary"], 0.10, 0.55),
        "accent": make_material(f"{key}-accent", palette["accent"], 0.25, 0.35),
        "glow": make_material(f"{key}-glow", palette["glow"], 0.0, 0.25, 3.2),
        "metal": make_material(f"{key}-metal", palette["metal"], 0.85, 0.28),
        "cloth": make_material(f"{key}-cloth", palette["cloth"], 0.0, 0.82),
        "skin": make_material(f"{key}-skin", SKIN, 0.0, 0.65),
        "dark": make_material(f"{key}-dark", DARK, 0.2, 0.6),
        "gold": make_material(f"{key}-gold", GOLD, 0.9, 0.25),
    }


def link_object(obj, collection, material=None):
    # Remove dos vinculos criados pelo operador e coloca so na colecao alvo.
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


def cube(collection, name, location, scale, material, rotation=(0, 0, 0), bevel=0.025):
    bpy.ops.mesh.primitive_cube_add(location=location, rotation=rotation)
    obj = bpy.context.object
    obj.dimensions = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(obj, collection, name, material, bevel)


def cone(collection, name, location, radius1, radius2, depth, material,
         rotation=(0, 0, 0), vertices=8, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_cone_add(
        vertices=vertices,
        radius1=radius1,
        radius2=radius2,
        depth=depth,
        location=location,
        rotation=rotation,
    )
    obj = bpy.context.object
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(obj, collection, name, material)


def cylinder(collection, name, location, radius, depth, material,
             rotation=(0, 0, 0), vertices=10, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=vertices,
        radius=radius,
        depth=depth,
        location=location,
        rotation=rotation,
    )
    obj = bpy.context.object
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(obj, collection, name, material)


def sphere(collection, name, location, radius, material, scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_uv_sphere_add(
        segments=12,
        ring_count=8,
        radius=radius,
        location=location,
    )
    obj = bpy.context.object
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(obj, collection, name, material)


def ico(collection, name, location, radius, material, scale=(1, 1, 1),
        rotation=(0, 0, 0)):
    bpy.ops.mesh.primitive_ico_sphere_add(
        subdivisions=1,
        radius=radius,
        location=location,
        rotation=rotation,
    )
    obj = bpy.context.object
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(obj, collection, name, material)


def torus(collection, name, location, major_radius, minor_radius, material,
          rotation=(0, 0, 0), scale=(1, 1, 1)):
    bpy.ops.mesh.primitive_torus_add(
        major_segments=18,
        minor_segments=6,
        major_radius=major_radius,
        minor_radius=minor_radius,
        location=location,
        rotation=rotation,
    )
    obj = bpy.context.object
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(obj, collection, name, material)


def limb(collection, name, start, end, radius, material):
    """Cilindro low-poly entre dois pontos, util para bracos e pernas."""
    start = Vector(start)
    end = Vector(end)
    midpoint = (start + end) / 2
    direction = end - start
    obj = cylinder(
        collection, name, tuple(midpoint), radius, direction.length, material,
        vertices=8,
    )
    obj.rotation_mode = "QUATERNION"
    obj.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(direction.normalized())
    return obj


# ---------------------------------------------------------------------------
# Armas e acessorios
# ---------------------------------------------------------------------------

def sword(collection, prefix, hand, mats, tilt=0.45, length=1.35, glow=True, side=0):
    x, y, z = hand
    blade_material = mats["glow"] if glow else mats["metal"]
    cube(
        collection, f"{prefix} blade", (x + side * length * 0.16, y - 0.08, z + length * 0.48),
        (0.11, 0.045, length), blade_material,
        rotation=(tilt, 0, side * 0.30), bevel=0.012,
    )
    cone(
        collection, f"{prefix} tip", (x + side * length * 0.34, y - 0.08 - math.sin(tilt) * length * 0.55,
                                      z + length * 1.02),
        0.075, 0.0, 0.28, blade_material,
        rotation=(tilt, 0, 0), vertices=4, scale=(1, 0.45, 1),
    )
    cube(
        collection, f"{prefix} guard", (x, y, z + 0.05),
        (0.42, 0.09, 0.08), mats["gold"], rotation=(tilt, 0, 0),
    )
    cylinder(
        collection, f"{prefix} grip", (x, y + 0.03, z - 0.14),
        0.045, 0.34, mats["dark"], rotation=(tilt, 0, 0), vertices=8,
    )
    ico(collection, f"{prefix} pommel crystal", (x, y + 0.08, z - 0.34),
        0.09, mats["glow"], scale=(0.8, 0.8, 1.25))


def axe(collection, prefix, hand, mats, side=1):
    x, y, z = hand
    cylinder(
        collection, f"{prefix} handle", (x, y, z + 0.28),
        0.055, 1.15, mats["dark"], rotation=(0.25, side * 0.18, 0), vertices=8,
    )
    cone(
        collection, f"{prefix} axe head", (x + side * 0.22, y - 0.05, z + 0.72),
        0.34, 0.05, 0.62, mats["metal"],
        rotation=(0, 0, side * math.radians(90)), vertices=4,
        scale=(1, 0.38, 1),
    )
    ico(collection, f"{prefix} ember", (x + side * 0.08, y - 0.12, z + 0.72),
        0.09, mats["glow"], scale=(1, 0.55, 1.4))


def shield(collection, mats):
    cube(
        collection, "Knight shield", (-0.82, -0.28, 1.35),
        (0.72, 0.12, 1.05), mats["primary"], rotation=(0.08, -0.12, 0.05),
        bevel=0.06,
    )
    cone(
        collection, "Knight shield point", (-0.82, -0.29, 0.72),
        0.36, 0.02, 0.42, mats["primary"], rotation=(math.pi, 0, 0),
        vertices=4, scale=(1, 0.18, 1),
    )
    cube(
        collection, "Knight shield cross vertical", (-0.82, -0.36, 1.38),
        (0.14, 0.035, 0.82), mats["accent"], bevel=0.01,
    )
    cube(
        collection, "Knight shield cross horizontal", (-0.82, -0.37, 1.52),
        (0.52, 0.035, 0.14), mats["accent"], bevel=0.01,
    )
    ico(collection, "Knight shield boss", (-0.82, -0.42, 1.38),
        0.13, mats["gold"], scale=(1, 0.45, 1))


def staff(collection, mats):
    cylinder(
        collection, "Ice mage staff", (0.72, -0.08, 1.45),
        0.05, 2.35, mats["secondary"], rotation=(0.08, -0.10, 0), vertices=8,
    )
    torus(
        collection, "Ice mage staff ring", (0.60, -0.18, 2.72),
        0.24, 0.035, mats["metal"], rotation=(0, math.radians(90), 0),
    )
    ico(
        collection, "Ice crystal", (0.60, -0.20, 2.72), 0.25, mats["glow"],
        scale=(0.72, 0.72, 1.45), rotation=(0.2, 0.1, 0.35),
    )
    for index, offset in enumerate(((-0.22, 0, 0.22), (0.22, 0, 0.18), (0, 0, -0.28))):
        ico(
            collection, f"Floating ice shard {index + 1}",
            (0.60 + offset[0], -0.22, 2.72 + offset[2]), 0.09, mats["glow"],
            scale=(0.65, 0.65, 1.6), rotation=(0.3, 0.2, index * 0.7),
        )


def bow_and_arrow(collection, mats):
    # Arco feito com curva Bezier e bevel, para nao virar um anel fechado.
    curve = bpy.data.curves.new("Archer bow curve", "CURVE")
    curve.dimensions = "3D"
    curve.resolution_u = 8
    curve.bevel_depth = 0.035
    curve.bevel_resolution = 2
    spline = curve.splines.new("BEZIER")
    spline.bezier_points.add(2)
    points = [(-0.72, -0.22, 0.72), (-1.05, -0.30, 1.55), (-0.72, -0.22, 2.38)]
    for point, coordinate in zip(spline.bezier_points, points):
        point.co = coordinate
        point.handle_left_type = "AUTO"
        point.handle_right_type = "AUTO"
    bow = bpy.data.objects.new("Archer bow", curve)
    link_object(bow, collection, mats["metal"])

    # Corda e flecha apontando para a camera.
    limb(collection, "Archer bowstring", points[0], points[2], 0.012, mats["accent"])
    cylinder(
        collection, "Archer arrow shaft", (-0.72, -0.62, 1.55),
        0.025, 1.05, mats["metal"], rotation=(math.radians(90), 0, 0), vertices=6,
    )
    cone(
        collection, "Archer arrow head", (-0.72, -1.22, 1.55),
        0.09, 0.0, 0.28, mats["glow"], rotation=(-math.radians(90), 0, 0),
        vertices=4,
    )
    cone(
        collection, "Archer arrow feathers", (-0.72, -0.12, 1.55),
        0.13, 0.02, 0.28, mats["primary"], rotation=(math.radians(90), 0, 0),
        vertices=4, scale=(1, 1, 0.35),
    )


def cape(collection, mats, width=1.05, length=1.65):
    cone(
        collection, "Cape", (0, 0.34, 1.18), width / 2, 0.18, length,
        mats["cloth"], rotation=(math.pi, 0, 0), vertices=8,
        scale=(1, 0.22, 1),
    )


def hood_and_face(collection, mats, hood_material=None, eyes=True):
    hood_material = hood_material or mats["secondary"]
    sphere(collection, "Head", (0, -0.03, 2.32), 0.305, mats["skin"],
           scale=(0.92, 0.9, 1.05))
    cone(
        collection, "Hood", (0, 0.10, 2.48), 0.47, 0.12, 0.82,
        hood_material, rotation=(0.18, 0, 0), vertices=8,
        scale=(1, 0.9, 1),
    )
    torus(
        collection, "Hood rim", (0, -0.18, 2.34), 0.34, 0.055,
        mats["primary"], rotation=(math.radians(90), 0, 0), scale=(1, 1.15, 1),
    )
    if eyes:
        for side in (-1, 1):
            sphere(collection, f"Glowing eye {side}", (side * 0.12, -0.34, 2.32),
                   0.035, mats["glow"], scale=(1.5, 0.45, 0.75))


def helmet(collection, mats, plume=True):
    sphere(collection, "Knight head", (0, -0.02, 2.28), 0.34, mats["skin"],
           scale=(0.92, 0.9, 1.05))
    sphere(collection, "Knight helmet", (0, 0.05, 2.42), 0.40, mats["metal"],
           scale=(1, 0.95, 0.82))
    cube(collection, "Knight visor", (0, -0.36, 2.30),
         (0.48, 0.08, 0.28), mats["secondary"], bevel=0.025)
    for index in range(3):
        cube(collection, f"Knight visor slit {index + 1}",
             (-0.13 + index * 0.13, -0.41, 2.31), (0.045, 0.02, 0.18),
             mats["dark"], bevel=0.005)
    if plume:
        cone(collection, "Knight plume", (0, 0.12, 2.86), 0.16, 0.03, 0.55,
             mats["primary"], rotation=(0.55, 0, 0), vertices=6,
             scale=(0.45, 1, 1))


def horns(collection, mats):
    sphere(collection, "Berserker head", (0, -0.02, 2.28), 0.35, mats["skin"],
           scale=(0.95, 0.9, 1.05))
    cone(collection, "Berserker hair", (0, 0.08, 2.58), 0.38, 0.08, 0.55,
         mats["primary"], vertices=7, scale=(1, 0.85, 1))
    for side in (-1, 1):
        cone(
            collection, f"Berserker horn {side}", (side * 0.38, 0.02, 2.58),
            0.13, 0.015, 0.62, mats["accent"],
            rotation=(0, side * math.radians(58), 0), vertices=6,
        )
        sphere(collection, f"Berserker eye {side}", (side * 0.12, -0.34, 2.32),
               0.035, mats["glow"], scale=(1.5, 0.45, 0.75))
    cube(collection, "Berserker jaw guard", (0, -0.31, 2.08),
         (0.42, 0.09, 0.18), mats["metal"], bevel=0.025)


# ---------------------------------------------------------------------------
# Corpo base e personagens
# ---------------------------------------------------------------------------

def body(collection, mats, bulky=1.0, robe=False, bare_chest=False):
    torso_material = mats["skin"] if bare_chest else mats["primary"]
    if robe:
        cone(collection, "Robe", (0, 0, 1.08), 0.68 * bulky, 0.34 * bulky, 1.72,
             mats["primary"], vertices=8, scale=(1, 0.72, 1))
        torus(collection, "Robe belt", (0, 0, 1.55), 0.43 * bulky, 0.055,
              mats["gold"], scale=(1, 0.72, 1))
    else:
        cube(collection, "Torso", (0, 0, 1.66),
             (0.78 * bulky, 0.50, 1.02), torso_material, bevel=0.09)
        cube(collection, "Chest emblem", (0, -0.29, 1.72),
             (0.28, 0.045, 0.38), mats["glow"], bevel=0.025)
        cube(collection, "Belt", (0, 0, 1.12),
             (0.86 * bulky, 0.56, 0.18), mats["secondary"], bevel=0.035)
        cube(collection, "Belt buckle", (0, -0.31, 1.12),
             (0.22, 0.045, 0.16), mats["gold"], bevel=0.02)
        # Saiote / tassets low-poly.
        cone(collection, "Tassets", (0, 0, 0.88), 0.58 * bulky, 0.42 * bulky, 0.48,
             mats["secondary"], vertices=8, scale=(1, 0.72, 1))

    # Ombreiras grandes dao leitura de RPG mesmo em tamanho pequeno.
    for side in (-1, 1):
        sphere(collection, f"Pauldron {side}", (side * 0.55 * bulky, 0, 1.98),
               0.30 * bulky, mats["secondary"], scale=(1.15, 0.9, 0.78))
        ico(collection, f"Pauldron crystal {side}",
            (side * 0.62 * bulky, -0.08, 2.16), 0.11, mats["glow"],
            scale=(0.75, 0.75, 1.35), rotation=(0.2, side * 0.3, 0))

    # Bracos em pose heroica; as maos ficam perto das armas de cada classe.
    limb(collection, "Left upper arm", (-0.55 * bulky, 0, 1.88),
         (-0.82 * bulky, -0.10, 1.42), 0.16 * bulky, mats["secondary"])
    limb(collection, "Left forearm", (-0.82 * bulky, -0.10, 1.42),
         (-0.72 * bulky, -0.24, 1.02), 0.14 * bulky, mats["primary"])
    limb(collection, "Right upper arm", (0.55 * bulky, 0, 1.88),
         (0.84 * bulky, -0.08, 1.48), 0.16 * bulky, mats["secondary"])
    limb(collection, "Right forearm", (0.84 * bulky, -0.08, 1.48),
         (0.72 * bulky, -0.22, 1.08), 0.14 * bulky, mats["primary"])
    sphere(collection, "Left hand", (-0.72 * bulky, -0.24, 1.00), 0.15,
           mats["skin"], scale=(1, 0.9, 1.1))
    sphere(collection, "Right hand", (0.72 * bulky, -0.22, 1.06), 0.15,
           mats["skin"], scale=(1, 0.9, 1.1))

    if not robe:
        for side in (-1, 1):
            limb(collection, f"Leg {side}", (side * 0.25 * bulky, 0, 0.88),
                 (side * 0.34 * bulky, -0.03, 0.30), 0.165 * bulky,
                 mats["cloth"])
            cube(collection, f"Boot {side}", (side * 0.36 * bulky, -0.13, 0.17),
                 (0.34 * bulky, 0.58, 0.34), mats["secondary"], bevel=0.055)


def floating_crystals(collection, mats, count=5, radius=0.95, height=2.25):
    for index in range(count):
        angle = (index / count) * math.tau + 0.35
        ico(
            collection, f"Floating crystal {index + 1}",
            (math.cos(angle) * radius, math.sin(angle) * 0.42, height + (index % 3) * 0.28),
            0.11 + (index % 2) * 0.035, mats["glow"],
            scale=(0.7, 0.7, 1.65), rotation=(0.25, angle, 0.2),
        )


def build_champion(collection):
    mats = materials_for("campeao")
    cape(collection, mats, width=1.45, length=2.05)
    body(collection, mats, bulky=1.22)
    hood_and_face(collection, mats)
    # Coroa de cristais: marca visual exclusiva do campeao.
    for index, x in enumerate((-0.28, -0.14, 0, 0.14, 0.28)):
        height = 0.50 if index == 2 else 0.34
        cone(collection, f"Champion crown crystal {index + 1}",
             (x, 0.02, 2.88 + height / 2), 0.07, 0.0, height,
             mats["glow"], vertices=5)
    sword(collection, "Champion left sword", (-0.88, -0.24, 1.02), mats,
          tilt=0.50, length=1.82, glow=True, side=-1)
    sword(collection, "Champion right sword", (0.88, -0.22, 1.08), mats,
          tilt=0.38, length=1.82, glow=True, side=1)
    # Orbes de magia entre as espadas e o corpo.
    for side in (-1, 1):
        ico(collection, f"Champion magic orb {side}", (side * 0.52, -0.52, 1.62),
            0.21, mats["glow"], scale=(0.85, 0.85, 1.3), rotation=(0.3, side * 0.4, 0))
        torus(collection, f"Champion magic ring {side}", (side * 0.52, -0.54, 1.62),
              0.33, 0.028, mats["accent"], rotation=(math.radians(72), side * 0.35, 0))
    floating_crystals(collection, mats, count=9, radius=1.28, height=1.95)
    # Halo de magia atras da cabeca + ombreiras de cristal maiores.
    torus(collection, "Champion magic halo", (0, 0.18, 2.48), 0.58, 0.035, mats["glow"], rotation=(math.radians(90), 0, 0))
    for side in (-1, 1):
        cone(collection, f"Champion shoulder crystal {side}", (side * 0.78, -0.05, 2.28), 0.16, 0.0, 0.55, mats["glow"], rotation=(0, side * 0.35, 0), vertices=5)


def build_knight(collection):
    mats = materials_for("cavaleiro")
    cape(collection, mats, width=0.95, length=1.45)
    body(collection, mats, bulky=1.05)
    helmet(collection, mats)
    shield(collection, mats)
    torus(collection, "Knight shield trim", (-0.82, -0.38, 1.38), 0.34, 0.035, mats["gold"], rotation=(math.radians(90), 0, 0), scale=(1, 1.35, 1))
    sword(collection, "Knight sword", (0.76, -0.22, 1.08), mats,
          tilt=0.35, length=1.28, glow=False)


def build_mage(collection):
    mats = materials_for("mago")
    cape(collection, mats, width=1.0, length=1.7)
    body(collection, mats, bulky=0.92, robe=True)
    hood_and_face(collection, mats, hood_material=mats["cloth"])
    staff(collection, mats)
    for index in range(5):
        ico(collection, f"Mage robe ice trim {index + 1}", (-0.44 + index * 0.22, -0.48, 0.42), 0.09, mats["glow"], scale=(0.7, 0.7, 1.5), rotation=(0.2, 0, index * 0.4))
    ico(collection, "Mage hand ice orb", (-0.72, -0.42, 1.12), 0.17,
        mats["glow"], scale=(0.85, 0.85, 1.25), rotation=(0.3, -0.3, 0.2))
    floating_crystals(collection, mats, count=5, radius=0.92, height=1.85)


def build_archer(collection):
    mats = materials_for("arqueiro")
    cape(collection, mats, width=0.9, length=1.5)
    body(collection, mats, bulky=0.9)
    hood_and_face(collection, mats, hood_material=mats["cloth"], eyes=False)
    bow_and_arrow(collection, mats)
    cone(collection, "Archer hood feather", (0.28, 0.05, 2.78), 0.09, 0.0, 0.48, mats["glow"], rotation=(0.25, -0.45, 0), vertices=5, scale=(0.45, 1, 1))
    cube(collection, "Archer chest strap", (0, -0.30, 1.70), (0.72, 0.04, 0.14), mats["secondary"], rotation=(0, 0, -0.55), bevel=0.015)
    # Aljava nas costas, visivel pela lateral.
    cylinder(collection, "Archer quiver", (0.42, 0.34, 1.72), 0.16, 0.82,
             mats["secondary"], rotation=(0.25, -0.35, 0), vertices=8)
    for index in range(3):
        cylinder(collection, f"Quiver arrow {index + 1}",
                 (0.34 + index * 0.09, 0.38, 2.22), 0.018, 0.42,
                 mats["metal"], rotation=(0.25, -0.35, 0), vertices=6)
        cone(collection, f"Quiver fletching {index + 1}",
             (0.30 + index * 0.09, 0.43, 2.43), 0.07, 0.01, 0.16,
             mats["primary"], rotation=(0.25, -0.35, 0), vertices=4)


def build_berserker(collection):
    mats = materials_for("berserker")
    body(collection, mats, bulky=1.22, bare_chest=True)
    horns(collection, mats)
    for side in (-1, 1):
        cone(collection, f"Berserker shoulder spike {side}", (side * 0.82, 0, 2.24), 0.15, 0.0, 0.52, mats["accent"], rotation=(0, side * 0.4, 0), vertices=5)
    cube(collection, "Berserker chest strap", (0, -0.31, 1.72), (0.95, 0.04, 0.16), mats["dark"], rotation=(0, 0, 0.5), bevel=0.015)
    axe(collection, "Berserker left axe", (-0.88, -0.24, 1.02), mats, side=-1)
    axe(collection, "Berserker right axe", (0.88, -0.22, 1.08), mats, side=1)
    # Cicatrizes/placas de batalha e brasas flutuantes.
    for index, location in enumerate(((-0.22, -0.30, 1.82), (0.18, -0.31, 1.58))):
        cube(collection, f"Battle scar plate {index + 1}", location,
             (0.28, 0.035, 0.07), mats["glow"], rotation=(0, 0, -0.45),
             bevel=0.01)
    floating_crystals(collection, mats, count=5, radius=1.05, height=1.75)


BUILDERS = [
    ("Campeao Midnight Purple", "campeao-midnight-purple", build_champion),
    ("Cavaleiro Azul", "cavaleiro-azul", build_knight),
    ("Mago Gelo", "mago-gelo", build_mage),
    ("Arqueiro Verde", "arqueiro-verde", build_archer),
    ("Berserker Vermelho", "berserker-vermelho", build_berserker),
]


# ---------------------------------------------------------------------------
# Cena, camera, luzes e render
# ---------------------------------------------------------------------------

def clear_scene():
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete()
    for collection in list(bpy.data.collections):
        bpy.data.collections.remove(collection)


def look_at(obj, target):
    direction = Vector(target) - obj.location
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def setup_scene():
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE" if hasattr(scene, "eevee") else "BLENDER_EEVEE"
    scene.render.resolution_x = 900
    scene.render.resolution_y = 1100
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.render.image_settings.compression = 15
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = 0.15
    scene.view_settings.gamma = 1.0

    if scene.world is None:
        scene.world = bpy.data.worlds.new("Batalha de Commits World")
    scene.world.use_nodes = True
    background = scene.world.node_tree.nodes.get("Background")
    if background:
        background.inputs[0].default_value = srgb("#090514")
        background.inputs[1].default_value = 0.35

    camera_data = bpy.data.cameras.new("Character Camera")
    camera = bpy.data.objects.new("Character Camera", camera_data)
    scene.collection.objects.link(camera)
    camera.location = (0, -7.4, 2.05)
    camera_data.lens = 58
    look_at(camera, (0, 0, 1.48))
    scene.camera = camera

    # Luz principal quente, preenchimento frio e recorte roxo atras.
    lights = [
        ("Key Light", "AREA", (-3.2, -4.2, 5.2), 950, "#FFF1D6", 4.5),
        ("Fill Light", "AREA", (3.4, -3.6, 3.2), 420, "#BFD7FF", 4.0),
        ("Rim Light", "AREA", (0, 3.8, 4.8), 780, "#A855F7", 4.5),
    ]
    for name, light_type, location, energy, color, size in lights:
        light_data = bpy.data.lights.new(name, light_type)
        light_data.energy = energy
        light_data.color = srgb(color)[:3]
        light_data.shape = "DISK"
        light_data.size = size
        light = bpy.data.objects.new(name, light_data)
        scene.collection.objects.link(light)
        light.location = location
        look_at(light, (0, 0, 1.45))

    # Base circular discreta; transparente no PNG, mas ancora sombra/contato.
    base_collection = bpy.data.collections.new("Base e luzes")
    scene.collection.children.link(base_collection)
    base_material = make_material("display-base", "#1E1B2E", 0.35, 0.42)
    cylinder(base_collection, "Display base", (0, 0, 0.02), 1.18, 0.08,
             base_material, vertices=24)
    torus(base_collection, "Display base glow ring", (0, 0, 0.075), 1.08, 0.025,
          make_material("display-base-glow", "#7C3AED", 0.0, 0.3, 1.8))
    return base_collection


def output_directory():
    try:
        script_dir = r"C:\batalha-de-commits\blender"
    except NameError:
        script_dir = os.getcwd()
    directory = os.path.join(script_dir, "renders-refinado")
    os.makedirs(directory, exist_ok=True)
    return directory


def main():
    clear_scene()
    setup_scene()

    collections = []
    for display_name, file_slug, builder in BUILDERS:
        collection = bpy.data.collections.new(display_name)
        bpy.context.scene.collection.children.link(collection)
        builder(collection)
        # Campeao visivelmente maior/imponente; classes em escala normal.
        scale = 1.18 if file_slug == "campeao-midnight-purple" else 0.97
        for obj in collection.objects:
            obj.location = (obj.location.x * scale, obj.location.y * scale, obj.location.z * scale)
            obj.scale = (obj.scale.x * scale, obj.scale.y * scale, obj.scale.z * scale)
        collections.append((display_name, file_slug, collection))

    directory = output_directory()
    for display_name, file_slug, active_collection in collections:
        for _, _, collection in collections:
            collection.hide_render = collection is not active_collection
        bpy.context.scene.render.filepath = os.path.join(directory, f"{file_slug}.png")
        print(f"Renderizando {display_name}: {bpy.context.scene.render.filepath}")
        bpy.ops.render.render(write_still=True)

    # Deixa todos visiveis ao terminar, facilitando inspecao no arquivo .blend.
    for _, _, collection in collections:
        collection.hide_render = False
    print(f"Concluido: {len(collections)} PNGs transparentes em {directory}")


if __name__ == "__main__":
    main()
