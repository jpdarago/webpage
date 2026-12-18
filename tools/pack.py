"""Pack the gi and barbell meshes as lazy, file:// compatible scripts. Requires ImageMagick."""
import base64
import json
from pathlib import Path
import struct
import subprocess

root = Path(__file__).resolve().parents[1]
assets = root / "tools/.fal"


def encode(data):
    return base64.b64encode(data).decode("ascii")


def pack(name):
    glb = (assets / f"{name}.glb").read_bytes()
    end = 20 + struct.unpack_from("<I", glb, 12)[0]
    model = json.loads(glb[20:end])

    def view(index):
        info = model["bufferViews"][index]
        start = end + 8 + info.get("byteOffset", 0)
        return glb[start:start + info["byteLength"]]

    mesh = model["meshes"][0]["primitives"][0]
    fields = {**mesh["attributes"], "indices": mesh["indices"]}
    payload = {}
    for field, index in fields.items():
        accessor = model["accessors"][index]
        data = view(accessor["bufferView"])
        if field == "indices":
            assert accessor["componentType"] == 5125
            values = [i for i, in struct.iter_unpack("<I", data)]
            fmt = "H"
        else:
            assert accessor["componentType"] == 5126
            values = [round(v * 32767) for v, in struct.iter_unpack("<f", data)]
            fmt = "h"
        payload[field] = encode(struct.pack(f"<{len(values)}{fmt}", *values))

    texture = view(model["images"][0]["bufferView"])
    payload["texture"] = encode(subprocess.check_output(
        ["magick", "-", "-resize", "1024x1024>", "-quality", "88", "webp:-"], input=texture))
    (root / f"{name}.mesh.js").write_text(f'loadInterest("{name}",{json.dumps(payload)});\n')
    subprocess.run(["magick", assets / f"{name}.png", root / f"{name}.webp"], check=True)


for item in ("bjj", "lifting"):
    pack(item)
