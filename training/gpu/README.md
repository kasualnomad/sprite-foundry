# Local DirectML training on Windows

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

### Validation and automatic cleanup

A successful job saves the following files.

| File | Purpose |
| --- | --- |
| `epoch-1.safetensors` | Adapter weights for the research transformer |
| `run.json`, `replay.json`, `validation.json` | Timings, prediction error, fresh-process verification and hashes |
| `comparison.png`, `prompts.json`, two RGBA files | Ten fixed-seed examples, two per role. Original above, adapter below |
| `source.json`, `source-*.md`, `workload.json`, `inputs.json` | Source, artist credits, layer choices, splits, preparation hashes |
| `cleanup.json` | Files removed and bytes reclaimed, or a record of the opt-out |

Cleanup requires a complete epoch, lower validation mean squared error than the base model, a repeat evaluation within 0.000001 on all 500 held-out examples, an intact checkpoint and ten nonempty comparison pairs. Improving this metric alone does not establish a visual improvement.

After the training and preview processes exit, the launcher checks every cache file against the recorded input hashes. Only that run's verified archive, pixel array, caption features, caption metadata and reference prediction can be removed. The original installation, other runs and unrecognized files are outside cleanup. An interrupted training run or failed check leaves the inputs available for diagnosis.

Rebuild the finished comparison after cleanup with `node training/gpu/preview.js training/gpu.local/runs/RUN` using the saved RGBA files. Rerunning training creates a fresh folder and regenerates the data from the pinned archive. Run `& $python -B training/gpu/test_train.py` for offline cleanup and split tests.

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
