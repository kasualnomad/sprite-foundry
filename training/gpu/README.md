# A 500-sprite DirectML benchmark

Measure one epoch of 32×32 LoRA fine-tuning on an AMD GPU in Windows. This research path targets the attention layers inside the transformer. The desktop app and CLI keep using the original weights.

## Run again on a prepared machine

Run from the checkout root in PowerShell. Each invocation starts from the base model and writes a new directory under `training/gpu.local/runs/`. The first command uses the local environment created during preparation.

```powershell
$python = '.\training\gpu.local\venv\Scripts\python.exe'
& $python -B training/gpu/bench.py
```

The default target is `AMD Radeon RX 7900 XT`. On a different computer, specify the adapter by its exact DirectML name with `--device`. A missing or ambiguous GPU name stops the benchmark. The main PyTorch wheel can show a CPU version suffix. The device name, DirectML index and GPU gradient checks identify the actual execution device. Watch stderr for any operator fallback warnings.

The default configuration uses one sprite per forward pass and accumulates four gradients before each optimizer step. The model fences the DirectML command queue every six transformer blocks and after each backward pass. The AdamW implementation uses GPU arithmetic supported by DirectML. Stock AdamW can fall back to the CPU for a moving-average operation. Use the default configuration for this benchmark.

## Prepare another checkout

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

## What gets measured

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
