"""The line of writing inlaid round Mughal arches, as outlines for viewer/src/writing.ts.

    pip install uharfbuzz fonttools brotli
    npm pack @fontsource/amiri            # Amiri by Khaled Hosny and others, SIL Open Font License 1.1
    python library/make/writing.py package/files/amiri-arabic-700-normal.woff2

It shapes the verses (joined letters, marks in their places), makes them half as tall again, and writes LETTERS in writing.ts."""
import io
import re
import sys
from pathlib import Path

import uharfbuzz as hb
from fontTools.pens.recordingPen import RecordingPen
from fontTools.ttLib import TTFont

# Ya Sin (36), 1 to 7: what begins the band round the arches of the Taj Mahal
VERSES = ("يس وَالْقُرْآنِ الْحَكِيمِ إِنَّكَ لَمِنَ الْمُرْسَلِينَ عَلَى صِرَاطٍ مُسْتَقِيمٍ تَنْزِيلَ الْعَزِيزِ الرَّحِيمِ "
          "لِتُنْذِرَ قَوْمًا مَا أُنْذِرَ آبَاؤُهُمْ فَهُمْ غَافِلُونَ لَقَدْ حَقَّ الْقَوْلُ عَلَى أَكْثَرِهِمْ فَهُمْ لَا يُؤْمِنُونَ ")
LINE, HIGH, TALLER, FOOT = 16, 256, 1.5, .36  # the picture's length in heights, its height in dots, the letters' stretch, where the line they stand on lies


def outlines(file: str) -> tuple[list, float]:
    font = TTFont(file)
    font.flavor, raw = None, io.BytesIO()
    font.save(raw)
    shaper, line = hb.Font(hb.Face(raw.getvalue())), hb.Buffer()
    line.add_str(VERSES)
    line.guess_segment_properties()
    hb.shape(shaper, line)
    assert all(g.codepoint for g in line.glyph_infos), "the font lacks a letter"
    out, x = [], 0
    for glyph, at in zip(line.glyph_infos, line.glyph_positions):
        pen = RecordingPen()
        shaper.draw_glyph_with_pen(glyph.codepoint, pen)
        out += [(op, [(q[0] + x + at.x_offset, q[1] + at.y_offset) for q in points]) for op, points in pen.value]
        x += at.x_advance
    return out, x


def path(strokes: list, wide: float) -> str:
    k = LINE * HIGH / wide
    out, last, start = [], (0, 0), (0, 0)
    for op, points in strokes:
        if op == "closePath":
            out.append("z")
            last = start
            continue
        points = [(round(x * k), round(HIGH * (1 - FOOT) - y * k * TALLER)) if op != "qCurveTo" else (x * k, HIGH * (1 - FOOT) - y * k * TALLER) for x, y in points]
        if op == "qCurveTo":  # between two points off the curve lies one on it
            ends = [tuple((u + v) / 2 for u, v in zip(a, b)) for a, b in zip(points[:-2], points[1:-1])] + [points[-1]]
            parts = [("q", [tuple(map(round, a)), tuple(map(round, b))]) for a, b in zip(points[:-1], ends)]
        else:
            parts = [({"moveTo": "m", "lineTo": "l", "curveTo": "c"}[op], points)]
        for letter, to in parts:
            steps = [v for q in to for v in (q[0] - last[0], q[1] - last[1])]
            out.append(letter + "".join(str(v) if v < 0 or not i else f" {v}" for i, v in enumerate(steps)))
            last = to[-1]
            start = last if letter == "m" else start
    return "".join(out)


if __name__ == "__main__":
    page = Path(__file__).parents[2] / "viewer/src/writing.ts"
    page.write_text(re.sub(r"const LETTERS = '[^']*'", f"const LETTERS = '{path(*outlines(sys.argv[1]))}'", page.read_text("utf8")), "utf8")
