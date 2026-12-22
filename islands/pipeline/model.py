"""The in-memory record each stage fills in before content.json is assembled."""

from dataclasses import dataclass, field
from pathlib import Path
from typing import Optional

from .config import SelectionRow


@dataclass
class Asset:
    sel: SelectionRow
    path: Path  # absolute path in the private archive (never written to content.json)
    sha256: str = ""
    bytes: int = 0
    exif: dict = field(default_factory=dict)  # normalised by exif.normalise()
    id: str = ""
    width: int = 0
    height: int = 0
    time: Optional[dict] = None
    location: Optional[dict] = None
    heading_deg: Optional[float] = None
    heading_source: str = "none"
    palette: list = field(default_factory=list)
    renditions: Optional[dict] = None
    same_frame_as: list = field(default_factory=list)
    errors: list = field(default_factory=list)

    @property
    def trip(self) -> str:
        return self.sel.trip
