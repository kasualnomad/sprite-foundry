# Local DirectML training on Windows

## Guide a character pose

This is an opt-in headless workflow for Windows DirectML. It uses a [validated pose run](#pose-and-framing-experiment) at 25% adapter strength by default. After setup it runs locally, even after the training cache has been cleaned. The desktop app, MCP tools and regular CLI still use their existing models.

Run from the checkout root in PowerShell. The last command opens a 32×32 transparent PNG. An agent can read the same JSON to get the output paths.

```powershell
$python = '.\training\gpu.local\venv\Scripts\python.exe'
$poses = 'training/gpu.local/runs/POSE_RUN'
$prompt = 'pixel art RPG character, red scout running left, side view'
$art = & $python -B training/gpu/guided.py $poses --prompt $prompt --pose run-left --role scout --coat red --seed 309 | ConvertFrom-Json
Invoke-Item $art.sprite
```

The [pixel layouts](rig.py) combine a head, torso, arms, feet and role-specific details on a shared baseline. Choose a pose explicitly. The prompt describes the desired rendering. For example, a back view has a backpack and the back of the head drawn into the layout.

| Setting | Choices |
| --- | --- |
| `--pose` | `stand`, `wave`, `back`, `jump`, `walk-left`, `walk-right`, `run-left`, `run-right`, `crouch-left`, `crouch-right` |
| `--role` | `scout`, `knight`, `healer`, `wizard`, `noble` |
| `--coat`, `--accent`, `--hair` | `teal`, `green`, `blue`, `red`, `purple`, `gold`, `white`, `silver`, `brown`, `black`, `pink` |
| `--skin` | Palette index from 0 through 3 |
| `--strength` | LoRA scale from 0 through 1. Independent of the pose constraints |

### Export a pose sheet

```powershell
$pack = & $python -B training/gpu/guided.py $poses --prompt 'pixel art RPG character, forest scout with a green hood and red scarf' --sheet --role scout --coat green --accent red --seed 145 | ConvertFrom-Json
Invoke-Item $pack.sheet
```

Use `--sheet` in place of `--pose` to render ten still poses of one character with the same prompt and seed. This loads the model once. Import the transparent 320×32 strip as ten 32×32 cells, or take the individual PNGs from `frames/`. Read the pose names and pixel rectangles from `recipe.json` in sheet order. Standing feet land on row 29 counting from zero. The jump leaves three extra pixels below the feet. A walk or run animation needs additional in-between drawings. Check clothing and shading across frames before using them together.

### Use your own drawing

Edit a copy of `$art.guide` in a pixel editor or supply your own single-frame 32×32 PNG. Keep the background transparent. Each call saves a fresh folder, including the normalized guide, the raw result before finishing, the sprite and a JSON recipe with seed, prompt, model hashes and mask measurements.

```powershell
& $python -B training/gpu/guided.py $poses --prompt $prompt --layout $art.guide --seed 309
& $python -B training/gpu/guided.py $poses --prompt $prompt --silhouette $art.guide --seed 309
```

- `--layout` uses the outline and color blocks. Mark eyes or other landmarks with dark ink (all three channels at most 48). This works well when direction must be unambiguous.
- `--silhouette` discards foreground color, including eyes and costume details. It also accepts a grayscale mask with white as foreground. A symmetric silhouette can fit multiple views.
- Alpha or mask values of 128 and above count as foreground. Include at least one foreground and one background pixel. Holes, detached parts and placement survive export. Built-in layouts leave two clear pixels on each side. A custom guide controls its own margins.

### Compare pose guidance

```powershell
& $python -B training/gpu/guide_sweep.py $poses
$review = 'training/gpu.local/runs/GUIDANCE_RUN'
& $python -B training/gpu/guide_review.py $review
Invoke-Item "$review/review.html"
```

The [sweep](guide_sweep.py) reuses the ten [pose prompts](review.json) and tests each original seed plus offsets of 10,000 and 20,000. Each set compares text, silhouette and color layout with the same initial noise, caption, adapter and 24 steps. Switch seed sets in the offline viewer to keep the selected character in view. Save any input or result as a native PNG. The folder also contains per-seed sheets, `consistency.png`, raw samples and `scores.json`.

[Guidance](guide.py) acts during sampling without a new training pass. Before steps 2 through 24 it puts alpha and background on the path between the fixed initial noise and the requested mask. The layout mode also pulls foreground colors toward the drawing, easing that constraint as sampling progresses and holding dark ink more tightly. The final model update runs freely. The exported PNG pins the mask, smooths noise inside same-color layout regions and applies the editor's palette and lighting pass.

Raw overlap measures intersection over union of the thresholded final prediction and requested silhouette **before** export. This tests spatial control. It cannot measure whether a face points in the right direction or how good the art looks.

#### Results and limitations

Across 90 local renders the average raw mask overlap was 62.5% for text alone and 100% for both guided methods. Both guided methods preserved all 30 target outlines before export. The drawings supply those shapes throughout sampling. In a visual review of the six requests for a back view, text and outline alone produced no convincing rear views. All six color-guided sprites showed the character's back. The left-facing walk and run also became recognizable with the colored layout.

The presets strongly determine anatomy, proportions and accessories. Variation across seeds is mostly shading. Some features look flat or noisy, especially hair and helmets. This is a small, unblinded test with hand-authored layouts for the same prompts used in development. It shows a way to control placement and direction. The visual quality and consistency across poses still need work. The released generator remains unchanged.

## Pose and framing experiment

Both recipes start from the same frozen transformer, train for one pass on 5,000 sprites and hold out 500. Use the environment and base transformer in [preparation](#prepare-another-checkout). From the repository root, run the following in PowerShell.

```powershell
$python = '.\training\gpu.local\venv\Scripts\python.exe'
& $python -B training/gpu/train.py --poses
```

The [drawing code](poses.py) draws each part at integer coordinates. It changes the face, body orientation, feet, hands and accessories for standing, waving, facing away, jumping, walking, running and crouching. The last three use mirrored left and right profiles. Each role has 100 training sprites and ten validation sprites per pose. A combination of role, headgear, coat color and scarf color belongs to one split. Captions and silhouettes must be unique. Figures that exceed a 28×28 area are rejected. The remaining drawings are centered inside 32×32 at native resolution. This recipe uses no external artwork.

### Compare strengths

For one validated run, use `compare.py` with `--strength` from zero to one. The adapter delta is multiplied once by that factor during inference. A value of 0.25 uses a quarter of the learned update. The checkpoint stays unchanged.

```powershell
$poses = 'training/gpu.local/runs/POSE_RUN'
& $python -B training/gpu/compare.py $poses --strength 0.25 --seed 317 --prompt 'cute forest fox wearing a blue scarf'
```

For a matched review, point `$prior` to the previous front-facing run and replace the directory placeholders with paths printed by each command.

```powershell
$prior = 'training/gpu.local/runs/PRIOR_RUN'
& $python -B training/gpu/sweep.py $prior
$control = 'training/gpu.local/runs/PRIOR_REVIEW'
& $python -B training/gpu/sweep.py $poses --control $control
$review = 'training/gpu.local/runs/POSE_REVIEW'
& $python -B training/gpu/review.py $review --previous $control
```

Open `review.html` locally to compare prompts, toggle a two-pixel guide and download native transparent PNGs. Each review also includes three labeled sheets and `scores.json`. For a single adapter omit `--control` and `--previous`. The [fixed cases](review.json) include ten earlier outfits, eight controls and ten pose requests. Each uses the same noise seed and 24 steps across strengths. With two adapters the review compares nine variants per prompt, sharing one base prediction.

Metrics come from finished alpha masks, before enlargement. The smallest clear gap on any side measures framing. An edge touch means at least one opaque pixel on the outermost row or column. Detached pixels lie outside the largest eight-connected component. Some accessories are separate by design. Evaluate the intended pose, face and clothing against the prompt by eye. Changing artwork, margin and pose distribution together limits conclusions about any single cause. Validation errors are comparable only within one dataset.

Run offline training checks with `& $python -B -m unittest discover -s training/gpu`.

### Results on 28 prompts

Each prompt used one fixed seed. The table counts sprites. Prior denotes the front-facing adapter. Pose denotes the new set of ten poses and directions.

| Model | Touches edge | At least 2 px clear | Detached parts |
| --- | ---: | ---: | ---: |
| Base | 1 | 24 | 0 |
| Prior 25% | 1 | 24 | 0 |
| Prior 50% | 2 | 20 | 1 |
| Prior 75% | 6 | 15 | 2 |
| Prior 100% | 8 | 13 | 3 |
| Pose 25% | 1 | 24 | 0 |
| Pose 50% | 0 | 24 | 1 |
| Pose 75% | 0 | 24 | 1 |
| Pose 100% | 0 | 25 | 0 |

The new adapter at full strength gave the clearest borders. At 25% it retained more of the original character and prop detail in my review. At 50% the elf wizard cleared the edge, but the running wizard had a disconnected patch. Both back-view prompts still produced front or three-quarter views, and some characters asked to move left faced right. The [guided comparison](#compare-pose-guidance) follows up on these misses.

## Train 5000 characters

Run this command in PowerShell from the repository root. For a fresh checkout, follow steps 1 and 2 in [preparation](#prepare-another-checkout) and install only the pinned base transformer from the table. The character run downloads its own CC0 artwork. It does not use the synthetic benchmark shards.

```powershell
$python = '.\training\gpu.local\venv\Scripts\python.exe'
& $python -B training/gpu/train.py
```

The default target is an AMD Radeon RX 7900 XT. Change it with `--device "exact adapter name"`. Allow about 5 GiB of temporary disk on a prepared machine. A new folder under `training/gpu.local/runs/characters-*` contains the entire job. The script fits one epoch with 1,250 updates and keeps the installed model unchanged. To retain the temporary inputs too, pass `--keep-cache`.

### Dataset and evaluation

The [source release](https://github.com/crawl/tiles/tree/a6ea1655db5c044829d9eea19a232fa6fcac87b0) collects CC0 artwork by the [Dungeon Crawl Stone Soup tile artists](https://github.com/crawl/tiles/blob/a6ea1655db5c044829d9eea19a232fa6fcac87b0/ARTISTS.md). The loader verifies the ZIP checksum, uses selected player layers from November 2015 and excludes names on the archive's unknown-license list. It combines clothing and accessories at native resolution, increases eye contrast under headgear and builds captions from the chosen layers. Source notes and a record of the layers for each sprite stay with the run.

The sprites show one front-facing stance. Each of five roles contributes 1,000 training and 100 validation outfits. Captions and alpha masks are unique. Each head and torso layer pairing belongs to just one split. Individual components recur across splits. This measures how the model combines familiar parts in this style. Generalization to other poses, styles or animation needs separate testing.

In the first full run, held-out prediction error fell from 0.278434 to 0.203566. Seven of ten adapted examples reached the edge of the canvas. All ten originals had a margin. A separate side-view prompt also produced a more frontal character with the adapter. The adapter remains experimental.

## Validation and automatic cleanup

A successful job saves the following files.

| File | Purpose |
| --- | --- |
| `epoch-1.safetensors` | Adapter weights for the research transformer |
| `run.json`, `replay.json`, `validation.json` | Timings, prediction error, fresh-process verification and hashes |
| `comparison.png`, `prompts.json`, two RGBA files | Ten fixed-seed examples, two per role. Original above, adapter below |
| `source.json`, `source-*.md`, `workload.json`, `inputs.json` | Generator or source, artist credits when applicable, splits and input hashes |
| `cleanup.json` | Files removed and bytes reclaimed, or a record of the opt-out |

Cleanup requires a complete epoch, lower validation mean squared error than the base model, a repeat evaluation within 0.000001 on all 500 held-out examples, an intact checkpoint and ten nonempty comparison pairs. Improving this metric alone does not establish a visual improvement.

After the training and preview processes exit, the launcher checks every cache file against the recorded input hashes. Only that run's verified archive (if downloaded), pixel array, caption features, caption metadata and reference prediction can be removed. The original installation, other runs and unrecognized files are outside cleanup. An interrupted training run or failed check leaves the inputs available for diagnosis.

Rebuild the finished comparison after cleanup with `node training/gpu/preview.js training/gpu.local/runs/RUN` using the saved RGBA files. Rerunning training creates a fresh folder and regenerates the data from the drawing code or pinned archive. Run `& $python -B training/gpu/test_train.py` for offline cleanup and split tests.

### Review fresh prompts after cleanup

Pass the folder for a validated character run and up to ten new prompts. This loads the adapter separately from the editor and encodes only those captions in memory. Each call writes a new comparison folder with the prompt list, seeds, raw RGBA outputs and an enlarged sheet. Change `--seed` to test another sequence.

```powershell
$run = 'training/gpu.local/runs/RUN'
& $python -B training/gpu/compare.py $run --seed 317 --prompt 'A forest fox wearing a blue scarf' --prompt 'An elf healer in a green coat'
```

## 500-sprite benchmark

Measure one epoch of 32×32 LoRA fine-tuning on an AMD GPU in Windows. This research path targets the attention layers inside the transformer. The desktop app and CLI keep using the original weights.

### Run again on a prepared machine

Run from the checkout root in PowerShell. Each invocation starts from the base model and writes a new directory under `training/gpu.local/runs/`. The first command uses the local environment created during preparation.

```powershell
$python = '.\training\gpu.local\venv\Scripts\python.exe'
& $python -B training/gpu/bench.py
```

The default target is `AMD Radeon RX 7900 XT`. On a different computer, specify the adapter by its exact DirectML name with `--device`. A missing or ambiguous GPU name stops the benchmark. The main PyTorch wheel can show a CPU version suffix. The device name, DirectML index and GPU gradient checks identify the actual execution device. Watch stderr for any operator fallback warnings.

The default configuration uses one sprite per forward pass and accumulates four gradients before each optimizer step. The model fences the DirectML command queue every six transformer blocks and after each backward pass. The AdamW implementation uses GPU arithmetic supported by DirectML. Stock AdamW can fall back to the CPU for a moving-average operation. Use the default configuration for this benchmark.

### Prepare another checkout

1. Install the project's Node dependencies and optional large model as described in the [setup guide](../../docs/guide.md#local-setup). Use Node 24 or later. The benchmark uses the existing text encoder on CPU.
2. With 64-bit Python 3.11 on Windows, create a virtual environment under `training/gpu.local/venv`. Use its Python executable to run `-m pip install -r training/gpu/requirements.txt`. [Microsoft's DirectML notes](https://learn.microsoft.com/en-us/windows/ai/directml/pytorch-windows) cover GPU requirements.
3. Save the following pinned inputs in `training/gpu.local`. Keep the license and model information with the files. The Python scripts verify SHA-256 for both Parquet files and the transformer. Only tensor data is read from the downloaded model.

| Local filename | Source |
| --- | --- |
| `base.safetensors` | [LiliPixel V1 transformer](https://huggingface.co/Pinkstack/LiliPixel-V1-190M/resolve/b0a3cfa5db62396fe1537d4a48f02a00fee1f68a/transformer/diffusion_pytorch_model.safetensors) · [Model card and license](https://huggingface.co/Pinkstack/LiliPixel-V1-190M) |
| `train.parquet` | [Pixelart-172k training shard 0](https://huggingface.co/datasets/azygod/pixelart-172k/resolve/69157ce36974a3afcaf2465531cfab4c2a0e36bb/data/train-00000-of-00004.parquet) |
| `val.parquet` | [Pixelart-172k validation shard](https://huggingface.co/datasets/azygod/pixelart-172k/resolve/69157ce36974a3afcaf2465531cfab4c2a0e36bb/data/val-00000-of-00001.parquet) |
| `dataset-LICENSE` | [Dataset MIT notice](https://huggingface.co/datasets/azygod/pixelart-172k/resolve/69157ce36974a3afcaf2465531cfab4c2a0e36bb/LICENSE) · Copyright 2026 azyg0s |

Prepare the inputs once, then run the benchmark. The CPU selection below affects the ONNX reference step only. PyTorch selects the discrete GPU separately.

```powershell
$python = '.\training\gpu.local\venv\Scripts\python.exe'
& $python -B training/gpu/prepare.py
$env:FOUNDRY_DEVICE = 'cpu'
node training/gpu/encode.js
& $python -B training/gpu/bench.py
```

### What gets measured

The [dataset](https://huggingface.co/datasets/azygod/pixelart-172k) contains synthetic sprites and may overlap pretraining. The deterministic sample spans ten categories with 50 training and five validation examples in each. The splits exclude shared sheets, duplicate images, duplicate captions and identical alpha masks. Use these results to assess resource needs. The validation set is too small to establish general art quality.

The script checks a fixed ONNX prediction against PyTorch before training. It freezes the 191M-parameter transformer and trains rank-four updates to the QKV and output projections of blocks 20 through 23. Each epoch makes 125 AdamW updates to 73,728 parameters. Training uses a velocity loss, logit-normal timesteps and 10% caption dropout. Evaluation reuses the same noise and timesteps before and after fitting.

Read `run.json` for timing, loss, process memory and checkpoint hashes. Epoch timing includes transfers and GPU synchronization. Total elapsed time includes model loading, the reference check, validation and the checkpoint round trip. Caption preparation is timed separately. DirectML allocation samples in the JSON and Windows process memory counters measure different things. For a comparable dedicated-memory estimate, sample the Windows GPU Process Memory counter for the reported PID throughout the run.

Each `epoch-N.safetensors` file stores adapter parameters only. To render a matched before-and-after sheet for the latest checkpoint, replace `RUN` with the directory printed by the benchmark.

```powershell
$run = 'training/gpu.local/runs/RUN'
& $python -B training/gpu/preview.py $run
node training/gpu/preview.js $run
```

The top row of `comparison.png` is the original model. The bottom row uses the adapter. Every tenth validation prompt gets a fixed seed and 24 sampling steps. Both rows go through the editor's normal finishing pass.
