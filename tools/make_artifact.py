"""Builds the preview copy of Sleepier for a Claude artifact.

The artifact viewer supplies its own page skeleton and cannot run service workers or
load the manifest and icons, so this keeps only the title, the styles and the body of
index.html, and drops the block marked site-only.

Run from the repo root:  python3 tools/make_artifact.py [output path]
The default output is artifact.html, which git ignores."""
import pathlib, re, sys

root = pathlib.Path(__file__).resolve().parent.parent
src = (root / "index.html").read_text()

title = re.search(r"<title>[^<]*</title>", src).group(0)
style = re.search(r"<style>[\s\S]*?</style>", src).group(0)
body = re.search(r"<body>\n([\s\S]*?)\n</body>", src).group(1)
body, cut = re.subn(r"[ \t]*/\* site-only:start[\s\S]*?/\* site-only:end \*/\n", "", body)
if cut != 1:
    sys.exit("expected exactly one site-only block in index.html, found %d" % cut)

out = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else root / "artifact.html"
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(
    '<meta charset="utf-8">\n'
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">\n'
    '<meta name="claude:viewport-fit-sides" content="cover">\n'
    + title + "\n" + style + "\n\n" + body + "\n"
)
print("wrote", out, out.stat().st_size, "bytes")
