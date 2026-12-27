"""
Builds the two web fonts and the outlines for the 3D name.

    pip install fonttools brotli uharfbuzz
    python3 tools/build-type.py

Science Gothic is a variable font, so every weight of a letter has the same points in the same order.
That lets the 3D letters morph from heavy to light without rebuilding their geometry: we store each
outline twice, once per weight, and blend between them at runtime.
"""
import io, json, math, os
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools import subset
import uharfbuzz as hb

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SG = f"{ROOT}/node_modules/@fontsource-variable/science-gothic/files/science-gothic-latin-full-normal.woff2"
MM = f"{ROOT}/node_modules/@fontsource-variable/martian-mono/files/martian-mono-latin-standard-normal.woff2"
OUT = f"{ROOT}/src/assets/fonts"

TEXT = "".join(chr(c) for c in range(0x20, 0x7F)) + "\u00a0\u00b7\u00d7\u00e9\u2013\u2014\u2018\u2019\u201c\u201d\u2026\u2190\u2191\u2192\u2193\u2197\u2212"


def web_font(src, dst, limits):
    f = TTFont(src)
    opt = subset.Options()
    opt.flavor = "woff2"
    opt.layout_features = ["kern", "liga", "calt", "ccmp", "locl", "mark", "tnum", "zero"]
    opt.name_IDs = ["*"]
    s = subset.Subsetter(opt)
    s.populate(text=TEXT)
    s.subset(f)
    f = instancer.instantiateVariableFont(f, limits)
    f.flavor = "woff2"
    f.save(dst)
    have = f.getBestCmap()
    print(os.path.basename(dst), os.path.getsize(dst) // 1024, "KB", "missing:", [c for c in TEXT if ord(c) not in have])


def contours(glyf, name):
    """On/off-curve points of a glyph as explicit quadratic segments."""
    g = glyf[name]
    coords, ends, flags = g.getCoordinates(glyf)
    out, start = [], 0
    for e in ends:
        pts = [(coords[i][0], coords[i][1], flags[i] & 1) for i in range(start, e + 1)]
        start = e + 1
        # insert the implied on-curve points
        full = []
        for i, p in enumerate(pts):
            q = pts[(i + 1) % len(pts)]
            full.append(p)
            if not p[2] and not q[2]:
                full.append(((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 1))
        k = next(i for i, p in enumerate(full) if p[2])
        full = full[k:] + full[:k]
        segs, i = [], 0
        while i < len(full):
            a = full[i]
            b = full[(i + 1) % len(full)]
            if b[2]:
                segs.append((a[:2], None, b[:2]))
                i += 1
            else:
                c = full[(i + 2) % len(full)]
                segs.append((a[:2], b[:2], c[:2]))
                i += 2
        out.append(segs)
    return out


def build_layout(lines, light, stretch=1.0, n=4):
    out = {"lines": []}
    for text, heavy in lines:
        insts = []
        for loc in (heavy, {**heavy, **light}):
            f = instancer.instantiateVariableFont(TTFont(SG), {**loc, "slnt": 0})
            f.flavor = None
            buf = io.BytesIO()
            f.save(buf)
            insts.append((f, hb.Font(hb.Face(buf.getvalue()))))
        letters = []
        shaped = []
        for f, font in insts:
            b = hb.Buffer()
            b.add_str(text)
            b.guess_segment_properties()
            hb.shape(font, b, {"kern": True})
            shaped.append([p.x_advance for p in b.glyph_positions])
        cap = insts[0][0]["OS/2"].sCapHeight or 1400
        for i, ch in enumerate(text):
            cs = []
            name = insts[0][0].getBestCmap()[ord(ch)]
            ch_h = contours(insts[0][0]["glyf"], name)
            ch_l = contours(insts[1][0]["glyf"], insts[1][0].getBestCmap()[ord(ch)])
            assert [len(c) for c in ch_h] == [len(c) for c in ch_l], ch
            for a, b in zip(ch_h, ch_l):
                curved = [(s[1] is not None) or (r[1] is not None) for s, r in zip(a, b)]
                keep = [not (s[0] == s[2] and r[0] == r[2]) for s, r in zip(a, b)]
                a = [s for s, k in zip(a, keep) if k]
                b = [s for s, k in zip(b, keep) if k]
                curved = [s for s, k in zip(curved, keep) if k]
                # a degenerate segment in one weight still needs its points in the other
                pa, pb = [], []
                for s, r, cur in zip(a, b, curved):
                    steps = n if cur else 1
                    for k in range(steps):
                        t = k / steps
                        for seg, dst in ((s, pa), (r, pb)):
                            p0, p1, p2 = seg
                            if p1 is None:
                                dst.append((p0[0] + (p2[0] - p0[0]) * t, p0[1] + (p2[1] - p0[1]) * t))
                            else:
                                u = 1 - t
                                dst.append((u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]))
                q = lambda ps: [round(v, 4) for p in ps for v in (p[0] / cap, p[1] * stretch / cap)]
                cs.append({"h": q(pa), "l": q(pb)})
            letters.append({"ch": ch, "adv": [round(shaped[0][i] / cap, 4), round(shaped[1][i] / cap, 4)], "c": cs})
        out["lines"].append(letters)
        print(text, heavy, "width/cap:", [round(sum(s) / cap, 2) for s in shaped], "points:", sum(len(c["h"]) // 2 for l in letters for c in l["c"]))
    out["cap"] = stretch
    return out


web_font(SG, f"{OUT}/science-gothic.woff2", {"CTRS": 0, "slnt": 0, "wdth": (60, 200), "wght": (100, 900)})
web_font(MM, f"{OUT}/martian-mono.woff2", {"wdth": 87.5, "wght": (300, 700)})

type3d = {
    # Landscape: extended cut, two lines justified to the same width.
    "wide": build_layout(
        [("JOTHIR", {"wdth": 126, "wght": 860, "CTRS": 0}), ("HARISHH", {"wdth": 102, "wght": 860, "CTRS": 0})],
        {"wght": 100},
    ),
    # Portrait: ultra-condensed cut pulled tall. The contrast axis thins the horizontals first, so the
    # stretch brings them back to match the verticals.
    "tall": build_layout(
        [("JOTHIR", {"wdth": 50, "wght": 640, "CTRS": 62}), ("HARISHH", {"wdth": 50, "wght": 640, "CTRS": 62})],
        {"wght": 100, "CTRS": 0},
        stretch=2.6,
    ),
}
dst = f"{ROOT}/src/gl/type/glyphs.json"
json.dump(type3d, open(dst, "w"), separators=(",", ":"))
print("glyphs.json", os.path.getsize(dst) // 1024, "KB")
