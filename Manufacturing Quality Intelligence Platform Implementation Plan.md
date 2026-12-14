# Manufacturing Quality Intelligence Platform: Implementation Plan

Dec 14, 2026 · @M. Rafay

This is a portfolio demo: upload a steel surface image, detect the defect, suggest pass or rework, let a person confirm, and report repeat defects. It uses the public NEU-DET dataset, so no photos or manual labelling are needed. Plan on roughly 3 to 4 weeks part-time.

## Phase 1: Prepare the data (day 1)

1. Create a project folder `quality-platform` with subfolders `ml`, `backend` and `frontend`.
2. Install Python, then run `pip install ultralytics`.
3. Search for NEU-DET on Kaggle, check its usage terms, and download it.
4. Unzip it into `ml/NEU-DET`.
5. Save the script below as `ml/prepare.py`.
6. Inside `ml`, run `python prepare.py`.
7. Create `ml/data.yaml` with the second block below.

```python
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
```

```yaml
path: dataset
train: images/train
val: images/val
test: images/test
names: [crazing, inclusion, patches, pitted_surface, rolled-in_scale, scratches]
```

**Done when:** `dataset` holds train, val and test images with matching label files.

## Phase 2: Train the model (days 2–4)

1. Zip the `ml` folder and upload it to Google Drive.
2. Open Google Colab and select a GPU runtime.
3. Mount Drive, unzip the folder, move into `ml`, and run `pip install ultralytics`.
4. Train: `yolo detect train data=data.yaml model=yolo11n.pt epochs=100 imgsz=640`
5. Read precision, recall and mAP for each class in the output.
6. Test once: `yolo detect val model=runs/detect/train/weights/best.pt data=data.yaml split=test`
7. Download `best.pt` into `backend`.

**Done when:** you have `best.pt` and have written down the test scores.

## Phase 3: Build the backend (week 2)

1. In `backend`, install `fastapi uvicorn python-multipart ultralytics sqlalchemy psycopg2-binary`.
2. Install PostgreSQL and create a database.
3. Make an `inspections` table: id, image path, section, defects, suggestion, final decision, date.
4. Load `best.pt` once when the server starts.
5. Build `POST /inspections`: save the image, run the model, apply the rules, store the result.
6. Add rules: confidence 0.5 or higher means rework, 0.25 to 0.5 means review, no detection means pass.
7. Build `PATCH /inspections/{id}` for the human decision.
8. Build `GET /inspections` and `GET /stats`.
9. Try every endpoint at `/docs`.

**Done when:** uploading a test image returns defects and saves a record.

## Phase 4: Build the screens (week 3)

1. In `frontend`, run `npx create-next-app@latest .`
2. Build the upload page with an image picker and a section dropdown.
3. Allow the frontend's address in FastAPI's CORS settings.
4. Build the review page: show the image and draw the boxes over it.
5. Add Approve and Rework buttons that save the decision.
6. Build the history page listing past inspections.
7. Build the dashboard: defects by type, section and date.

**Done when:** you can upload, review and see the result on the dashboard.

## Phase 5: Add the report agent (first half of week 4)

1. Get an API key for an LLM and keep it in a `.env` file.
2. Install `langgraph` and the client library for your LLM.
3. Write a function that returns this week's defect counts from the database.
4. Make a graph with three steps: fetch counts, find repeat defects, write the report.
5. Tell the model to use only the numbers it is given.
6. Add `POST /report` and a Generate report button.

**Done when:** the report's numbers match the dashboard.

## Phase 6: Publish it (second half of week 4)

1. Add sample inspection records and label them as sample data.
2. Push the code to GitHub, leaving out `.env` and the dataset.
3. Deploy the frontend, backend and database. Check that your host has enough memory for the model.
4. Record a 1 to 2 minute demo video.
5. Write the README: problem, solution, architecture, test scores and limits.
6. Add it to the company portfolio as a demo project.

**Done when:** someone else can watch the demo and understand it.

## Limits to state

- The model knows only six steel defect types from close-up grayscale images.
- NEU-DET's images all contain defects, so false alarms on clean steel are untested.
- Ultralytics YOLO is AGPL unless a commercial licence is bought. Check dataset terms too.
