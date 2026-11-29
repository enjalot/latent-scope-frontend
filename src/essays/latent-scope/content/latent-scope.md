---
title: 'Latent Scope: Finding Structure in Unstructured Data'
description: A workflow and open-source tool for embedding, projecting, clustering, labeling, and interactively exploring text and image datasets through the lens of latent spaces.
tags:
  - latent-scope
  - embeddings
  - visualization
---

[Latent Scope](https://github.com/enjalot/latent-scope) encodes a workflow that has become foundational in AI and data science: take a messy collection of unstructured text or images, embed every item into high-dimensional vectors, project those vectors into a navigable map, cluster the neighborhoods, summarize each cluster with an LLM, and explore the annotated result in an interactive visual interface tightly coupled to the underlying rows.

![Latent Scope interactive Explore view showing rows, Sparse Autoencoder feature bars, and an annotated UMAP scatter plot](media/header.webp)

Most of the interactive scopes hosted in the [gallery on this site](/#scopes), from 100,000 samples of [FineWeb-Edu](/scope/enjalot/fineweb-edu-100k-3d/scopes-002) and 20,000 [CLIP-embedded product images](/scope/enjalot/marqo-ge-sample/scopes-002) to 50,000 [r/dadjokes](/scope/enjalot/ls-dadabase/scopes-004) and 49,000 [US Federal Laws](/scope/enjalot/ls-us-federal-laws/scopes-001), were prepared with Latent Scope. This article adapts the project's documentation into an end-to-end guide to how the pipeline works and why it is built the way it is.

## The pipeline at a glance

Every step in Latent Scope reads from and writes to plain flat files under a single `LATENT_SCOPE_DATA` directory. You can drive the entire workflow from the local web UI (`ls-serve`), from composable command-line scripts, from Python, or through an AI coding agent via the repo's `AGENTS.md` skill.

:::figure{id=ls-pipeline wide}
### From raw rows to an interactive scope
Hover or tap any step for its file outputs and role. Badges name the format or default backend each stage writes. Each step keeps its icon and colour for the rest of the article.
:::

Because intermediate steps are preserved on disk, you can embed a dataset once with several different models, try multiple :term[UMAP projections]{to=ls-pipeline.umap} and :term[clustering algorithms]{to=ls-pipeline.cluster} against the same vectors, and compare two finished scopes side by side with shared lasso selection.

## Three design principles

Latent Scope is meant to sit inside a larger research or analysis loop, not trap your data in an opaque application database. Three rules shape every file and API:

1. **Flat files everywhere.** :inline-viz{kind=step id=ingest} writes rows to `input.parquet`, :inline-viz{kind=step id=embed} stores vectors in LanceDB (`lancedb/emb-embedding-NNN.lance`, plus `tok-embedding-NNN.lance` for ColBERT tokens; legacy `.h5` embeddings remain readable and migrate automatically on rerun), :inline-viz{kind=step id=umap} and :inline-viz{kind=step id=cluster} write coordinates and assignments to Parquet, and every run records parameters in JSON. Both final scopes and intermediate outputs can be inspected directly with DuckDB, pandas, Polars, or LanceDB.
2. **Remember everything.** Exploratory data analysis fails when you forget which embedding model, `n_neighbors`, or prompt produced a promising map. Every run writes a companion metadata file recording its inputs, hyperparameters, and human-friendly `--name` / `--description`, surfaced in a browsable experiment gallery instead of opaque IDs.
3. **It is all about the indices.** The ingested dataset is the source of truth: a fixed sequence of rows indexed by `ls_index`. Embeddings, UMAP coordinates, nearest-neighbor searches, cluster assignments, and Sparse Autoencoder features all reference those exact row indices.

:::figure{id=ls-indices wide}
### :inline-viz{kind=step id=ingest bare=true} :inline-viz{kind=step id=scope bare=true} One shared row index across branching flat files
Five real rows from `dadabase/input.parquet` traced through two independent experiment branches. Click any row to follow its `ls_index` across files, and switch branches to see how new embeddings, projections, and clusters branch without duplicating `input.parquet`.
:::

## Walking through each stage

Step through the six stages below to see the real `ls-serve` interface on `dadabase` (52,751 jokes) alongside the equivalent CLI command, flat files written to disk, and practical notes for each step.

:::figure{id=ls-walkthrough wide}
### :inline-viz{kind=step id=ingest bare=true} :inline-viz{kind=step id=explore bare=true} Interactive pipeline walkthrough
Real screenshots captured from `ls-serve` on `dadabase`. Each stage builds on the previous step's numbered ID, making it cheap to branch experiments, such as comparing HDBSCAN on 2D UMAP coordinates against EVoC directly on the high-dimensional embedding.
:::

## Modalities and capabilities

Latent Scope supports both **text** and **image** datasets, with optional GPU acceleration (`cuML` UMAP, HDBSCAN, and KMeans via `LATENT_SCOPE_DEVICE`) and automatic CPU fallback.

:::figure{id=ls-modalities wide}
### :inline-viz{kind=step id=explore bare=true} :inline-viz{kind=step id=compare bare=true} Four exploration surfaces built on the same flat-file pipeline
Switch between live `ls-serve` views of CLIP product-image sprite atlases (`marqo-ge-sample`), dense text (`dadabase`), per-token ColBERT maps with Sparse Autoencoder feature bars (`1,773,749` tokens), and side-by-side scope comparison with neighbor-drift highlighting.
:::

| Modality / Feature | Input format | Embedding & index | Exploration surface |
| --- | --- | --- | --- |
| **Dense text** | CSV, Parquet, JSON, JSONL, XLSX | HuggingFace `sentence-transformers`, OpenAI, Cohere, Voyage, Mistral, Together, or OpenAI-compatible APIs (stored in LanceDB) | 2D scatter, cluster hulls, color-by numeric/categorical column, LanceDB nearest-neighbor search |
| **ColBERT tokens** | Text columns with late-interaction models | Multi-vector per-token embeddings (`jina-colbert-v2`, etc.) in `tok-embedding-NNN.lance` with MaxSim retrieval | Token-level maps where every token is placed as its own point (see [Dadabase Tokens](/scope/enjalot/ls-dadabase/scopes-003)) |
| **Image collections** | Image directory, binary PIL cells, or URL columns | CLIP-style vision encoders + `ls-sprite-atlas` tiled pyramid | Zoomable representative-image sprite atlas that transitions smoothly from density heatmap to real thumbnails (see [Marqo Images](/scope/enjalot/marqo-ge-sample/scopes-002)) |
| **SAE features** | Pretrained Sparse Autoencoders on embeddings | Sparse top-$k$ feature activations per row or token | Feature filter, activation color-by, and deep links to labeled feature taxonomies |

During :inline-viz{kind=step id=ingest label="ls-ingest"}, every column is automatically typed as `string`, `number`, `date`, `image` (binary), or `image` (URL), and numeric extents plus low-cardinality categories ($\le 100$ distinct values) are stored in `meta.json` to power continuous color ramps and categorical filters in :inline-viz{kind=step id=explore} and :inline-viz{kind=step id=compare}.

## Choosing a clustering method

:inline-viz{kind=step id=cluster} (`ls-cluster`) supports four algorithms via `--method`, and lets you choose **which space** to cluster with `--cluster_on {umap,embedding}`:

- **EVoC (default)** clusters directly in the high-dimensional embedding space, producing a density hierarchy that avoids UMAP's flat-density distortions. Tunable with `--n_neighbors`, `--noise_level`, `--approx_n_clusters`, and `--base_n_clusters`.
- **HDBSCAN** finds variable-density clusters and marks outliers as noise. Note that `min_cluster_size` exhibits sharp **cliff behavior**: small jumps (for example, `150` to `160`) can collapse dozens of clusters into a handful, so sweep in small steps. Setting `min_samples=1` often trims noise substantially without triggering a collapse.
- **KMeans** and **GMM** are partitional: every point is assigned to one of $k$ clusters (no noise), useful when you want full coverage of a dataset.

In Latent Scope 1.0, EVoC and HDBSCAN keep noise honest by default: unassigned points land in an explicit `"Unclustered"` bucket (empty hull, excluded from LLM labeling) instead of being silently reassigned to the nearest centroid. Pass `--assign-noise` if you want the older reassignment behavior. `ls-cluster` also writes `…-labels-default.parquet` automatically, so you can build and explore a scope before running an LLM labeling pass.

:::figure{id=ls-clustering wide}
### :inline-viz{kind=step id=cluster bare=true} Comparing density clustering and partitional clustering
Exact HDBSCAN (mutual-reachability MST + excess-of-mass extraction) and Lloyd's KMeans run live on a synthetic 2D cloud with compact cores, a curved arc, a broad sparse cluster, and scattered outliers. Drag `min_cluster_size` to trigger the HDBSCAN cliff on the right-hand curve, or toggle `min_samples` between `5` and `1`. (EVoC is illustrated here as a 2D multi-density hierarchy; in Latent Scope it runs directly in high-dimensional embedding space.)
:::

## Keeping a growing map stable

When new rows arrive daily, refitting UMAP from scratch rotates, reflects, and reshuffles the map, breaking every reader's spatial memory. Latent Scope provides a two-cadence workflow in `ls-umap` to keep published coordinates stable:

:::figure{id=ls-growing wide}
### Two-cadence projection for growing datasets
Hover or tap any step for details. Daily appends take the green branch so existing points stay pixel-identical; periodic refits take the blue branch, running `AlignedUMAP` and registering back onto the published frame.
:::

:inline-viz{kind=step id=transform} copies every previously published coordinate verbatim and transforms only the newly arrived rows through the pickled reducer saved by :inline-viz{kind=step id=initial}. Once enough new material accumulates that an emerging topic deserves its own open neighborhood, :inline-viz{kind=step id=align} refits across the old and current embedding windows and :inline-viz{kind=step id=register} fits a least-squares 2D similarity transform on the shared prefix so the map never flips or spins away from where readers expect to find landmarks.

:::figure{id=ls-stability wide}
### :inline-viz{kind=step id=transform bare=true} :inline-viz{kind=step id=register bare=true} What happens to published landmarks under each update strategy
A synthetic 2D map of five existing landmarks (grey) receiving familiar daily rows (green) and an emerging topic (amber). Switch between daily `--transform-from` (0.0 px drift), periodic `--align --register-to` (computed via closed-form 2D Procrustes similarity registration on the shared prefix), and refitting from scratch.
:::

```bash
# 1. Initial fit with saved reducer (CPU umap-learn)
ls-umap mydataset embedding-001 25 0.1 --save

# 2. Daily appends: project only new rows through the saved reducer
ls-umap mydataset embedding-001 --transform-from umap-001

# 3. Periodic refit anchored to the published coordinate frame
ls-umap mydataset embedding-002 25 0.1 \
  --align embedding-001 --register-to umap-001 --save
```

## Quick start

Latent Scope runs locally on macOS, Linux, and Windows (Python 3.12 recommended).

### Install and launch the UI

```bash
python -m venv venv
source venv/bin/activate
pip install latentscope

ls-init ~/latent-scope-data   # optional: --openai_key=... --mistral_key=...
ls-serve
```

Open `http://localhost:5001` to upload a dataset and step through embedding, UMAP, clustering, labeling, and exploration interactively.

### Python library API

```python
import latentscope as ls
import pandas as pd

ls.init("~/latent-scope-data")
df = pd.read_parquet("jokes.parquet")
ls.ingest("dadabase", df, text_column="joke")
ls.serve()
```

### Driving it with an AI coding agent

The repository ships a cross-provider agent skill (`AGENTS.md` and `.claude/skills/latent-scope/`) so coding agents like Claude Code, Codex, and Cursor can inspect your data, pick models, run the CLI stages, and launch `ls-serve` when you ask them to *"map my data"*.

## Further reading & live scopes

- **Source & full docs:** [github.com/enjalot/latent-scope](https://github.com/enjalot/latent-scope) · [enjalot.github.io/latent-scope](https://enjalot.github.io/latent-scope/)
- **Companion essay:** [Navigating by Similarity](/essays/nav-by-sim) explores how Sparse Autoencoders turn embedding neighborhoods into steerable semantic coordinates.
- **Try live scopes:** [FineWeb-Edu 100k (3D)](/scope/enjalot/fineweb-edu-100k-3d/scopes-002) · [Marqo E-commerce Images](/scope/enjalot/marqo-ge-sample/scopes-002) · [Dadabase (MiniLM)](/scope/enjalot/ls-dadabase/scopes-004) · [Data is Plural](/scope/enjalot/ls-dataisplural/scopes-001)
