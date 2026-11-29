---
title: "Latent Basemap: Building and growing a map of 100 million images"
description: Latent Basemap is a technique for building large scale
  dimensionality reduction maps, we introduce it by mapping 104 million images
  from the MONET dataset.
tags:
  - basemap
  - embeddings
  - local-surgery
---

Suppose you have 104 million web images (from the [MONET dataset](https://huggingface.co/datasets/jasperai/monet)) and want to get a sense for what they represent. Each image starts as a vector of numbers from a vision model, so visually similar pictures have similar vectors. If we give every image a position in three dimensions so similar images sit together, and divide the cloud into roughly 1,800 rooms, a visitor can fly across continents of photography, architecture, wildlife, food, and artwork.

:::figure{id=basemap-cloud full}
### 103.6 million web images organised into 1,790 3D rooms
Every shape is a real room from our 104M MONET map, built from its own simplified 3D shrink-wrapped silhouette, spaced cleanly apart, and coloured by its real images. Drag to orbit, click any shape directly, or pick an example room below to zoom right up to it and inspect six of its real photographs.
:::

Building a map at this scale is only half the problem. A collection of 100 million images is never finished: new datasets keep arriving, often containing kinds of pictures the map has never seen, such as [historical book engravings](https://www.flickr.com/photos/britishlibrary), [mid-century film frames](https://archive.org/details/prelinger), [cells under a microscope](https://www.rxrx.ai/rxrx1), [histology slides](https://zenodo.org/records/1214456), [galaxies](https://data.galaxyzoo.org/), or [chest X-rays](https://nihcc.app.box.com/v/ChestXray-NIHCC). We want a map that keeps both broad continents and close visual neighbours intact, turns cleanly into navigable rooms, places individual new images cheaply, and grows when whole new collections show up without scrambling everything a visitor already knows.

## Why build a ladder instead of one big layout?

There are three familiar ways to lay out embeddings at large scale, and each runs into a different trade-off once you pass tens of millions of points.

GPU-accelerated UMAP (such as cuML) can run even at 100 million points, but it is expensive to compute and re-run, and it gives you a static one-shot layout. When a fresh image or a new collection arrives later, there is no cheap, stable way to drop it into the same map without rebuilding everything and shifting every existing neighbourhood.

A second option is to train one neural projector on a sample of images to predict 3D coordinates directly from any vector. That keeps broad continents steady and lets you place brand-new images in a single forward pass. The catch is resolution: as a corpus grows from one million toward 100 million images, a single smooth network blurs close neighbourhoods together.

To measure that blur, we score a map by its neighbourhoods. Take an image and its 15 nearest neighbours on the 3D map, and count how many of those 15 also fall in its closest 0.1% of the whole collection by visual vector similarity. Averaged over a sample of images, that share is the score out of 100. On large collections, a single neural projector preserves broad geography well yet drops sharply on those 15 closest neighbours.

A third option is to split the map into independent local tiles and re-embed each tile on its own. Close neighbours become sharp again, but hard borders appear between tiles, splitting visual groups in half and causing abrupt jumps when zooming across boundaries.

:::figure{id=scale-tradeoff}
### Comparing three ways to map 100 million embeddings
Each panel maps the same three kinds of picture, and each kind has three finer sub-kinds. A single projector keeps the kinds apart but stirs the sub-kinds together. Independent tiles keep both, then cut one kind in half where it crosses a seam. The ladder keeps both with no seam.
:::

Our approach separates global geography from local detail using a **centroid ladder**, a small hierarchy of representative reference vectors that bridges from 32,000 coarse anchors down to one million fine anchors before placing individual images — with no neural network to train and no global optimisation over all 104 million rows.

## The build recipe in one view

:::figure{id=recipe-steps}
### From 104 million image vectors to a navigable 3D world
Hover or tap a step for its detail. A badge is how many things that step places or makes. Each step keeps its icon and colour for the rest of the article.
:::

## How the centroid ladder works

:inline-viz{kind=step id=ladder} The first step summarises the full 104-million-image corpus into three levels of centroids using streaming spherical k-means ([e-means](https://arxiv.org/abs/2611.09501)): about **32,000 coarse centroids**, **260,000 medium centroids**, and **1,000,000 fine centroids** (roughly 100 images per fine centroid). Each centroid is just a representative visual vector for a small pocket of similar pictures.

:inline-viz{kind=step id=top} Only the 32,000 coarse centroids ever need a global 3D layout. At 32,000 points, 3D UMAP positions the entire coarse layer directly in under a minute — with no neural network to train — setting the broad continents of the map with strong local structure and global distance order.

:inline-viz{kind=step id=chain} Next, each of the 260,000 medium centroids finds its 15 closest coarse centroids in vector space and takes a position locally around them. Then each of the one million fine centroids repeats the same step around its 15 closest medium centroids.

:::figure{id=centroid-ladder}
### :inline-viz{kind=step id=ladder bare=true} Stepping down the three-tier centroid ladder
The same toy map at four resolutions, coarse on top. Only the top rung is laid out freely; everything below sits at the weighted average of its nearest centroids one rung up. Step down the rungs, and click any centroid or image to trace the centroids it was placed from. Three links are drawn where the real build uses 15, and colour is the kind of picture.
:::

:inline-viz{kind=step id=place} Once all one million fine centroids have 3D positions, every one of the 104 million images can be placed independently in parallel. Finding the spot inside a fine centroid's cell requires care. If you simply snap every image to its single nearest centroid (`#1`), all 100 images in that cell collapse into one bead and lose their internal order. If you take a naive weighted average of its 15 nearest centroids' 3D positions, distant anchors across the map yank images straight out of `#1`'s neighbourhood.

Instead, each image uses its 15 nearest centroids to fit a tiny local coordinate frame anchored at `#1`, asking how the map stretches and rotates across that small neighbourhood. The image's vector offset from `#1` is projected through that local frame and gently compressed into a safe ball of radius **0.45 times the distance to the nearest neighbouring centroid**, just shy of the halfway mark so neighbouring cells never collide.

:::figure{id=local-frame}
### :inline-viz{kind=step id=place bare=true} Placing images inside a fine centroid's safe neighbourhood
Left: 18 images of three kinds around their nearest centroid, #1, with five of its neighbouring centroids. Right: where each rule puts those same images on the map, in a neighbourhood that is turned and stretched relative to vector space. Switch between the three rules.
:::

:inline-viz{kind=step id=lookup} The same local-frame rule gives us a fast way to place brand-new unseen images on the finished map without a GPU. The map exports a compact compressed index of the one million fine centroids (about 80 MB). When a new image arrives, a CPU client scans that index locally to shortlist 50 candidates, fetches just those 50 full vectors in a single byte-range request of a few tens of kilobytes, reranks them to the exact 15 nearest, and runs the same local frame.

:::figure{id=client-lookup}
### :inline-viz{kind=step id=lookup bare=true} Placing a brand-new image on a frozen map without a GPU
Three lightweight steps turn a new image vector into a 3D coordinate in milliseconds, matching full float32 placement within 0.1 points on the 104M MONET benchmark. The 50 and the 15 are drawn exactly; the 1M index is drawn as a small field.
:::

## Turning a 3D cloud into rooms you can fly through

Accurate 3D coordinates alone do not make a map easy to explore. A raw cloud of 104 million points is far too dense to read visually, and slicing it with a uniform 3D grid hides most images inside solid interior blocks.

:inline-viz{kind=step id=rooms} Instead, we build a room layer directly on top of the **one million placed fine centroids**, never touching the raw 104 million rows and never changing any image's underlying 3D coordinate. Mass-weighted 3D clustering partitions those fine centroids into roughly 1,800 balanced rooms (1,790 on the 104M map), splitting oversized clusters and folding tiny fragments into their nearest neighbour. Every image simply inherits the room of its `#1` fine centroid.

Inside each room, images are arranged into balanced interior leaves so no single cell swallows half a room. :inline-viz{kind=step id=spread} For the world a visitor actually flies through, rooms are then spread apart rigidly until no outer shells overlap, wrapped in thumbnail mosaics, and given names.

:::figure{id=cloud-to-rooms}
### :inline-viz{kind=step id=rooms bare=true} :inline-viz{kind=step id=spread bare=true} From a continuous 3D point cloud to 1,790 spaced rooms
Watch the real 104M MONET map transition from a fine 3D point cloud into quantized fine placement centroids, condense into 1,790 discrete 3D room shapes at their raw map centres, and finally push apart into an overlap-free navigable world. Drag to orbit or step through each stage.
:::

:inline-viz{kind=step id=name} Naming 1,800 adjacent rooms poses a practical problem: generic labels like "Birds", "Churches", or "Cars" repeat dozens of times across neighbouring clusters. Rather than assigning categories from a fixed taxonomy, we show a small vision-language model a 12-image contact sheet for each room **alongside the names of its 5 nearest neighbouring rooms** and ask for a specific name that distinguishes it from those neighbours. Naming all 1,790 rooms of the 104M map this way cost **$0.88** in total with zero duplicate collisions.

:::figure{id=neighbor-rooms}
### :inline-viz{kind=step id=name bare=true} Adjacent rooms on the 104M map, named in contrast to each other
Real contact-sheet triplets from immediate 3D neighbours in our 104M MONET world. Notice how neighbouring rooms separate fine visual distinctions, even down to rear-view sports cars versus head-on Ferraris versus race track action, or blue versus yellow versus painted songbirds.
:::

---

## Growing the map when new collections arrive

Fast client lookup works well as long as incoming images resemble pictures the map already knows. What happens when whole new collections show up, especially kinds the map has never seen: engravings from old books, cells under a microscope, galaxies, or chest X-rays?

To study this on a live world, we started with our 19.3-million-image [MONET](https://huggingface.co/datasets/jasperai/monet) map (cut into about 1,900 rooms) and streamed in seven real collections one after another: [British Library book engravings](https://www.flickr.com/photos/britishlibrary), [Prelinger Archives](https://archive.org/details/prelinger) mid-century film frames, [RxRx1](https://www.rxrx.ai/rxrx1) and [RxRx3](https://www.rxrx.ai/rxrx3) cell microscopy, [NCT-CRC-HE-100K](https://zenodo.org/records/1214456) colorectal histology slides, [Galaxy Zoo 2](https://data.galaxyzoo.org/), and [NIH ChestX-ray14](https://nihcc.app.box.com/v/ChestXray-NIHCC).

:::figure{id=arrivals-map}
### Seven collections arriving on the 19.3M-image map
The grey points are a sample of the images already on the map. Each collection streams in and settles where our update method placed it. The flight is animation; the resting places are the real 3D coordinates from one sequential run. Drag sideways to turn the map.
:::

Each arriving collection splits two ways. Most images gather into dense new clumps of their own colour, forming new rooms. A paler scattering lands inside the grey cloud, joining rooms the map already had. The [British Library engravings](https://www.flickr.com/photos/britishlibrary) send the most images into existing rooms (about 38,000 of 250,000), because the map already holds paintings, portraits, ships, and churches they resemble, whereas cell microscopy and chest X-rays send almost none.

### Why not just append, or rebuild?

There are two simple ways to add a new collection to an existing centroid-ladder map, and we have tried both.

The first is to append using the frozen centroid table. When new images resemble old ones, they land cleanly in matching rooms. When they do not, each image is still dropped beside whichever existing centroids are least unlike it, smearing a new kind of image across unrelated rooms. On our 15-neighbour score out of 100, appending [RxRx1](https://www.rxrx.ai/rxrx1) cell microscopy onto the map of web photos fell to **62**: about six of an image's fifteen map neighbours were not close matches at all. After the local update described below, the same images scored **98** (and a second microscopy set, [RxRx3](https://www.rxrx.ai/rxrx3), rose from **52** to **95**).

The second is to rebuild the map with old and new images together. The new material gets proper places, and everything else moves. Rooms shift, mosaics have to be remade, names have to be checked again, and a visitor who knew where something was has to find it again. On the 19.3M map, rebuilding the layout took about fifteen minutes of computing, while updating it locally for a new collection took under a minute.

Local updates try to do what a rebuild does for the new material while leaving every existing image exactly where it was.

### The steps of a local update

:::figure{id=update-steps}
### One batch of new images, from arrival to rooms
Hover or tap a step for its detail. The left branch is ordinary appending. The right branch runs only for images the map has nothing like, and its icons repeat from the build recipe wherever the step is the same one.
:::

:inline-viz{kind=step id=novelty} The first step separates familiar images from genuinely new kinds, working purely in vector space before anything touches the map. Scoring each image alone by its distance to existing centroids flagged too many ordinary images, because individual images vary widely in distance and sparse regions of the map already have loose spacing. Instead, the method fits candidate centroids across the whole arriving batch (about one per 64 images) and checks whether a real group backs each one: a candidate is kept only if at least 30 images are closer to it than to any existing centroid, and closer by a clear margin on average (0.033 in cosine similarity). Without that margin, ordinary familiar batches leak into spurious new centroids, and a handful of lone stragglers cannot create a room on their own.

:::figure{id=step-novelty}
### :inline-viz{kind=step id=novelty bare=true} Checking an incoming batch against the existing map
An illustration of four kinds of arriving groups. Each group of dots gathers around a candidate centroid and is compared against the nearest centroid the map already has, in grey. Only groups that are both large enough and clearly separated from existing centroids are kept; tap any row to focus on that case.
:::

:inline-viz{kind=step id=newcentroids} The kept candidates are appended to the map's centroid table, and no existing centroid changes. Each new centroid then needs a position on the map. Placing thousands of fine centroids individually beside existing rooms would flatten the new collection's internal structure, so placement mirrors the two-tier ladder. First, the method fits a smaller set of coarse anchor centroids to the unfamiliar images (about one per 32 fine centroids).

:inline-viz{kind=step id=dock} How those coarse anchors enter the map depends purely on geometry, with no dataset labels or manual rules. We compare how far the batch's coarse anchors sit from their 15 nearest existing anchors against their own internal spacing:

- **Near-novel collections dock inside.** [British Library book engravings](https://www.flickr.com/photos/britishlibrary) and [Prelinger Archives](https://archive.org/details/prelinger) mid-century film frames sit only about 1.4 to 1.5 times farther from existing web-photo anchors than from each other. Each coarse anchor starts at the similarity-weighted average map position of its 15 nearest existing coarse anchors, and any anchor that lands inside an existing room is pushed outward to 1.2 times that room's radius.
- **Far-novel collections seed coastal islands on the outskirts.** Narrow scientific domains such as [RxRx1](https://www.rxrx.ai/rxrx1) and [RxRx3](https://www.rxrx.ai/rxrx3) cell microscopy, [NCT-CRC-HE-100K](https://zenodo.org/records/1214456) colorectal histology, [Galaxy Zoo 2](https://data.galaxyzoo.org/), and [NIH ChestX-ray14](https://nihcc.app.box.com/v/ChestXray-NIHCC) sit 3.1 to 8.9 times farther from the web-photo map than from their own peers. Starting them beside their weak web-photo matches would drag unrelated scientific collections onto the same pocket of generic hub centroids and squash their internal 3D geometry. Instead, each truly alien arrival checks whether it is closer to any already-placed coastal island than to the original map. If so, it pairs automatically beside that island (as the second microscopy collection does beside the first). Otherwise, it claims a fresh open sector around the outer rim of the map, lays out its coarse anchors locally in 3D via PCA, and chains its fine centroids underneath.

Across all seven arriving collections, coastal outskirt seeding separated every unrelated scientific domain into its own clean island while lifting neighbourhood recall across the board with zero regressions: galaxies gained **+1.3 points** at 100 neighbours and **+4.5 points** at 400 neighbours (and **+6.1 points** at 2,000), while cell microscopy and chest X-rays gained **+1.9 to +2.5 points** at 400 neighbours. If a tight, uniform collection still crowds more than 100 images onto each new fine centroid, those crowded centroids split locally into smaller children.

:::figure{id=step-place}
### :inline-viz{kind=step id=dock bare=true} :inline-viz{kind=step id=chain bare=true} Placing coarse anchors on the map and chaining fine centroids
An illustration on a small 2-D map of five existing rooms. Each coarse anchor starts beside the existing rooms it resembles most. The engravings anchor lands inside the Churches room and is pushed outward past its edge, and fine centroids fan out locally around each anchor.
:::

:inline-viz{kind=step id=place label="Place among centroids"} Next, every arriving image looks up its 15 nearest centroids in the updated table. To keep borderline images (like engravings of churches) from being stretched into the empty gap between an old room and a new one, each image is placed using only whichever side, existing or new, holds the majority of those 15 matches. :inline-viz{kind=step id=rooms label="Cut new rooms"} Images placed on new centroids are then cut into balanced rooms targeting about 10,000 images, splitting oversized groups (above roughly 23,000) and folding tiny fragments (below roughly 2,800) into their nearest new neighbour from the same arrival. :inline-viz{kind=step id=spread label="Ease overlaps apart"} Finally, in the spread-out room layout visitors fly through, overlapping rooms are eased apart while a spring pulls every existing room back toward its original home, and the new rooms get their pictures and names while untouched rooms keep theirs.

:::figure{id=step-assign}
### :inline-viz{kind=step id=place bare=true} :inline-viz{kind=step id=rooms bare=true} Landing arriving images without stretching across the gap
An illustration of arriving images settling onto the map. Toggle majority-side placement off to see borderline engravings pulled into the empty gap between the Churches room and the new room; toggle it on so each image commits to its majority side while every existing point holds still.
:::

### Do arrivals land beside similar images?

The claim behind local updates is that an arriving image ends up next to images like it. The strips below come from our seven-collection run on the 19.3-million-image map.

Engravings of churches from the [British Library](https://www.flickr.com/photos/britishlibrary) joined a room of church photographs, engraved ships joined painted ships, and old printed maps joined a room of maps. Frames from mid-century [Prelinger Archives](https://archive.org/details/prelinger) films found the room of war footage and the room of farm machinery.

:::figure{id=fits keys=churches,ships,maps,warfilm,farm show=churches}
### Familiar arrivals that joined existing rooms
Top row: six arriving images. Bottom row: six images already in the room they joined.
:::

[Galaxy Zoo 2](https://data.galaxyzoo.org/) is a good middle case. The map of web photos already had a room of rendered planets and space scenes, and 763 survey images of galaxies matched its centroids closely enough to join it. The other 166,000 formed tight groups that were much closer to their own candidate centroids than to any web-photo centroid, so they passed the novelty test and got 14 rooms of their own, all of them landing nearest to that same space-renders room.

:::figure{id=fits keys=planets,galaxies show=galaxies}
### Galaxies: a few joined space renders, the rest got rooms beside it
Switch between the 763 survey images that joined "Alien planet CGI renders" and one of the 14 new galaxy rooms placed right beside it.
:::

The less familiar collections are not as tidy, and they show what happens when the map holds nothing truly alike. Out of 100,000 [colorectal tissue slides](https://zenodo.org/records/1214456), 114 landed in a room of glowing psychedelic swirl art, which shares their pink-and-purple palette and little else. All four [chest X-ray](https://nihcc.app.box.com/v/ChestXray-NIHCC) rooms landed beside medical diagrams of skeletons, a reasonable neighbour for something the map had never seen. By contrast, many of the [cell microscopy](https://www.rxrx.ai/rxrx1) rooms ended up nearest to festive stag and reindeer decor (perhaps sharing bright fluorescent highlights on dark backgrounds), which is no real neighbour at all: for images this unfamiliar, "the most similar thing on the map" still has to be something.

:::figure{id=fits keys=swirls,xrays,cells show=cells}
### Unfamiliar collections beside their closest existing rooms
Compare cell microscopy beside festive reindeer decor, chest X-rays beside skeleton diagrams, and the 114 tissue slides placed in glowing swirl art.
:::

To inspect the rest of the examples from that run, including portraits, nineteenth-century townscapes, decorative initial letters, and the second microscopy collection, pick any strip below.

:::figure{id=fits show=townscapes}
### More examples from the same seven-collection run
Top row: six images from an arriving collection. Bottom row: six images the map already held in that room, or in the nearest existing room when the arrivals got a room of their own.
:::

### What stays the same when the map grows

In the seven-collection run, none of the 19.3 million existing images changed coordinates in the underlying 3D point cloud.

A room can still move, in the spread-out layout a visitor flies through. Raw map positions pack rooms too tightly to tell apart, so the viewer layout starts from each room's map centre, pads each room's radius to nearly twice its raw size for breathing room, and iteratively nudges overlapping rooms apart while a spring pulls existing rooms back toward home. A new room needs space in that layout, so nearby rooms give way slightly. Across the seven arrivals in the campaign simulation, 95% of the 1,933 existing rooms moved by less than a fifth of their own radius, 91 moved more than that, and 14 moved by more than a full radius. So the images hold still and the rooms stay mostly, though not entirely, where a returning visitor left them.

:::figure{id=room-spacing}
### :inline-viz{kind=step id=spread bare=true} Spreading rooms apart while a spring holds existing rooms near home
The overlap-removal and home-spring solver run on 22 synthetic 2-D UMAP clusters as 2 near-novel rooms dock inside and 3 far-novel rooms seed around the outer rim. Step from raw map positions to the spread-out layout, then toggle the home spring off to see how far nearby existing rooms drift without it.
:::

About two thirds of the existing rooms also gained images on the map, 44,048 in all, since familiar arrivals join the rooms they resemble. On the map itself, a room that gains images keeps its place and its name as its contents grow (in the current selective viewer build, untouched room files stay byte-identical on disk and only the new rooms' files are written).

Explore the full updated 20-million-image world below: all 1,805 untouched MONET rooms alongside the 86 new rooms from our seven arriving collections. Near-novel engravings and film frames sit tucked inside the main continent, while galaxies, histology slides, chest X-rays, and the paired microscopy archipelago sit cleanly around the coast.

:::figure{id=outskirts-world dataset=r6 ghost=true full}
### The grown 20M world: interior docks and coastal islands
All 1,891 real 3D cluster shapes after streaming seven new collections onto the frozen 19.3M MONET map. Toggle Ghost original to dim the 1,805 existing rooms, click any shape directly, or pick an arriving collection below to zoom straight to one of its new rooms and inspect six of its real images.
:::

## Turning rooms into shrink-wrapped cells you can fly through

Having 1,790 balanced, named rooms solves where every image belongs, yet leaves a visual problem: what should a room actually look like when you fly around 104 million images in a browser?

Drawing every room as a plain sphere hides its real shape, and wrapping a room's raw map points in a convex hull backfires badly. Real clusters in a 3D map are bent, lobed, and intertwined; a full convex hull around one cluster swallows mostly other clusters' images (over 98% outsiders in our British Library measurements), and even a tighter hull around the densest 30% core leaves thin, cramped interiors.

:inline-viz{kind=step id=wrap} Instead, each room's outer silhouette comes straight from its own occupied interior cells. Inside a room, we run a clean 3D interior layout and snap its images onto a compact integer grid (typically 8³ to 14³ cells), sizing the grid so every room's volume scales with its image count. Those occupied leaf cubes *are* the room's true shape: a tight, uniform topic forms a compact block, while a broader topic bends into lobes or breaks into a few nearby pieces.

To turn a cluster of loose interior cubes into a single enterable place, we shrink-wrap it in three simple geometric steps:

1. **Close dents without bloating bends.** A round-probe morphological closing (radius roughly a third of the grid width) fills shallow surface dents and seals hollow pockets, while letting curved or L-shaped rooms stay bent.
2. **Tie separate pieces with shortest bridges.** When a room still splits into two or more disconnected pieces (495 of the 1,790 rooms in the 104M map), a minimum spanning tree connects them with the shortest one-cell bridges so every room becomes one continuous body.
3. **Keep only exposed right-angled faces, in two shells.** Flooding open space from outside drops every hidden internal wall and leaves crisp, flat unit squares. We derive two shells from that same closed body: a **tight outer skin** sitting right on the cubes, dressed in sampled photos from the room so you recognise it from outside, and a **glass room wall** padded two cubes farther out so once you breach through the picture skin, you fly freely among the interior leaf cubes while still looking out at real neighbouring rooms through the glass.

:::figure{id=shrink-wrap room=windows stage=wrap}
### :inline-viz{kind=step id=wrap bare=true} From occupied cells to a shrink-wrapped room
Real voxel geometry and sampled photographs from five rooms in our 104M MONET world (under 100 KB gzipped for all five). Drag to orbit in 3D, switch rooms, and step from raw occupied leaf cells through closing and bridging, the tight outer picture skin, and the two-cell glass room envelope.
:::

That two-shell design also keeps the browser fast at 100-million-image scale. Only exposed outward faces are drawn, distant rooms show a single mean-colour texel per square (a 126 KB colour ring for the whole world), and sharp picture tiles stream in only for the neighbourhood around the viewer. On the flat MONET world, the entire navigable scene opens in roughly 4 MB before flight and holds 60 frames per second even on a phone budget.

## What it costs

A navigable, named 3D map of 100 million images sounds like a datacenter job. With a centroid ladder, the whole build finishes in a few hours on a single workstation GPU and costs only a few dollars to name.

- **Building the 104M map:** roughly two hours on one workstation GPU, with no neural network to train. The 32,000-centroid UMAP layout itself takes under a minute, and the finished map preserves **99.5%** of close visual neighbourhoods.
- **Naming every room:** about \$1 to name an entire ~1,800-room world contrastively with a small vision-language model ($0.88 on our 104M MONET world, and only a couple of dollars even on heavier runs).
- **Growing the map later:** under a minute to fold in a new collection of a few hundred thousand images without moving existing rooms, and **a few cents** to name the new ones.

The full recipe, code, and active research notes live in the [latent-basemap repository](https://github.com/enjalot/latent-basemap). For open limitations and next experiments — including nested centroid indices, room-cut alignment, and long-horizon update drift — see the repo's [Open Questions](https://github.com/enjalot/latent-basemap/blob/main/research/OPEN_QUESTIONS.md).

## Citations

### Datasets

- **MONET** — Aubin, B., Quintana, G. I., Chadebec, C., et al. (2026). *MONET: A Massive, Open, Non-redundant and Enriched Text-to-Image Dataset*. [arXiv:2605.21272](https://arxiv.org/abs/2605.21272) · [Hugging Face](https://huggingface.co/datasets/jasperai/monet).
- **British Library 19th-Century Book Illustrations** — British Library Labs & Microsoft (2013). *1 Million Public Domain Images from Digitised Books*. [Flickr Commons](https://www.flickr.com/photos/britishlibrary).
- **Prelinger Archives** — Prelinger, R. *Prelinger Archives* (ephemeral, educational, industrial, and advertising films). Hosted by the [Internet Archive](https://archive.org/details/prelinger).
- **RxRx1** — Sypetkowski, M., Rezanejad, M., Saberian, S., Kraus, O., Urbanik, J., Taylor, J., Mabey, B., Victors, M., Yosinski, J., Sereshkeh, A. R., Haque, I., & Earnshaw, B. (2023). *RxRx1: A Dataset for Evaluating Experimental Batch Correction Methods*. CVPR Workshops ([arXiv:2301.05768](https://arxiv.org/abs/2301.05768)) · [rxrx.ai/rxrx1](https://www.rxrx.ai/rxrx1).
- **RxRx3** — Fay, M. M., Kraus, O., Victors, M., Arumugam, L., Vuggumudi, K., Urbanik, J., Hansen, K., Celik, S., Cernek, N., Jagannathan, G., Christensen, J., Earnshaw, B. A., Haque, I. S., & Mabey, B. (2023). *RxRx3: Phenomics Map of Biology*. bioRxiv `10.1101/2023.02.07.527350` · [rxrx.ai/rxrx3](https://www.rxrx.ai/rxrx3).
- **NCT-CRC-HE-100K** — Kather, J. N., Halama, N., & Marx, A. (2018). *100,000 histological images of human colorectal cancer and healthy tissue*. [Zenodo (`10.5281/zenodo.1214456`)](https://zenodo.org/records/1214456).
- **Galaxy Zoo 2** — Willett, K. W., Lintott, C. J., Bamford, S. P., Masters, K. L., Simmons, B. D., et al. (2013). *Galaxy Zoo 2: detailed morphological classifications for 304,122 galaxies from the Sloan Digital Sky Survey*. MNRAS, 435(4), 2835–2860 ([arXiv:1308.3496](https://arxiv.org/abs/1308.3496)) · [data.galaxyzoo.org](https://data.galaxyzoo.org/).
- **NIH ChestX-ray14** — Wang, X., Peng, Y., Lu, L., Lu, Z., Bagheri, M., & Summers, R. M. (2017). *ChestX-ray8: Hospital-scale Chest X-ray Database and Benchmarks on Weakly-Supervised Classification and Localization of Common Thorax Diseases*. CVPR ([arXiv:1705.02315](https://arxiv.org/abs/1705.02315)) · [NIH Box repository](https://nihcc.app.box.com/v/ChestXray-NIHCC).

### Models & Methods

- **e-means** — Bessa, S., Mazaré, P.-E., Szilvasy, G., Touvron, H., Picard, D., Douze, M., & Jégou, H. (2026). *e-means: outperforming k-means (in one-tenth the epochs)*. [arXiv:2611.09501](https://arxiv.org/abs/2611.09501) · [faiss `contrib/e_means`](https://github.com/facebookresearch/faiss/tree/main/contrib/e_means). *(Streaming spherical k-means for the centroid ladder.)*
- **DINOv2** — Oquab, M., Darcet, T., Moutakanni, T., Vo, H. V., Szafraniec, M., et al. (2023). *DINOv2: Learning Robust Visual Features without Supervision*. TMLR ([arXiv:2304.07193](https://arxiv.org/abs/2304.07193)). *(Visual embeddings for MONET and the arriving collections.)*
- **UMAP** — McInnes, L., Healy, J., & Melville, J. (2018). *UMAP: Uniform Manifold Approximation and Projection for Dimension Reduction*. [arXiv:1802.03426](https://arxiv.org/abs/1802.03426). *(Global 3D layout on the 32,000 coarse centroids.)*
- **GPU & Out-of-Core UMAP (cuML / cuVS)** — Nolet, C. J., Lafargue, V., Raff, E., Nanditale, T., Oates, T., Zedlewski, J., & Patterson, J. (2021). *Bringing UMAP Closer to the Speed of Light with GPU Acceleration*. AAAI Workshop ([arXiv:2008.00325](https://arxiv.org/abs/2008.00325)); Park, J., Nolet, C. J., Naruse, A., Raff, E., & Oates, T. (2026). *Massive-Scale Out-Of-Core UMAP on the GPU*. MLSys 2026. *(Large-scale GPU UMAP baselines.)*
- **Parametric UMAP** — Sainburg, T., McInnes, L., & Gentner, T. Q. (2021). *Parametric UMAP Embeddings for Representation and Semisupervised Learning*. Neural Computation, 33(11), 2881–2907 ([arXiv:2009.12981](https://arxiv.org/abs/2009.12981)). *(Single neural projector baseline.)*
- **Hierarchical neighbor embeddings (HSNE, HUMAP, h-NNE)** — Pezzotti, N., Höllt, T., Lelieveldt, B., Eisemann, E., & Vilanova, A. (2016). *Hierarchical Stochastic Neighbor Embedding*. Computer Graphics Forum, 35(3), 21–30; Marcílio-Jr, W. E., Eler, D. M., Paulovich, F. V., & Martins, R. M. (2024). *HUMAP: Hierarchical Uniform Manifold Approximation and Projection*. IEEE TVCG ([arXiv:2106.07718](https://arxiv.org/abs/2106.07718)); Sarfraz, M. S., Koulakis, M., Seibold, C., & Stiefelhagen, R. (2022). *Hierarchical Nearest Neighbor Graph Embedding for Efficient Dimensionality Reduction (h-NNE)*. CVPR ([arXiv:2203.12997](https://arxiv.org/abs/2203.12997)). *(Multi-scale landmark-hierarchy lineage.)*
- **Local affine projection & moving least squares (LAMP, MLS)** — Joia, P., Paulovich, F. V., Coimbra, D., Cuminato, J. A., & Nonato, L. G. (2011). *Local Affine Multidimensional Projection*. IEEE TVCG, 17(12), 2563–2571 (`10.1109/TVCG.2011.220`); Schaefer, S., McPhail, T., & Warren, J. (2006). *Image Deformation Using Moving Least Squares*. ACM TOG (SIGGRAPH), 25(3), 533–540 (`10.1145/1141911.1141920`). *(Local coordinate-frame placement around neighbouring anchors.)*
- **Product Quantization & FAISS** — Jégou, H., Douze, M., & Schmid, C. (2011). *Product Quantization for Nearest Neighbor Search*. IEEE TPAMI, 33(1), 117–128 (`10.1109/TPAMI.2010.57`); Johnson, J., Douze, M., & Jégou, H. (2019). *Billion-scale Similarity Search with GPUs*. IEEE TBD ([arXiv:1702.08734](https://arxiv.org/abs/1702.08734)). *(Compressed centroid index and exact rerank for CPU client lookup.)*
- **PRISM overlap removal** — Gansner, E. R., & Hu, Y. (2008). *Efficient Node Overlap Removal Using a Proximity Stress Model*. Graph Drawing (LNCS 5417), 206–217 ([DOI:10.1007/978-3-642-00219-9_20](https://doi.org/10.1007/978-3-642-00219-9_20)). *(Rigidly spacing rooms apart while preserving neighbourhood geography.)*
- **Rank-based neighbourhood evaluation** — Lee, J. A., & Verleysen, M. (2009). *Quality assessment of dimensionality reduction: Rank-based criteria*. Neurocomputing, 72(7–9), 1431–1443. *(Neighbourhood preservation scoring.)*
- **DREAMS** — Kury, N., Kobak, D., & Damrich, S. (2026). *DREAMS: Preserving both Local and Global Structure in Dimensionality Reduction*. TMLR ([arXiv:2508.13747](https://arxiv.org/abs/2508.13747)). *(Balancing local neighbourhood fidelity with global distance order.)*
- **Latent Basemap** — Code, recipes, and open questions: [github.com/enjalot/latent-basemap](https://github.com/enjalot/latent-basemap).
