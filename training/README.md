# Foundry Pixel · local training pilot

Can a small change to the 32×32 output weights make generated inventory art more usable? This experiment fits 1,544 parameters on a frozen, locally installed [LiliPixel V1](https://huggingface.co/Pinkstack/LiliPixel-V1-190M) transformer. Only the source experiment can load its adapters. Running Sprite Foundry normally uses the original weights.

Use [pose guidance](gpu/README.md#guide-a-character-pose) to generate a transparent 32×32 character from a pose preset, an artist's color layout or a silhouette. The Windows research command prints JSON paths for headless use.

The [pose and framing experiment](gpu/README.md#pose-and-framing-experiment) tests ten poses and four adapter strengths. Its offline viewer lets you inspect each prompt and save the 32×32 results.

Use the [5,000-character training guide](gpu/README.md#train-5000-characters) to fit an adapter, validate it and release the space used by its input cache.

The [500-sprite Windows GPU benchmark](gpu/README.md) measures training time and memory use when adapting four attention blocks. The findings below cover the earlier output-layer pilot.

## Pilot findings

The released model stays in place. A smaller prediction error did not reliably translate to more usable art.

| Run | Chosen epoch | Base error | Adapted error | Blind picks for adapter |
| --- | ---: | ---: | ---: | ---: |
| Full projection | 5 | 0.2991 | 0.1846 | 2 / 10 |
| Late color only | 11 | 0.3888 | 0.3283 | 0 / 10 |
| Single caption branch | 5 | 0.1301 | 0.1251 | 10 / 30 |

These are one AI reviewer's choices with the labels hidden. The last experiment won 6, 2 and 2 of ten pairs across three seed sets for the same prompts. The rabbit was preferred across all three seeds, but the sleeping pose was unreliable. The original consistently did better on the kitten, beetle, cactus and duckling. The trial is small and has no independent human scores. The next experiment should investigate how the model learns shapes and text conditioning, with an independent artist review before changing defaults.

## Reproduce the experiment

Run these commands from the repository root with Node.js 24 or later. `prepare` fetches two art packs and verifies pinned SHA-256 checksums. Skip the first two commands if you already have the dependencies and large model. Everything after preparation works offline.

```sh
npm ci
npm run models:large
node training/run.js prepare
node training/run.js train full
node training/run.js test full
node training/run.js compare full
```

Open `training/pilot.local/blind.png`. Read the two pairs on each row from left to right, starting at the top. Each pair shares a prompt, seed and preview background. The script prints the prompts in order. The adapter swaps sides randomly in each pair. Choose the more usable drawing, considering prompt accuracy, outline, readability at native size and material detail. Record **L**, **R** or **T** for each pair before revealing the key.

```sh
node training/run.js reveal full LRTRLRTLRT
```

Replace the ten example votes with yours. Omitting the votes just shows the key. The command writes `ordered.png` with the base on the left of each pair and the adapter on the right. It validates the model and sheet identifiers first. Regenerating a round replaces its sheet and key. Keep a copy before comparing again.

Repeat the last four commands with `detail` or `conditional` in place of `full`. Those modes prefix filenames with `detail-` and `conditional-`. To repeat a prompt set with fresh seeds, add the same round number to both commands. Each round adds 1,009 to every seed and writes separate review files.

```sh
node training/run.js compare conditional --round=2
node training/run.js reveal conditional --round=2 LRTRLRTLRT
```

Review `conditional-round-2-blind.png` before running the second command. The vote string is an example. Keep the adapter fixed between rounds.

The first training run caches features. The conditional experiment uses its own cache. Budget about 345 MiB for both caches on a fresh run. If you change the feature extractor, bump its cache key or start with a fresh cache. The weights, downloaded art, features, adapters, individual scores and previews stay out of Git. The editor library is never scanned.

## Review in a browser

After generating comparison sheets, package the completed rounds into a single offline HTML file. One round is enough. To recreate the three-round review, run `train conditional` as above and then run the following commands.

```sh
node training/run.js compare conditional
node training/run.js compare conditional --round=2
node training/run.js compare conditional --round=3
node training/review.js conditional 3
```

Open `training/pilot.local/conditional-review.html` in a browser. The page shuffles the pairs and randomizes their sides again. Each card shows a native 32×32 preview and a zoomed view. Use the arrow keys or click a drawing. Press Space for a tie. After the last pair, save the votes as JSON. The page keeps votes in memory and sends nothing over the network. The answer key is embedded for offline scoring, so this is intended for self-review.

## Inputs

The [data loader](data.js) pins [Idylwild's Inventory](https://opengameart.org/content/idylwilds-inventory) by Idylwild and [Icons_32x32](https://opengameart.org/content/icons32x32) by ArlanTR. Both source pages list CC0. We selected 49 individual PNGs from the first pack and eight cells from the second. The loader checks dimensions, coverage, palette size and alpha, clears invisible RGB values and treats alpha 254 as opaque. It rejects duplicate pixel hashes and any family split across groups. Check `manifest.json` for captions, sources, hashes and assignments.

| Split | Drawings | Role |
| --- | ---: | --- |
| Training | 40 | Fit the two low-rank matrices |
| Validation | 7 | Choose the checkpoint using the ingot and torch families |
| Test | 10 | Measure loss on unseen examples, including all eight icons from the second artist |

The test drawings were held out of all weight updates and checkpoint selection. The outcomes of earlier experiments informed later hypotheses. Treat this as exploratory data. We cannot exclude overlap with pretraining. This small pilot tests the method. Broader style and character claims would require a larger, independently reviewed collection.

## How the update works

For each drawing, the [feature extractor](features.js) mixes clean RGBA values with seeded Gaussian noise at eight noise levels. At each level it selects 128 distinct positions. The target is noise minus the clean input in the same coordinates used by the sampler. Each training row contains the 768 hidden features and the difference between target velocity and the original prediction.

The [trainer](adapter.js) optimizes a rank-two update `B × A` to `outs.1.weight` using mini-batch Adam for 12 epochs. The baseline is epoch zero. The best validation checkpoint wins. A run that cannot beat the baseline produces no candidate for visual review. At inference, the sampler uses a temporary copy of the output projection and leaves the installed model intact.

| Mode | Training target | Generation |
| --- | --- | --- |
| `full` | RGBA residual on combined features at guidance 3 | All 24 steps |
| `detail` | RGB residual on opaque pixels for noise levels at or below 0.5 | Last 12 steps, alpha weights frozen |
| `conditional` | RGBA residual from a single caption branch, with about 10% of captions dropped | All 24 steps with ordinary guidance 3 |

The numerical test reports mean squared prediction error on the chosen target. Compare the base and candidate **within each mode**. Absolute losses between modes measure different things. The separate visual review uses finished 32×32 sprites, with no seed ranking or hand retouching. The first mode uses the ten test captions. Each subsequent mode uses ten fresh prompts in [run.js](run.js). Side assignments vary across runs and devices may produce slightly different pixels.
