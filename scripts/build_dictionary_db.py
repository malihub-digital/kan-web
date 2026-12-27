#!/usr/bin/env python3
"""Construit la base publique optimisée data/dictionary.sqlite (+ .gz) pour kan-web.

- Exclut les sources non publiques (ex. djonmadafa_mali_corpus).
- Normalise les colonnes de recherche sans accents ni tons (bm_ascii, fr_ascii, nko_plain).
- Pré-transcode en N'Ko les entrées Bamadaba (Tier 1) qui n'ont pas de N'Ko natif,
  en marquant nko_status = 'attested' (natif) ou 'transcoded' (converti automatiquement).
- Indexe avec SQLite FTS5 pour une recherche instantanée (< 5 ms).
"""

from __future__ import annotations

import gzip
import importlib.util
import shutil
import sqlite3
import sys
import unicodedata
from pathlib import Path

SOURCE_DB = Path("/home/sylvain/Dev/control-center/bambara-corpus/extracted/bambara_extended.sqlite")
KAN_LATIN_TO_NKO = Path("/home/sylvain/Dev/kan/scripts/latin_to_nko.py")
OUT_DIR = Path("/home/sylvain/Dev/kan-web/data")
OUT_DB = OUT_DIR / "dictionary.sqlite"
OUT_GZ = OUT_DIR / "dictionary.sqlite.gz"

EXCLUDED_SOURCES = {"djonmadafa_mali_corpus"}

# Diacritiques tonals N'Ko (U+07EB..U+07F3)
NKO_TONE_MARKS = set(range(0x07EB, 0x07F4))


def strip_latin_accents(text: str) -> str:
    if not text:
        return ""
    s = unicodedata.normalize("NFD", text.lower())
    s = "".join(ch for ch in s if unicodedata.category(ch) != "Mn")
    s = (
        s.replace("ɔ", "o")
        .replace("ɛ", "e")
        .replace("ɲ", "ny")
        .replace("ŋ", "ng")
        .replace("œ", "oe")
        .replace("æ", "ae")
    )
    return " ".join(s.split())


def strip_nko_tones(text: str) -> str:
    if not text:
        return ""
    s = unicodedata.normalize("NFC", text)
    s = "".join(ch for ch in s if ord(ch) not in NKO_TONE_MARKS)
    return " ".join(s.split())


def first_gloss(fr: str) -> str:
    if not fr:
        return ""
    first = fr.split(";")[0].split(",")[0].strip()
    return strip_latin_accents(first)


def load_transcoder():
    spec = importlib.util.spec_from_file_location("latin_to_nko", KAN_LATIN_TO_NKO)
    mod = importlib.util.module_from_spec(spec)
    assert spec and spec.loader
    spec.loader.exec_module(mod)
    return mod.LatinToNkoConverter(use_db=False)


