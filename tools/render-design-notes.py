"""Publish the Markdown cited by the illustrated design record as static HTML."""
import json
import posixpath
import subprocess
import tempfile
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

ROOT = Path(__file__).resolve().parents[1]
SOURCES = {
    "docs/PARCEL4_DESIGN_RECORD.md": ("parcel-4", "Parcel 4 decision record"),
    "docs/DESIGN_HISTORY.md": ("history", "Design chronology"),
    "docs/DESIGN_RATIONALE.md": ("rationale", "Architectural rationale"),
    "docs/SIMULATION.md": ("simulation", "Encounter study methods"),
    "docs/AUTHORSHIP.md": ("authorship", "Authorship and collaboration"),
    "references/Poly_Nation_Copilot_Brief.md": ("early-brief", "Early model brief"),
    "COPILOT.md": ("modelling-history", "Modelling history"),
    "CHANGELOG.md": ("changes", "Project changelog"),
}

TEMPLATE = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>$title$ | Poly Nation</title>
<link rel="icon" href="../favicon.png">
<link rel="stylesheet" href="../assets/styles/design-record.css">
</head>
<body class="record">
<a class="record-skip" href="#content">Skip to the text</a>
<header class="record-masthead">
  <a class="record-wordmark" href="../index.html">Poly Nation</a>
  <a href="../Design_Record.html#recordSources">Back to the illustrated record</a>
</header>
<div class="record-layout">
  <aside class="record-sidebar">
    <nav class="notes-navigation" aria-label="Contents">
      <h2>On this page</h2>
$if(table-of-contents)$
      $table-of-contents$
$else$
      <a href="#content">$title$</a>
$endif$
    </nav>
  </aside>
  <main id="content" class="notes-content">
    <h1>$title$</h1>
    $body$
  </main>
</div>
</body>
</html>
"""


def render_link(target, source):
    url = urlsplit(target)
    if not url.path or url.scheme or url.netloc or url.path.startswith("/"):
        return target
    path = posixpath.normpath(posixpath.join(posixpath.dirname(source), url.path))
    if path in SOURCES:
        path = SOURCES[path][0] + ".html"
    elif path.endswith(".md") and (ROOT / path).is_file():
        return urlunsplit(("https", "github.com", "/heyvian/poly-nation/blob/main/" + path,
                          url.query, url.fragment))
    else:
        path = "../" + path
    return urlunsplit(("", "", path, url.query, url.fragment))


def rewrite_links(node, source):
    if isinstance(node, dict):
        if node.get("t") in ("Link", "Image"):
            target = node["c"][2]
            target[0] = render_link(target[0], source)
        for value in node.values():
            rewrite_links(value, source)
    elif isinstance(node, list):
        for value in node:
            rewrite_links(value, source)


def main():
    destination = ROOT / "record"
    destination.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as temporary:
        template = Path(temporary) / "template.html"
        template.write_text(TEMPLATE, encoding="utf-8")
        for source, (slug, title) in SOURCES.items():
            result = subprocess.run(
                ["pandoc", "--from=gfm-raw_html", "--to=json", str(ROOT / source)],
                text=True, capture_output=True, check=True,
            )
            document = json.loads(result.stdout)
            blocks = document["blocks"]
            if blocks and blocks[0]["t"] == "Header" and blocks[0]["c"][0] == 1:
                del blocks[0]
            rewrite_links(document, source)
            subprocess.run(
                ["pandoc", "--from=json", "--to=html5", "--standalone", "--table-of-contents",
                 "--toc-depth=2", "--template", str(template), "--metadata", f"title={title}",
                 "--output", str(destination / (slug + ".html"))],
                input=json.dumps(document), text=True, check=True,
            )


if __name__ == "__main__":
    main()
