---
title: "10,000 Padel Courts and Their Shadows: The Data Behind Pista Sol"
date: 2026-12-12T12:00:00+01:00
lang: en
slug: pista-sol-data
topic: programming
tags: [Python, Swift, OpenStreetMap, aerial imagery, CloudKit]
description: "How a free iPhone app finds padel courts in thirty-one cities, lays out the ones under a roof that no photo shows, gives every building near them a height, checks it all on aerial photos, and lets players fix what is wrong through iCloud. With code."
image: images/pista-sol-cover.jpg
script: figures.js
---

In Spain, booking a padel court means choosing an hour, and in summer the hour decides whether you play in the shade or bake. [Pista Sol](https://pistasol.netlify.app/) is a free iPhone app that answers that question before you book: pick a court and a time, and it draws the shadows of the real buildings and trees right on the court, says which end gets a low sun in the eyes, and how the wind crosses it.

The sun is the easy part. The hard part is the data: where every court is, which way it faces, how tall everything around it is. This post is about how that data is made, from raw open data to a file on the phone, and how players can correct it from the app.

![Club Padel Artós in Barcelona on an October morning at 10:20: court 7 is partly in the shade, and the player at end A has the sun in the eyes until 12:00](../../images/pista-sol-court.jpg)

> **About the numbers.** When this post first came out, the app covered five cities and 3,047 courts. Today it covers thirty-one cities and regions in Spain, Portugal, Italy, Poland, Ukraine, the United States and Mexico: 11,458 courts, 3,678 of them under a roof. The places come from open data, official aerial photos and the clubs themselves. Nothing comes from Google Maps, and nothing is scraped from directories. The one thing of Google's here is [Open Buildings](https://sites.research.google/gr/open-buildings/), a data set it gives away under an open licence (Step 5).

{{contents}}

## The plan: a pack per city

The app works offline. Each city is a **pack**: SQLite with courts, clubs, buildings and trees, plus a vector map in [PMTiles](https://docs.protomaps.com/pmtiles/). A Python pipeline, `padelpack`, builds it on a Mac:

{{figure:pipeline}}

All measuring happens in metres, in the UTM projection, and everything is stored as longitude and latitude. Madrid, the biggest city, has 2,041 courts and 129,000 buildings around them. On the phone that is about 23 MB in all: the map is 19 MB, the buildings and trees 4 MB, and the courts and clubs 0.2 MB (Step 7 tells how it got that small).

## Step 1: courts from OpenStreetMap

[OpenStreetMap](https://www.openstreetmap.org/) tags padel courts as `sport=padel`. A court drawn as a shape is fitted with its minimum rotated rectangle, which gives its length, width and the direction of its long side:

```python
def fit_court(polygon_m: Polygon) -> CourtFit:
    rectangle = polygon_m.minimum_rotated_rectangle
    corners = list(rectangle.exterior.coords)[:4]
    sides = [(corners[i], corners[(i + 1) % 4]) for i in range(4)]
    lengths = [math.dist(a, b) for a, b in sides]
    long_index = max(range(4), key=lambda i: lengths[i])
    (x1, y1), (x2, y2) = sides[long_index]
    bearing = math.degrees(math.atan2(x2 - x1, y2 - y1)) % 180.0
    ...
```

A shape of 16–25 × 8–13 m is a real court. The rest is where it gets interesting. People often draw a row of six courts as one long rectangle, so a shape whose size divides into cells of 18–24 × 9–13.5 m is cut into that many courts. A court drawn as a point has no direction, so it takes the direction of the nearest known court within 200 m: courts of one club are almost always parallel.

Then courts become clubs. Courts inside a mapped sports centre form that club; the rest are grouped when they stand within 60 m of each other. Names come from the sports centre, a court's own name, or the nearest named padel place. Other names people use, like `alt_name` or `old_name`, become aliases for search, so "CN Montjuïc" finds Club Natació Montjuïc.

One bug from this step is worth telling. UTM's north is not true north: the grid is tilted, and the further a city is from the middle of its zone, the more. Barcelona sits near the middle of zone 31 and nothing looked wrong. Madrid sits far to its west, where the two norths are 4.35° apart, and every court there was turned by that much. The fix is two lines, applied when a pack is written:

```python
def _north_on_grid(at: Point) -> float:
    """The grid bearing of true north at a place (lon, lat)."""
    a, b = to_metric(at), to_metric(Point(at.x, at.y + 1e-4))
    return math.degrees(math.atan2(b.x - a.x, b.y - a.y))

def true_bearing(grid_deg: float, at: Point) -> float:
    return (grid_deg - _north_on_grid(at)) % 180.0
```

## Step 2: what the map lacks, found from the air

OpenStreetMap gave Barcelona 298 courts. The city has far more. Spain publishes aerial photos of the whole country ([PNOA](https://pnoa.ign.es/)), and the regions publish their own, often newer: Catalonia's ICGC and the Valencian ICV. Portugal's DGT covers Porto and Lisbon, the Lazio region covers Rome, and Poland's GUGiK covers Warsaw and Kraków. In the United States it is the counties: Miami-Dade, Broward and Palm Beach publish photos of the winter of 2025–26, sharp enough to place every court. New York City and its state have their own. Around the cities of Texas and California the newest free photo is the national NAIP of 2024, at 60 cm a pixel, so a club opened since then is placed from its own plan, its own pictures from the air and its address, and marked as a guess. They are free to use, and at 25 cm a pixel a padel court is 80 × 40 pixels: easy to see, once you know where to look.

The first attempt was to look only where courts were likely: every mapped sports place, pitch and school, about 2,000 tiles for Barcelona. Simple colour and shape detection on those tiles missed most courts, many of which stand under pale translucent roofs. So the tiles became review sheets, with the known courts outlined in red, and every missing court was placed by hand with a small tool that draws a 10 m grid over the photo and prints the coordinates of a court drawn on it. Barcelona went from 368 courts to 573 this way.

Then I wanted to look everywhere, not only at sports places. That is too much ground to look at by hand, but by then there were hundreds of verified courts on hundreds of photo tiles: a training set. A small U-Net, four levels deep, learns to light up the pixels of a court:

```python
# 512 × 512 tiles at 0.6 m a pixel; courts under a roof are masked out of the loss
logits = net(image)[:, 0]
p = torch.sigmoid(logits)
bce = F.binary_cross_entropy_with_logits(logits, court, reduction="none", pos_weight=torch.tensor(2.0))
dice = 1 - (2 * (p * court * keep).sum() + 1) / (((p + court) * keep).sum() + 1)
loss = (bce * keep).mean() + 0.5 * dice
```

It trains on a laptop's GPU and finds 97% of the Barcelona courts it never saw. Run over all of Barcelona's built-up land, it found 19 more courts away from any mapped sports place. It also finds every private court in every residential block, and those stay out: the app shows courts in private complexes only when they are already mapped, and marks them "Private".

The detector only proposes. Every find is looked at on the photo before it goes in, and so is every shape that turns out not to be padel: tennis courts painted blue, pickleball courts tagged as padel.

Photos also age. Catalonia's 2026 photo is provisional and shifted by one to five metres, so courts are placed on the 2025 one, and the 2026 one only says what exists now. The two years side by side show why that matters:

![The same ground in Cerdanyola del Vallès in 2025 and 2026: a building site becomes a new padel club with a hall and six open-air courts](../../images/pista-sol-2025-2026.jpg)

That photo is also a good example of what a photo cannot tell you. OpenStreetMap had one outline here, named after the older club. The new courts on the right belong to a different club that opened next door, and only its own website says so:

![The ground split into two clubs: Magna Padel's hall and open-air courts in orange, Santcu Padel's seven older courts in pink](../../images/pista-sol-two-clubs.jpg)

In Mexico the photo is little help. The country's open one, INEGI's, is older than the clubs: in Monterrey and Guadalajara it is from around 2010. What helped there was an accident: Open Buildings, which a neural network drew from newer satellite images, takes a padel court for a building of 20 × 10 m. Where it had drawn six small buildings in a row at a club's address, those were the courts. The rest are laid out on the club's ground from its own plan or count. So 800 of the 918 courts in Mexico City, Guadalajara, Monterrey and Chihuahua are marked as approximate, and the app says so on their cards.

## Step 3: courts nobody can see

A court under a roof does not need its shade worked out, but it still needs a place. A player looks for it on the map, walks to it, and invites friends to it. And a photo shows the roof, not what is under it.

At first a hall became a single point with `courts_total: 9`. That says too little. On the map a club with nine courts looks like a club with one, and you cannot pick court 7 to invite someone to it. Now the courts inside are laid out by a program, and marked as a guess.

**What is known.** Three things, and none of them comes from looking inside:

- **How many courts.** From the club's own website, its court plan or its booking page. A club that says nowhere how many courts it has stays a single point.
- **Which roof.** The club's address leads to a building; in Spain the cadastre turns a street and a number into one. Where a photo shows a hall roof there, its rectangle is measured on the photo. Where the map has the building's outline, that outline is used.
- **What a hall looks like inside.** Courts stand in rows, side by side, along the long walls, often with no gap between them.

All of it goes into one small file per city, `halls.json`:

```json
"hall/campus-p-del-club-granada": {
  "roofs": [{ "lon": -3.6061459, "lat": 37.1434972, "bearing_deg": 112,
              "length_m": 66, "width_m": 24, "courts": 6 }]
}
```

**How they are laid out.** The roof is turned so that its long side is horizontal. Then every way of filling it is tried: all the courts one way round, all of them the other way, or a few rows turned across the rest. Courts that do not fit under the roof are dropped, and the plan that holds the right number of courts closest together wins. Where both fit, a plan with every court the same way round wins over a mixed one, because that is how halls are built:

```python
# simplified from padelpack/halls.py
def lay_out(roof: Polygon, count: int) -> list[Polygon] | None:
    """`count` courts under a roof given in metres, or None when it cannot hold them."""
    turn = angle_of_long_side(roof.minimum_rotated_rectangle)
    flat = rotate(roof, -turn, origin=roof.centroid)
    chosen = best_plan(flat, count) or best_plan(flat.buffer(0.6, join_style="mitre"), count)
    if chosen is None:
        return None          # the roof is too small: the count or the roof is wrong
    return [rotate(c, turn, origin=roof.centroid) for c in chosen]
```

The extra 0.6 m is there because a roof measured on a photo is no more exact than that. When even that is not enough, the build stops and says so: the count from the website and the roof on the photo disagree, and one of them is wrong. That is worth knowing too.

Here is a club in Granada. The four courts in the open are seen on the photo. The six under the long roof are the program's guess:

![Campus Pádel Club in Granada: four open-air courts outlined in white, seen on the photo, and six courts laid out under the hall's roof, dashed in orange](../../images/pista-sol-hall-guess.jpg)

Across the thirty-one cities, 3,221 courts under a roof, in 650 clubs, are placed this way. The guess is usually close, but rarely exact: a hall may have a café at one end, a wider gap where the doors are, or one court turned across the rest.

**How they are put right.** The app does not hide the guess. A court laid out by the program says so on its card: "Its place in the hall is a guess. Put it right". The link opens the club's courts on the map, large enough for a finger:

![On the left, the court card of court 2 at Campus Pádel Club, which says its place in the hall is a guess. On the right, the page where the club's courts are moved, turned, added and taken away](../../images/pista-sol-hall-editor.jpg)

Someone who plays there drags a court to its place, turns it by the round handle, adds the one that is missing, or deletes one that does not exist. Courts snap to each other and to the hall's walls, the way they really stand: within 5° and less than a metre of a neighbour, a court takes its direction, its line and a 30 cm gap. A layout that cannot be true is not let through. Its courts turn red, the page says why, and Send stays off. A layout is refused when:

- two courts overlap by more than 30 cm;
- two courts under one roof are more than 3° off both parallel and a right angle;
- a court goes through the hall's wall, or lies on another club's court;
- a court has no way in, with something within 65 cm on all four sides;
- a court is moved more than 150 m from its club.

The rules were tried first on every indoor court of the first five cities, each moved by half a metre: 5 of 809 were refused. The angle rule only holds under a roof. Of 290 neighbouring pairs under a roof, only two are 10° off or more, while in the open air 29 clubs have such pairs.

The whole club goes as one correction, the courts as they were and as they are now, through the same iCloud path as any other correction (Step 8). It is accepted or refused whole, since half of it would leave courts on top of each other. The person who sent it sees their layout on their own phone straight away, with a note that it is being checked. Everybody else sees it once it is accepted and the city's data is updated. Then the "guess" mark disappears from those courts.

## Step 4: what each club has

Opening hours, the phone number, a café, changing rooms, racket rental: all of it comes from each club's own website, one club at a time. A club with no website of its own gets its single page on Playtomic, the booking platform. Directories, aggregators and search snippets are never used: they copy each other, and a wrong opening time is worse than none.

Everything checked by hand lives in one file per city, `overrides.json`, which wins over the raw data:

```json
"way/1090710626": {
  "name": "Magna Padel",
  "website": "https://www.magna.es/",
  "address": "Carretera de Cerdanyola a Sant Cugat, km 4,6",
  "courts_total": 17,
  "courts_under_roof": 9,
  "parking_on_site": true
}
```

An unknown field stops the build, so a typo never passes silently. Opening hours use OpenStreetMap's syntax, and before a pack goes out every value is run through the app's own parser.

## Step 5: heights for every building

A shadow is only as good as the height of what casts it. The pipeline tries, in order:

```python
# OSM height → OSM levels → cadastre building parts → 12 m
height = parse_metres(tags.get("height"))
if height is not None:
    return height, "osm_height"
levels = parse_levels(tags.get("building:levels"))
if levels is not None:
    roof = parse_levels(tags.get("roof:levels")) or 0.0
    return (levels + roof * 0.5) * 3.2, "osm_levels"
```

In Spain the third source is the best one. The [Catastro](https://www.catastro.hacienda.gob.es/) publishes every building as parts, each with its number of floors. That matters more than it sounds. A Barcelona block mapped as one outline is really tall wings around a low courtyard, and the courtyard is exactly where many courts are. With one height for the whole block, a court in a courtyard was in the shade all day. So an outline with no height is replaced by the cadastre's parts inside it, merged by floor count. My own court was the test: the app said sun, I was standing in the shade.

Outside Spain the same place is taken by what each country measures. In Rome it is Italy's military geographic institute, whose national database gives measured heights for the parts of buildings. In Warsaw and Kraków it is Poland's national 3D model of buildings. In the United States the laser scans from the air are open: the national USGS 3DEP survey and, around Miami, the county's and NOAA's scan of 2021. A building gets the median height of the scan's points on its roof, and the same scan finds the trees, with their height and crown measured rather than guessed. Where nothing better exists, the map's own floors and the 12 m default remain.

Only buildings within 300 m of a court are kept: 52,000 in Barcelona, 667,000 in all the cities together. Trees come from a city's open tree inventory, where it publishes one: Barcelona, Madrid, València, Porto and Lisbon do, and there a tree's height and crown are estimated from its category or its age, since few inventories measure them. In the United States the trees come from the laser scan. A scan has its own trap: it is a few years old, and it takes a court's mesh and lamp posts for leaves. So the trees next to every open-air court are checked against the newer photo, and in Miami 92 of them, gone or never there, were taken out.

For the Mexican cities I found neither a cadastre with floors nor an open laser scan, and their houses are only partly on the map. There the outlines OpenStreetMap lacks come from Google's Open Buildings, their heights from the same project's set of 2023, and the trees from the canopy map of Meta and the World Resources Institute. All of it is worked out from satellite images, and the building heights blur over about four metres, so it is coarser than a scan.

In the cities that have none of these sources for trees, Rome, Warsaw and Seville among them, only buildings cast shade.

## Step 6: shadows on the phone

The phone does the rest, for any date and hour. The sun's position comes from the [NOAA algorithm](https://gml.noaa.gov/grad/solcalc/calcdetails.html), and a building is a prism: its shadow is the footprint plus every wall swept along the shadow vector.

```swift
public func shadowVector(heightM: Double, sun: SunPosition) -> LocalPoint? {
    guard sun.isUp, heightM > 0 else { return nil }
    let length = min(heightM / tan(sun.altitudeDeg * .pi / 180), maxShadowLengthM)
    let direction = (sun.azimuthDeg + 180) * .pi / 180
    return LocalPoint(x: sin(direction) * length, y: cos(direction) * length)
}

public func exactShadowPolygons(footprint: [LocalPoint], heightM: Double, sun: SunPosition) -> [[LocalPoint]] {
    guard footprint.count >= 3, let v = shadowVector(heightM: heightM, sun: sun) else { return [] }
    var pieces: [[LocalPoint]] = [footprint]
    for i in footprint.indices {
        let a = footprint[i], b = footprint[(i + 1) % footprint.count]
        pieces.append([a, b, b + v, a + v])
    }
    return pieces
}
```

A convex hull of the footprint and its moved copy would be simpler, but it fills courtyards and the insides of L-shaped buildings, the very places this app cares about. A tree is a ball on a trunk: its shadow is an ellipse stretched by 1 / sin(altitude), joined to the tree by a narrow neck so that it never floats away at sunset. A court on a roof only sees the shadows of what rises above that roof.

The court is sampled on a grid, and the share in shade gives its colour on the map. The same samples, split into halves, say which end's player faces a low sun.

## Step 7: shipping data without an app update

Packs live as assets of a GitHub release, listed in `cities.json` with the size and SHA-256 of every file. At launch the app reads the list and quietly updates any city on the phone whose pack has changed. A data fix reaches everyone without a new app version.

The first version replaced files in place, and that broke in a way I didn't expect: for about two minutes GitHub's CDN served the new list with the old files, the hash check failed, and the app offered to download the city again. Now a changed file goes up under a new name, taken from its hash, and the files of the previous list stay until the next one:

```python
def asset_name(city: str, file: str, sha256: str) -> str:
    stem, ext = file.rsplit(".", 1)
    return f"{city}-{stem}-{sha256[:12]}.{ext}"   # barcelona-pack-c896d66b8e7f.sqlite
```

A list and its files can no longer disagree, whichever copy a CDN serves.

The next problem was size. Most of a pack is what shadows are worked out from: in Madrid, 66 of its 70 MB were buildings and trees. So when one court moved, every phone fetched all of it again. Since version 1.0.6 a city comes in two parts. One holds the courts and clubs, and in Madrid it is under 1 MB. The other holds the buildings and trees, cut into cells of about 500 m and written as whole millionths of a degree in variable-length integers. Both travel compressed with xz. Madrid went from 131 MB to about 23, and a fixed court now costs a phone 0.2 MB instead of 70.

Apps from before the change still read the old format, so the list carries both, and an old app never looks at the new files. An update never leaves a city half-replaced either: the old files stay until the new ones are open, and come back if the download is cut short.

## Step 8: corrections from the people who play there

However careful the pipeline is, the people who play at a club know it better. Every court card has a wrench button:

![The correction form: the club's courts on a map at the top, then the condition of the picked court, so-so, with tags to choose from, and below it what the club has](../../images/pista-sol-fix.jpg)

The form starts as what the app knows, and only what the person changes counts. They can say a court is under a roof, has lights or is private, that the club has showers, or move, add and delete courts on the club's map (Step 3), and go through all the club's courts before sending. Since version 1.0.5 they can also say how a court plays: good, so-so or bad, with quick tags such as too much sand, a low bounce, a slippery or worn surface, or puddles after rain. The tags fit the court: there are no puddles under a roof.

The first version sent all this by email: the app prepared a message with a block of JSON at the end, and the person had to press Send in their mail app. It worked, but it asked a lot of someone who just wanted to say "this court has lights", and it showed me their address. Since version 1.0.3 a correction is one tap, and it goes to iCloud:

{{figure:fixes}}

The app writes one record to its container's public database:

```swift
let record = CKRecord(recordType: "Fix", recordID: CKRecord.ID(recordName: id))
record["report"] = report     // the JSON: what changed, and what the app knew before
record["summary"] = summary
record["city"] = city
record["court"] = court
try await CKContainer(identifier: "iCloud.io.github.iodiot.pistasol")
    .publicCloudDatabase.save(record)
```

The record's id stays the same when it is sent again, so a retry on a bad connection never makes two corrections. The public database is the interesting part. By default anyone can read what is in it, which is wrong for this. The schema takes that away:

```text
CREATE ROLE Reviewer;

RECORD TYPE Fix (
    city    STRING QUERYABLE,
    court   STRING,
    report  STRING,
    summary STRING,
    status  STRING QUERYABLE,
    GRANT WRITE TO "_creator",
    GRANT READ, WRITE TO Reviewer,
    GRANT CREATE TO "_icloud"
);
```

Anyone signed in to iCloud may create a record and change their own, and nobody else may read them. Only accounts given the `Reviewer` role can, and for them the app has a review page of its own, with Accept and Reject. The verdict is kept in `status`. A record carries no name, email or location: iCloud gives it an identifier of its own for that account in this app, and nothing that says who sent it.

On the Mac, a correction is somebody's word, not a fact. `padelpack fix` reads the JSON, checks every field (an id must look like an id, opening hours must parse, a court number is one or two digits), and prints what would change in the overrides. Only `--write` writes it. One of the first corrections was my own court in a Barcelona courtyard: its name, and my site as its website.

What players say about how a court plays is the one thing that reaches other players directly, and only after it is accepted. Accepting writes a second record, of type `Approved` with `GRANT READ TO "_world"`, that anyone may read, even without iCloud: the city, the court and the bare facts ("so-so", "too much sand"), with no name. To count each person once per court, it carries a short hash of the person's iCloud identifier together with the court, which cannot be traced back to them and differs on every court. The card then says what players report, from marks of the last 120 days.

## What I'd tell myself at the start

- **Open data is enough, but it needs a second look.** OpenStreetMap, the cadastre, city inventories and official photos cover almost everything. What they lack is mostly what changed last year.
- **Keep the hand-checked layer separate.** One `overrides.json` per city survives every rebuild and every new OSM extract, and an unknown field stops the build instead of hiding a typo.
- **Measure your projection.** Barcelona hid a four-degree error that only Madrid showed.
- **Name files by their content.** It made a CDN's two stale minutes harmless.
- **Say when you guessed.** A court marked as a guess, with a way to put it right, gets corrected. A guess that looks like a fact does not.
- **Let users fix the data, but read it first.** A one-tap form gets corrections that an email never would, and a check on the Mac keeps one person's mistake off everyone's map.

Pista Sol is [free on the App Store](https://apps.apple.com/app/id6845448587), and the city data it downloads is on [GitHub](https://github.com/iodiot/pistasol).
