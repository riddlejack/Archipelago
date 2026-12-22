"""Local curation page: a tool for Jack, never a public surface.

    tools/curation/curate.sh            (or: PIPELINE_MODULE=pipeline.curate pipeline/run.sh)

serves http://127.0.0.1:8770/ from this machine only. The page lists every
photo in content.json with its thumbnail, place, date, the curation currently
applied in content.json, and the marks in review.csv. Marking a photo writes
review.csv and nothing else; content.json changes only when pipeline/run.sh
runs again and applies the marks. The server reads content.json, review.csv
and the renditions listed in content.json; it never reads the private archive.
"""