def main() -> None:
    if not SOURCE_DB.exists():
        sys.exit(f"Source DB introuvable : {SOURCE_DB}")

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    if OUT_DB.exists():
        OUT_DB.unlink()

    transcoder = load_transcoder()

    src = sqlite3.connect(f"file:{SOURCE_DB}?mode=ro", uri=True)
    src.row_factory = sqlite3.Row

    dst = sqlite3.connect(OUT_DB)
    dst.execute("PRAGMA journal_mode = OFF")
    dst.execute("PRAGMA synchronous = OFF")

    dst.executescript(
        """
        CREATE TABLE entries (
            id INTEGER PRIMARY KEY,
            bm_tonal TEXT NOT NULL,
            bm_ascii TEXT NOT NULL,
            fr TEXT NOT NULL DEFAULT '',
            fr_ascii TEXT NOT NULL DEFAULT '',
            fr_first_ascii TEXT NOT NULL DEFAULT '',
            en TEXT NOT NULL DEFAULT '',
            nko TEXT NOT NULL DEFAULT '',
            nko_plain TEXT NOT NULL DEFAULT '',
            nko_status TEXT NOT NULL DEFAULT 'none',
            pos TEXT NOT NULL DEFAULT '',
            tier INTEGER NOT NULL,
            source TEXT NOT NULL
        );

        CREATE INDEX idx_entries_bm_ascii ON entries(bm_ascii);
        CREATE INDEX idx_entries_fr_first_ascii ON entries(fr_first_ascii);
        CREATE INDEX idx_entries_nko_plain ON entries(nko_plain);
        CREATE INDEX idx_entries_tier ON entries(tier);

        CREATE VIRTUAL TABLE entries_fts USING fts5(
            bm_ascii,
            fr_ascii,
            nko_plain,
            content='entries',
            content_rowid='id',
            tokenize='unicode61'
        );
        """
    )

    rows_to_insert = []
    attested_count = 0
    transcoded_count = 0
    none_count = 0

    for row in src.execute(
        "SELECT id, bm_tonal, bm_plain, fr, en, nko_origin, pos, tier, source FROM entries"
    ):
        source = row["source"]
        if source in EXCLUDED_SOURCES:
            continue

        bm_tonal = unicodedata.normalize("NFC", (row["bm_tonal"] or "").strip())
        fr = unicodedata.normalize("NFC", (row["fr"] or "").strip())
        en = unicodedata.normalize("NFC", (row["en"] or "").strip())
        nko_origin = unicodedata.normalize("NFC", (row["nko_origin"] or "").strip())
        pos = (row["pos"] or "").strip()
        tier = int(row["tier"])

        if not bm_tonal and not fr and not nko_origin:
            continue

        if nko_origin:
            nko = nko_origin
            nko_status = "attested"
            attested_count += 1
        elif tier == 1 and bm_tonal:
            try:
                nko = unicodedata.normalize("NFC", transcoder.convert(bm_tonal).strip())
                nko_status = "transcoded" if nko else "none"
                if nko:
                    transcoded_count += 1
                else:
                    none_count += 1
            except Exception:
                nko = ""
                nko_status = "none"
                none_count += 1
        else:
            nko = ""
            nko_status = "none"
            none_count += 1

        bm_ascii = strip_latin_accents(bm_tonal)
        fr_ascii = strip_latin_accents(fr)
        fr_first_ascii = first_gloss(fr)
        nko_plain = strip_nko_tones(nko)

        rows_to_insert.append(
            (
                bm_tonal,
                bm_ascii,
                fr,
                fr_ascii,
                fr_first_ascii,
                en,
                nko,
                nko_plain,
                nko_status,
                pos,
                tier,
                source,
            )
        )

    dst.executemany(
        """
        INSERT INTO entries (
            bm_tonal, bm_ascii, fr, fr_ascii, fr_first_ascii, en,
            nko, nko_plain, nko_status, pos, tier, source
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        rows_to_insert,
    )

    dst.execute(
        """
        INSERT INTO entries_fts(rowid, bm_ascii, fr_ascii, nko_plain)
        SELECT id, bm_ascii, fr_ascii, nko_plain FROM entries
        """
    )
    dst.execute("INSERT INTO entries_fts(entries_fts) VALUES('optimize')")
    dst.commit()
    dst.execute("VACUUM")
    dst.close()
    src.close()

    with open(OUT_DB, "rb") as f_in, gzip.open(OUT_GZ, "wb", compresslevel=9) as f_out:
        shutil.copyfileobj(f_in, f_out)

    db_mb = OUT_DB.stat().st_size / (1024 * 1024)
    gz_mb = OUT_GZ.stat().st_size / (1024 * 1024)
    print(
        f"Built {OUT_DB} ({db_mb:.2f} MB) and {OUT_GZ} ({gz_mb:.2f} MB)\n"
        f"Total: {len(rows_to_insert)} entries | attested N'Ko: {attested_count} | "
        f"transcoded N'Ko: {transcoded_count} | no N'Ko: {none_count}"
    )


if __name__ == "__main__":
    main()
