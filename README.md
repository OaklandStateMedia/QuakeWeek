# QuakeWeek

A live map of recent earthquakes around the world, built on USGS data. See the last hour, 24 hours, 7 days or 30 days of activity at a glance, with plate boundaries and mapped active faults for context.

**Live site:** https://quakeweek.fyi

QuakeWeek started years ago as a small coding project and grew into a tool I check regularly. It is a static site: plain HTML, CSS and JavaScript, no build step and no server code.

## Features

- **Live data** from the USGS earthquake feed, refreshed every 5 minutes while the page is open
- **Time periods:** last hour, 24 hours, 7 days (default) or 30 days
- **Summary stats:** earthquake count, number at magnitude 4.5 or higher, strongest quake, average magnitude and most active region
- **Activity chart** showing when quakes happened across the chosen period
- **Filters:** minimum magnitude slider and place search, with sorting by most recent or strongest
- **Color by magnitude or depth**, with circle size scaled to magnitude
- **Plate boundaries** (dashed lines) and **mapped active faults** (solid lines, visible when zoomed in), each with a toggle
- **Popups** with magnitude, depth, local time, "felt it" reports, tsunami and PAGER flags, and a link to the USGS event page
- **Near me:** limits the map and list to quakes within 500 km of your location
- **Light, dark and auto themes** that switch the map basemap as well as the interface
- **Shareable links** that capture the current view, filters and open popup
- **Embed mode** for putting the map on another site
- **Mobile friendly**, with a back-to-top button on the list

## How it works

The page fetches the USGS GeoJSON feed directly in the browser and draws it with [MapLibre GL JS](https://maplibre.org/). Earthquakes are a single GPU-rendered circle layer, so even the 30-day view stays smooth. Basemaps are vector tiles of OpenStreetMap data from [OpenFreeMap](https://openfreemap.org/), with separate light and dark styles. Fault lines are loaded from a local `faults.json` file. Plate boundaries are fetched from a public GeoJSON dataset.

Nothing is stored or sent anywhere. "Near me" uses your browser's location on your device only, to filter the list.

## Project structure

| File | Purpose |
| --- | --- |
| `index.html` | Page structure, sidebar and About dialog |
| `style.css` | Layout, colors (CSS variables at the top), light and dark themes |
| `logic.js` | Data loading, filters, stats, chart, list, map layers, theme, sharing |
| `faults.json` | Simplified active-fault lines (see Data sources) |
| `faults.js` | The same fault data as a script, used only when the page is opened as a local file |

## Run it locally

Opening `index.html` straight from a folder works for most things, but some features (Near me, Copy link) need a secure origin. For full testing, serve the folder:

```
python3 -m http.server 8000
```

Then visit `http://localhost:8000`.

## URL parameters

The page state lives in the URL hash, so any view can be shared or bookmarked. You can also write these by hand.

| Parameter | Values | Example |
| --- | --- | --- |
| `p` | `hour`, `day`, `week`, `month` (default `week`) | `p=day` |
| `m` | Minimum magnitude, 0 to 7 (default 1) | `m=4.5` |
| `c` | `depth` to color by depth | `c=depth` |
| `s` | `mag` to sort by strongest | `s=mag` |
| `q` | Place search text | `q=alaska` |
| `pl` | `0` to hide plate boundaries | `pl=0` |
| `fl` | `0` to hide fault lines | `fl=0` |
| `v` | Map view as `lat,lon,zoom` | `v=37.65,-122.05,8` |
| `id` | USGS event id to open its popup | `id=nc12345678` |
| `embed` | `1` for embed mode | `embed=1` |
| `debug` | `1` to show a status box on the map | `debug=1` |

Example: `https://quakeweek.fyi/#p=day&m=3&v=37.65,-122.05,8`

## Embedding

The **Copy embed code** button in the sidebar generates an iframe for the current view. By hand:

```html
<iframe src="https://quakeweek.fyi/#embed=1&p=week&m=2.5"
        title="Live earthquake map" width="100%" height="480"
        style="border:0;border-radius:8px" loading="lazy"></iframe>
```

Embed mode hides the sidebar and shows a compact bar with the count, strongest quake, legend and a link to the full map. Embedding works as long as the host does not send an `X-Frame-Options` header or restrictive `frame-ancestors` policy.

## Customizing

- **Page and sidebar styling:** `style.css`. Colors are CSS variables at the top. Dark theme values appear twice (the `data-theme` rule and the `prefers-color-scheme` block), so change both.
- **Map styling:** `logic.js`. Look for `MAG_COLORS` and `DEPTH_COLORS` (quake colors), `radius()` (circle size), `addFaults()` (fault lines), `addPlates()` (plate lines) and `STYLES` (basemap URLs).
- After editing, bump the `?v=` numbers on the script and stylesheet links in `index.html` so browsers fetch the new files.

## Deploying

Any static host works. This site runs on GitHub Pages: push the files to a public repo, enable Pages from the `main` branch, and add a custom domain with a CNAME record. Cloudflare Pages and Netlify are alternatives. The site must be served over HTTPS for Near me and Copy link to work.

## Data sources and credits

- **Earthquakes:** [USGS Earthquake Hazards Program](https://earthquake.usgs.gov/earthquakes/feed/). USGS data is public. Preliminary data is often revised.
- **Basemap:** © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors, served by [OpenFreeMap](https://openfreemap.org/). Keep the on-map attribution in place.
- **Map library:** [MapLibre GL JS](https://maplibre.org/) (BSD-3-Clause).
- **Plate boundaries:** the PB2002 plate model (Bird, 2003), loaded from the [fraxen/tectonicplates](https://github.com/fraxen/tectonicplates) repository. Check that repository for its terms.
- **Active faults:** [GEM Global Active Faults Database](https://github.com/GEMScienceTools/gem-global-active-faults), licensed CC BY-SA 4.0. `faults.json` is a derivative: the harmonized dataset with coordinates rounded to about 100 m, lines simplified, and names cleaned and shortened. Because of the share-alike license, `faults.json` and `faults.js` remain under CC BY-SA 4.0. Fault traces are approximate and not suitable for site-specific or safety decisions.

## Limitations

QuakeWeek is not an alert system and provides no official notice, advice or emergency information. For emergencies, use official alerts and local emergency services. Earthquake locations and magnitudes are preliminary and can change, and a quake that appears near a mapped fault is not necessarily on it.

## How it was made

The original basic web app was extended through a long back-and-forth with Claude AI: feature requests, design guidance, debugging and testing. The code is plain HTML, CSS and JavaScript so it stays easy to read and change.

## Contact

Comments, questions or feedback: hello@oaklandstatemedia.net

## License

- **Code and documentation:** [MIT License](LICENSE).
- **Fault data (`faults.json`, `faults.js`):** CC BY-SA 4.0, derived from the GEM Global Active Faults Database. See [LICENSE-DATA.md](LICENSE-DATA.md) for attribution and the changes made.
- **Everything else** (USGS data, OpenStreetMap, MapLibre, fonts and so on) keeps its own license. See [NOTICE.md](NOTICE.md).
