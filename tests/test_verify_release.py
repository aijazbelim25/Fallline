"""Unit fixtures for archive/hash/path validation, not live app certification."""
from __future__ import annotations

from pathlib import Path
import hashlib
import shutil
import stat
import unittest
import uuid
import warnings
import zipfile

from scripts.verify_release import (
    MANAGED_SCRATCH,
    ArchiveVerificationError,
    canonical_json,
    ensure_managed_work_dir,
    inspect_archive,
    parse_manifest,
    extract_archive,
)


class ReleaseVerifierFixtureTests(unittest.TestCase):
    def setUp(self) -> None:
        self.folder = MANAGED_SCRATCH / f"verify-unit-{uuid.uuid4().hex}"
        self.folder.mkdir(parents=True, exist_ok=False)

    def tearDown(self) -> None:
        shutil.rmtree(self.folder, ignore_errors=True)

    @staticmethod
    def manifest_for(files: dict[str, bytes]) -> bytes:
        return ("".join(
            f"{hashlib.sha256(data).hexdigest()}  {name}\n"
            for name, data in sorted(files.items())
        )).encode("utf-8")

    def write_archive(self, entries: list[tuple[str, bytes | zipfile.ZipInfo]]) -> Path:
        path = self.folder / "release.zip"
        with zipfile.ZipFile(path, "w", compression=zipfile.ZIP_DEFLATED) as archive:
            with warnings.catch_warnings():
                warnings.simplefilter("ignore", UserWarning)
                for name, value in entries:
                    if isinstance(value, zipfile.ZipInfo):
                        archive.writestr(value, b"link-target")
                    else:
                        archive.writestr(name, value)
        return path

    def valid_archive(self) -> Path:
        files = {".gitignore": b"node_modules/\n", "index.html": b"<!doctype html>"}
        entries = [(f"Fallline/{name}", data) for name, data in files.items()]
        entries.append(("Fallline/MANIFEST.sha256", self.manifest_for(files)))
        return self.write_archive(entries)

    def test_valid_manifest_hashes_all_regular_files_and_allows_root_gitignore(self) -> None:
        info = inspect_archive(self.valid_archive())
        self.assertEqual(info.files, (".gitignore", "index.html"))
        self.assertEqual(set(info.manifest), set(info.files))

    def test_manifest_rejects_malformed_duplicate_and_missing_rows(self) -> None:
        with self.assertRaisesRegex(ArchiveVerificationError, "manifest line"):
            parse_manifest(b"not-a-sha  index.html\n", {"index.html"})
        digest = hashlib.sha256(b"x").hexdigest()
        with self.assertRaisesRegex(ArchiveVerificationError, "duplicate"):
            parse_manifest(f"{digest}  index.html\n{digest}  index.html\n".encode(), {"index.html"})
        with self.assertRaisesRegex(ArchiveVerificationError, "not present"):
            parse_manifest(f"{digest}  missing.js\n".encode(), {"index.html"})

        with self.assertRaisesRegex(ArchiveVerificationError, "colon"):
            parse_manifest(f"{digest}  folder/file:stream\n".encode(), {"folder/file:stream"})

    def test_archive_rejects_unlisted_files_and_hash_mismatches(self) -> None:
        files = {"index.html": b"actual"}
        manifest = f"{hashlib.sha256(b'other').hexdigest()}  index.html\n".encode()
        mismatch = self.write_archive([
            ("Fallline/index.html", files["index.html"]),
            ("Fallline/MANIFEST.sha256", manifest),
        ])
        with self.assertRaisesRegex(ArchiveVerificationError, "hash mismatch"):
            inspect_archive(mismatch)

        unlisted = self.write_archive([
            ("Fallline/index.html", b"actual"),
            ("Fallline/extra.txt", b"not listed"),
            ("Fallline/MANIFEST.sha256", self.manifest_for(files)),
        ])
        with self.assertRaisesRegex(ArchiveVerificationError, "not listed"):
            inspect_archive(unlisted)

    def test_archive_rejects_traversal_duplicates_symlinks_and_private_paths(self) -> None:
        cases = [
            ("Fallline/../outside", b"bad"),
            ("Fallline\\..\\outside", b"bad"),
            ("/Fallline/index.html", b"bad"),
            ("Fallline/C:/drive/escape.txt", b"bad"),
            ("Fallline/.env", b"bad"),
            ("Fallline/docs/.hidden", b"bad"),
        ]
        for name, data in cases:
            with self.subTest(name=name):
                with self.assertRaises(ArchiveVerificationError):
                    inspect_archive(self.write_archive([(name, data)]))

        duplicate = self.write_archive([
            ("Fallline/index.html", b"one"),
            ("Fallline/index.html", b"two"),
        ])
        with self.assertRaisesRegex(ArchiveVerificationError, "duplicate"):
            inspect_archive(duplicate)

        link = zipfile.ZipInfo("Fallline/index.html")
        link.create_system = 3
        link.external_attr = (stat.S_IFLNK | 0o777) << 16
        symlink = self.write_archive([("Fallline/index.html", link)])
        with self.assertRaisesRegex(ArchiveVerificationError, "symlink"):
            inspect_archive(symlink)

    def test_archive_rejects_case_insensitive_duplicate_names(self) -> None:
        archive = self.write_archive([
            ("Fallline/index.html", b"one"),
            ("Fallline/INDEX.html", b"two"),
        ])
        with self.assertRaisesRegex(ArchiveVerificationError, "duplicate"):
            inspect_archive(archive)

    def test_archive_rejects_windows_drive_segments_inside_root(self) -> None:
        name = "C:/drive/escape.txt"
        data = b"outside on Windows"
        archive = self.write_archive([(f"Fallline/{name}", data)])
        with self.assertRaisesRegex(ArchiveVerificationError, "colon"):
            inspect_archive(archive)

    def test_extract_accepts_an_already_allocated_isolated_directory(self) -> None:
        files = {
            "scripts/serve.mjs": b"server",
            "dist/index.html": b"<!doctype html>",
        }
        archive = self.write_archive(
            [(f"Fallline/{name}", data) for name, data in files.items()]
            + [("Fallline/MANIFEST.sha256", self.manifest_for(files))]
        )
        info = inspect_archive(archive)
        destination = self.folder / "isolated"
        destination.mkdir()
        root = extract_archive(archive, destination, info)
        self.assertEqual((root / "dist/index.html").read_bytes(), b"<!doctype html>")

    def test_work_directory_must_be_inside_managed_scratch(self) -> None:
        nested = self.folder / "nested"
        self.assertEqual(ensure_managed_work_dir(nested), nested.resolve())
        with self.assertRaisesRegex(ArchiveVerificationError, "managed scratch"):
            ensure_managed_work_dir(Path.home())

    def test_canonical_json_is_stable_for_key_order(self) -> None:
        self.assertEqual(canonical_json({"b": 2, "a": [1, {"d": 4, "c": 3}]}),
                         canonical_json({"a": [1, {"c": 3, "d": 4}], "b": 2}))


if __name__ == "__main__":
    unittest.main()
