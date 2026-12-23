"""Which species people have recorded round a place: the Global Biodiversity Information Facility (no key).

Museums, surveys and millions of walkers with a phone put what they saw there, with the spot and the day. It cannot say how many
animals there are, only which kinds are met and how often one is written down against another."""

from __future__ import annotations

from typing import NamedTuple

from .. import net

API = "https://api.gbif.org/v1"
CREDIT = ("Species records from GBIF.org, the Global Biodiversity Information Facility, and the people who made them", "https://www.gbif.org/")
GROUPS = {"birds": 212, "mammals": 359, "plants": 7707728}  # their keys in GBIF's backbone; plants are those with sap (Tracheophyta)


class Kind(NamedTuple):
    name: str  # scientific, without its author
    common: str  # English, or empty
    family: str
    count: int


def seen(lat: float, lon: float, group: str, month: int | None = None, km: float = 25, most: int = 120) -> list[Kind]:
    """The species recorded within `km` of a spot since 1990, the most recorded first. With `month`, only in it and the months
    either side. An empty list means that nobody wrote any down; when GBIF cannot be reached this raises net.Unavailable."""
    q = dict(taxonKey=GROUPS[group], geoDistance=f"{lat:.2f},{lon:.2f},{km:g}km", year="1990,2100", hasGeospatialIssue="false", occurrenceStatus="PRESENT",
             basisOfRecord=["HUMAN_OBSERVATION", "MACHINE_OBSERVATION", "OBSERVATION"], limit=0, facet="speciesKey", facetLimit=most)
    if group == "plants":  # a pressed plant has its place on the label
        q["basisOfRecord"] = [*q["basisOfRecord"], "PRESERVED_SPECIMEN"]
    if month:
        q["month"] = [(month + d - 1) % 12 + 1 for d in (-1, 0, 1)]
    found = net.get_json(f"{API}/occurrence/search", params=q) or {}
    counts = [(c["name"], int(c["count"])) for f in found.get("facets") or [] for c in f.get("counts") or []]

    def name(kc):
        try:
            s = net.get_json(f"{API}/species/{kc[0]}", missing_ok=True) or {}
        except net.Unavailable:  # one name lost is no reason to lose the rest
            return None
        latin = s.get("canonicalName") or s.get("species")
        return Kind(latin, s.get("vernacularName") or "", s.get("family") or "", kc[1]) if latin else None
    return [k for k in net.many(name, counts, workers=6) if k]
