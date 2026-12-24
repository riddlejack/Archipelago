"""The line of writing inlaid round Mughal arches, as outlines for viewer/src/writing.ts.

    pip install uharfbuzz fonttools brotli
    npm pack @fontsource/amiri            # Amiri by Khaled Hosny and others, SIL Open Font License 1.1
    python library/make/writing.py package/files/amiri-arabic-400-normal.woff2

It shapes the verses (joined letters, marks in their places), makes them half as tall again, and writes LETTERS in writing.ts."""
import io
import re
import sys
from pathlib import Path

import uharfbuzz as hb
from fontTools.pens.recordingPen import RecordingPen
from fontTools.ttLib import TTFont

# Ya Sin (36), 1 to 12: what begins the band round the arches of the Taj Mahal. There the calligrapher stacks the words in lines that cross; here verses 1 to 5
# stand below and 6 and 7 above them, with their long strokes run up between, then 8 below and 9 above, then 10 and 11 below and 12 above
ROWS = ((("يس وَالْقُرْآنِ الْحَكِيمِ إِنَّكَ لَمِنَ الْمُرْسَلِينَ عَلَى صِرَاطٍ مُسْتَقِيمٍ تَنْزِيلَ الْعَزِيزِ الرَّحِيمِ ", .28, .80),
         ("لِتُنْذِرَ قَوْمًا مَا أُنْذِرَ آبَاؤُهُمْ فَهُمْ غَافِلُونَ لَقَدْ حَقَّ الْقَوْلُ عَلَى أَكْثَرِهِمْ فَهُمْ لَا يُؤْمِنُونَ ", .60, .965)),
        (("إِنَّا جَعَلْنَا فِي أَعْنَاقِهِمْ أَغْلَالًا فَهِيَ إِلَى الْأَذْقَانِ فَهُمْ مُقْمَحُونَ ", .28, .80),
         ("وَجَعَلْنَا مِنْ بَيْنِ أَيْدِيهِمْ سَدًّا وَمِنْ خَلْفِهِمْ سَدًّا فَأَغْشَيْنَاهُمْ فَهُمْ لَا يُبْصِرُونَ ", .60, .965)),
        (("وَسَوَاءٌ عَلَيْهِمْ أَأَنْذَرْتَهُمْ أَمْ لَمْ تُنْذِرْهُمْ لَا يُؤْمِنُونَ إِنَّمَا تُنْذِرُ مَنِ اتَّبَعَ الذِّكْرَ وَخَشِيَ الرَّحْمَنَ بِالْغَيْبِ فَبَشِّرْهُ بِمَغْفِرَةٍ وَأَجْرٍ كَرِيمٍ ", .28, .80),
         ("إِنَّا نَحْنُ نُحْيِي الْمَوْتَى وَنَكْتُبُ مَا قَدَّمُوا وَآثَارَهُمْ وَكُلَّ شَيْءٍ أَحْصَيْنَاهُ فِي إِمَامٍ مُبِينٍ ", .60, .965)))
LINE, HIGH, EM = 9, 256, .46  # a strip's length in heights, its height in dots, the letters' size in heights
BODY, ALIF = .30, .70  # how high the round letters and the upright strokes of the font stand, in its own size


def outlines(file: str) -> list:
    """The strokes of all lines, in dots of the picture: strip under strip, two lines in each, laid out to just the strip's length."""
    font = TTFont(file)
    font.flavor, raw = None, io.BytesIO()
    font.save(raw)
    shaper, out = hb.Font(hb.Face(raw.getvalue())), []
    for i, words, foot, top in ((i, *q) for i, strip in enumerate(ROWS) for q in strip):
        line = hb.Buffer()
        line.add_str(words)
        line.guess_segment_properties()
        hb.shape(shaper, line)
        assert all(g.codepoint for g in line.glyph_infos), "the font lacks a letter"
        kx, em, x = LINE * HIGH / sum(a.x_advance for a in line.glyph_positions), shaper.face.upem, 0
        print(f"wide by {kx * em / HIGH / EM:.2f}")
        for glyph, at in zip(line.glyph_infos, line.glyph_positions):
            pen = RecordingPen()
            shaper.draw_glyph_with_pen(glyph.codepoint, pen)
            ys = [(q[1] + at.y_offset) / em for _, points in pen.value for q in points]

            def up(y: float) -> float:  # only what stands above the round letters is drawn out, as a calligrapher does
                return y * EM if y < BODY else BODY * EM + (y - BODY) * (top - foot - BODY * EM) / (ALIF - BODY)
            if at.x_advance or not ys:
                lift = [foot + up(y) for y in ys]
            else:  # a mark keeps its shape, and stays inside the band
                low, high = min(ys) * EM, max(ys) * EM
                at_y = min(max(foot + up((low + high) / 2 / EM), .03 + (high - low) / 2), .97 - (high - low) / 2)
                lift = [at_y + y * EM - (low + high) / 2 for y in ys]
            lift = iter(lift)
            out += [(op, [((q[0] + x + at.x_offset) * kx, HIGH * (i + 1 - next(lift))) for q in points]) for op, points in pen.value]
            x += at.x_advance
    return out


def path(strokes: list) -> str:
    out, last, start = [], (0, 0), (0, 0)
    for op, points in strokes:
        if op == "closePath":
            out.append("z")
            last = start
            continue
        points = [(round(x), round(y)) if op != "qCurveTo" else (x, y) for x, y in points]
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
    page.write_text(re.sub(r"const LETTERS = '[^']*'", f"const LETTERS = '{path(outlines(sys.argv[1]))}'", page.read_text("utf8")), "utf8")
