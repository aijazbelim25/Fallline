"""Packaging tests use isolated synthetic file fixtures, not application evidence."""
import importlib.util
from pathlib import Path
import tempfile
import unittest
import zipfile

ROOT = Path(__file__).resolve().parents[1]
SPEC = importlib.util.spec_from_file_location('fallline_package', ROOT / 'scripts/package_source.py')
MODULE = None
if SPEC and SPEC.loader and SPEC.origin and Path(SPEC.origin).exists():
    MODULE = importlib.util.module_from_spec(SPEC)
    SPEC.loader.exec_module(MODULE)


class SourcePackageTests(unittest.TestCase):
    def test_allowed_roots_still_reject_private_names_before_reading_contents(self):
        self.assertIsNotNone(MODULE)
        assert MODULE is not None
        for relative in ('docs/resume.pdf', 'public/credentials.json', 'reports/private-input.txt',
                         'public/passwords.txt', 'src/secret.key', 'docs/TOKENS/value.txt',
                         'public/id_rsa.pub', 'docs/certificate.pem', 'docs/certificate.p12'):
            with self.subTest(relative=relative):
                self.assertFalse(MODULE.included(Path(relative)))
        for relative in ('.gitignore', 'docs/PORTFOLIO.md', 'reports/release-content-privacy-review.md',
                         'src/ui/app.mjs', 'dist/assets/app.js.map'):
            with self.subTest(relative=relative):
                self.assertTrue(MODULE.included(Path(relative)))

    def test_archive_contains_source_and_rejects_private_or_recursive_files(self):
        self.assertIsNotNone(MODULE, 'source packaging feature missing')
        assert MODULE is not None
        (ROOT / 'reports').mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(prefix='local-package-', dir=ROOT / 'reports') as folder:
            root = Path(folder)
            for relative, text in {
                'package.json': '{}', 'src/core/model.mjs': 'export const fixture = 1;',
                '.gitignore': 'node_modules/', '.env': 'fixture not public',
                'src/.private': 'not public', 'node_modules/private.txt': 'exclude',
                'docs/MODEL.md': 'synthetic fixture', 'unrelated-resume.docx': 'exclude',
                'reports/local-private.txt': 'exclude',
            }.items():
                target = root / relative
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text(text, encoding='utf-8')
            output = root / 'artifacts/Fallline-source.zip'
            result = MODULE.build_archive(root, output)
            self.assertEqual(result['files'], 4)
            self.assertTrue(output.is_file())
            self.assertEqual(len(result['sha256']), 64)
            with zipfile.ZipFile(output) as archive:
                names = set(archive.namelist())
                self.assertEqual(names, {
                    'Fallline/package.json', 'Fallline/src/core/model.mjs',
                    'Fallline/.gitignore', 'Fallline/docs/MODEL.md',
                    'Fallline/MANIFEST.sha256',
                })
                self.assertIn('src/core/model.mjs', archive.read('Fallline/MANIFEST.sha256').decode())
            original = output.read_bytes()
            MODULE.build_archive(root, output)
            self.assertEqual(original, output.read_bytes())

    def test_archive_excludes_database_log_and_archive_families_but_keeps_evidence(self):
        self.assertIsNotNone(MODULE, 'source packaging feature missing')
        assert MODULE is not None
        (ROOT / 'reports').mkdir(exist_ok=True)
        with tempfile.TemporaryDirectory(prefix='local-package-families-', dir=ROOT / 'reports') as folder:
            root = Path(folder)
            files = {
                'package.json': '{}',
                'src/model.mjs': 'export const fixture = 1;',
                'reports/security-review.md': 'required project evidence',
                'reports/cache.sqlite3': 'exclude',
                'reports/cache.db-wal': 'exclude',
                'reports/cache.db-shm': 'exclude',
                'reports/cache.db-journal': 'exclude',
                'reports/cache.sqlite-wal': 'exclude',
                'reports/cache.sqlite-shm': 'exclude',
                'reports/cache.sqlite3-wal': 'exclude',
                'reports/cache.sqlite3-shm': 'exclude',
                'reports/cache.sqlitedb': 'exclude',
                'reports/cache.db3': 'exclude',
                'reports/access.log.1': 'exclude',
                'reports/access.log.2026-12-01.gz': 'exclude',
                'reports/debug.trace': 'exclude',
                'reports/backup.tar.gz': 'exclude',
                'reports/backup.tgz': 'exclude',
                'reports/backup.7z': 'exclude',
                'reports/backup.rar': 'exclude',
                'reports/backup.xz': 'exclude',
            }
            for relative, text in files.items():
                target = root / relative
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text(text, encoding='utf-8')
            output = root / 'artifacts/Fallline-source.zip'
            MODULE.build_archive(root, output)
            with zipfile.ZipFile(output) as archive:
                names = set(archive.namelist())
            included = {name.removeprefix('Fallline/') for name in names}
            self.assertIn('reports/security-review.md', included)
            self.assertIn('src/model.mjs', included)
            self.assertFalse(set(files) - {'package.json', 'src/model.mjs', 'reports/security-review.md'} & included)

