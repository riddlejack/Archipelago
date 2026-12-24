# Wyoming island: data sources

Every sheet in `site/public/islands/wyoming/` and every number in `data/record.json` is written by `pipeline/wyoming_island.py` from these. Hashes and fetch dates are in the record's `sources`.

- **Ground heights** (`range-h.png`, `slab-h.png`, the gate's height, the snow model): USGS 3D Elevation Program, 1/3 arc-second DEM, tile `USGS_13_n44w111`. U.S. Geological Survey, public domain. https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/13/TIFF/current/n44w111/USGS_13_n44w111.tif (credit: https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits)
- **Glacier and snowfield outlines** (`range-snow.png`): OpenStreetMap, `natural=glacier`, by way of the Overpass API. © OpenStreetMap contributors, Open Database License 1.0. https://www.openstreetmap.org/copyright
- **Land cover** (`slab-cover.png`): ESA WorldCover 10 m 2021 v200, tile `ESA_WorldCover_10m_2021_v200_N42W111_Map`. © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium. CC BY 4.0. https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N42W111_Map.tif (https://doi.org/10.5281/zenodo.7254221). The Copernicus surface model was not used.
- **Peak names, coordinates and heights**: Wikidata (P625, P2044, P590), by way of `site/src/pages/lab/_wyoming-range.json`. CC0 1.0. https://www.wikidata.org/wiki/Wikidata:Licensing
- **Wind and cloud**: ERA5 reanalysis (Copernicus Climate Change Service) through the Open-Meteo Historical Weather API, by way of `site/src/pages/photography/wyoming/_weather.json`. Modelled, not measured. Weather data by Open-Meteo.com, CC BY 4.0. https://open-meteo.com/en/docs/historical-weather-api
- **The sun's place**: computed with astronomy-engine 2.1.19 (Don Cross), MIT licence. https://github.com/cosinekitty/astronomy
