# hero-photos-2: candidate food photos for the landing hero mockup

8 December 2026 · Downloads folder only · no app changes, no git commands, no server touched. The only repo file written is this report.

## 0. Flags

- **Nothing in the prompt arrived garbled. No two instructions conflict.**
- **How the photos were fetched:** option A, as you chose. Each photo's public page on unsplash.com was read (by a web-fetch agent) for its photographer, its licence line and the main image's `images.unsplash.com` address. The image was then downloaded at `?w=1400&q=85`.
  - The official `/download` endpoint stays blocked by Unsplash's bot check (hero-photos-1). Downloads made this way don't count on Unsplash's side.
  - Every kept photo's page reads **"Free to use under the Unsplash License"**. None is Unsplash+, and none was a sponsored listing.
- **Dough balls were dropped,** as you asked.

## 1. Result per dish

63 photos were downloaded and every one was judged by eye: 61 judged on contact sheets, plus larger previews and crops where an edge or overlap was close. **15 qualified and were kept; 48 are in `rejected/`.**

| Dish | Kept | Files, best first |
|---|---|---|
| Margherita | **3** | `margherita-1` (Inna Gurina: dark floured background, basil, the cleanest), `-2` (Phillip Goldsberry: round metal tray on wooden slats), `-3` (Louis Hansel: white plate on terrazzo; cutlery and a glass beside, not touching) |
| Pepperoni | **2** | `pepperoni-1` (Husien Bisky: round board on black), `-2` (David Foodphototasty: round board on light grey) |
| Veggie | **3** | `veggie-1` (Sahal Hameed: round board on black), `-2` (Zayed Ahmed Zadu: round board on wood; vegetables around, none on it), `-3` (Ayla Meinberg: on paper over a round board) |
| Special | **2** | `special-1` (David Foodphototasty: ham and mushroom on a round board, light grey, matching `pepperoni-2`), `-2` (RUSU CIPRIAN: ham, onion and tomato on a round board, dark wood) |
| Four-cheese | **2** | `four-cheese-1` (Artem Mihailov: cleanly sliced cheese pizza on a round board, white marble), `-2` (georgia z: white pizza on dark wood) |
| Garlic bread | **3** | `garlic-bread-1` (Husien Bisky: round cheese-and-herb pizza bread, sliced, on a round board, dark), `-2` (Rodrigo Rodrigues: round cheese bread on a wooden board), `-3` (Valentin: herb-toasted bread slices on a white plate) |

No dish has fewer than 2, so the near-miss write-up the prompt asks for doesn't apply. For the three dishes with 2, here is what stopped a third:
- **Pepperoni:** the other 11 were angled (5), cropped by the frame (4), a single slice (1) or held up by hand (1).
- **Special:** the closest was a sausage pizza (Shourav Sheikh) on a **square** white board on orange, which fails "no board or a simple round board". Two others were whole and top-down but **touched or were cut by the frame** (a ham pizza by Fernando Andrade; a pepperoni-salami pizza on a round board by amin ramezani). The rest were angled, cropped, had a slice pulled out, or had herbs scattered across them.
- **Four-cheese:** two plain-topped pizzas on round boards against white (engin akyurt) were shot **at an angle**, not from above. Others were held in hand, cropped, or a different topping with other plates beside.

## 2. Caveats on the kept photos

- **Toppings aren't always the named dish:**
  - `four-cheese-2` is a white pizza with herbs and red pepper strips, not a strict quattro formaggi;
  - `garlic-bread-2` is a round cheese bread;
  - `garlic-bread-3` is herb-seasoned toast.

  No true top-down garlic bread exists among the free results. Most "garlic bread" photos were angled, cropped, in a pan, or in a branded Domino's box.
- **Small things to watch when cutting out:**
  - `veggie-2`: a green bean just touches the top of the crust;
  - `garlic-bread-1`: about 15px of space below the board;
  - `garlic-bread-2`: pale bread on light wood, so its contrast is the weakest of the set;
  - `veggie-3`: the pizza sits on a sheet of paper (white, so it still cuts out cleanly).
- **On a board or tray:** most pizzas sit on a round board or tray. "On no board or a simple round board or tray" allows that, so the cut-out can include the board or follow just the crust.

## 3. Files

`~/Downloads/hero-photos/`:
- **15 kept photos** (`<dish>-<n>.jpg`). All are real JPEGs of 287–785 KB, 1400px wide (at `w=1400&q=85`).
- **`credits.json`:** 15 entries of `{ file, dish, photoPage, photographer, licence: "Unsplash License" }`, kept files only.
- **`rejected/`:** the 48 other downloads, named `cand-<dish>-<photoID>.jpg`. Nothing was deleted.

## 4. Not done

- **Ten candidates were never downloaded,** because their photo pages answered "too many requests" before their licence could be read. They are pizzas, seen only in search results.
- **No further garlic-bread searches** beyond the eight run this time (garlic-bread overhead, flat lay, garlic butter bread, cheese garlic bread, pizza bread, flatbread top view, garlic baguette, garlic toast). Top-down garlic bread on Unsplash is very thin.
- **No cut-outs, recolouring or edits** were made; the files are as downloaded.
