# Data license

The files `faults.json` and `faults.js` contain active fault traces derived from the GEM Global Active Faults Database. They are **not** covered by this repository's MIT license. They are licensed under **Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)**.

- License summary: https://creativecommons.org/licenses/by-sa/4.0/
- Full legal code: https://creativecommons.org/licenses/by-sa/4.0/legalcode

## Attribution

- **Title:** GEM Global Active Faults Database
- **Author:** GEM Foundation and the database's contributors
- **Source:** https://github.com/GEMScienceTools/gem-global-active-faults (project page: https://www.globalquakemodel.org/product/active-faults-database)
- **License:** CC BY-SA 4.0

See the GEM repository for its recommended citation.

## Changes made

The original dataset was modified for use on the web:

- The harmonized GeoJSON was reduced to line geometry plus a short name for each fault.
- Names were cleaned (for example, catalog suffixes such as "CFM" and "alt1" were removed, and "(No)" and "(So)" were expanded to "(north)" and "(south)").
- Coordinates were rounded to three decimal places (about 100 m) and lines were simplified.
- Slip rates, dip, rake, depth and other attributes were dropped.

The traces are approximate and are not suitable for site-specific, engineering or safety decisions. For authoritative data, use the original database.

## ShareAlike

If you adapt or redistribute these data files, you must keep this attribution, indicate your changes, and license your version under CC BY-SA 4.0 or a compatible license. The code in this repository is a separate work under the MIT License (see `LICENSE`).
