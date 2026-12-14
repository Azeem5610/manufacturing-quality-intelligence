import random, shutil, xml.etree.ElementTree as ET
from pathlib import Path

SRC, OUT = Path("NEU-DET"), Path("dataset")
CLASSES = ["crazing", "inclusion", "patches", "pitted_surface", "rolled-in_scale", "scratches"]
images = {p.stem: p for p in SRC.rglob("*") if p.suffix.lower() in (".jpg", ".bmp", ".png")}

groups = {}
for xml in sorted(SRC.rglob("*.xml")):
    groups.setdefault(xml.stem.rsplit("_", 1)[0], []).append(xml)

random.seed(42)
for files in groups.values():
    random.shuffle(files)
    n = len(files)
    for i, xml in enumerate(files):
        split = "train" if i < n * 0.7 else "val" if i < n * 0.85 else "test"
        root = ET.parse(xml).getroot()
        img = images[xml.stem]
        w = float(root.find("size/width").text)
        h = float(root.find("size/height").text)
        lines = []
        for obj in root.findall("object"):
            c = CLASSES.index(obj.find("name").text.strip())
            x1, y1, x2, y2 = (float(obj.find("bndbox/" + k).text) for k in ("xmin", "ymin", "xmax", "ymax"))
            lines.append(f"{c} {(x1+x2)/2/w} {(y1+y2)/2/h} {(x2-x1)/w} {(y2-y1)/h}")
        for kind in ("images", "labels"):
            (OUT / kind / split).mkdir(parents=True, exist_ok=True)
        shutil.copy(img, OUT / "images" / split / img.name)
        (OUT / "labels" / split / (xml.stem + ".txt")).write_text("\n".join(lines))