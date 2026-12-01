"""Deterministic, allowlisted source/demo archive; excludes local/private state."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path
import re
import zipfile

ROOT_FILES = {'package.json', 'package-lock.json', 'index.html', 'LICENSE', 'README.md', '.gitignore', 'THIRD_PARTY_NOTICES.md'}
ROOT_DIRS = {'src', 'scripts', 'tests', 'docs', 'public', 'reports', 'studies', 'dist'}
SKIP_PARTS = {'node_modules', '__pycache__', '.pytest_cache', '.venv', 'browser-temp', 'rerun'}
EXCLUDED_ENDINGS = {
    '.zip', '.pyc', '.log', '.db', '.db-wal', '.db-shm', '.db-journal',
    '.sqlite', '.sqlite-wal', '.sqlite-shm', '.sqlite-journal', '.sqlite3',
    '.sqlite3-wal', '.sqlite3-shm', '.sqlite3-journal', '.sqlitedb', '.db3',
    '.mdb', '.accdb', '.wal', '.shm', '.dmp', '.trace', '.out', '.err',
    '.tar', '.tgz', '.gz', '.bz2', '.xz', '.zst', '.lz4', '.7z', '.rar',
    '.cab', '.arj',
}
ROTATED_LOG = re.compile(r'\.log(?:[.-][0-9]+)(?:\.(?:gz|bz2|xz|zst))?$', re.IGNORECASE)


def _private_name(part: str) -> bool:
    """Match the release verifier's private-name policy before opening a file."""
    lower = part.casefold()
    if lower in {'node_modules', '__pycache__', '.pytest_cache', '.venv', 'venv',
                 'browser-temp', 'rerun', 'credentials', 'credential', 'secrets',
                 'secret', 'passwords', 'password', 'tokens', 'token', 'private',
                 'resume', 'id_rsa'}:
        return True
    return (lower.startswith(('local-', 'id_rsa.', '.env'))
            or any(word in lower for word in ('credential', 'password', 'secret', 'private', 'resume'))
            or lower.endswith(('.pem', '.key', '.p12', '.pfx', '.log', '.db', '.sqlite', '.dmp', '.pyc', '.zip')))


def included(relative: Path) -> bool:
    parts = relative.parts
    if any(_private_name(part) for part in parts):
        return False
    if len(parts) == 1:
        return parts[0] in ROOT_FILES
    if parts[0] not in ROOT_DIRS:
        return False
    if any(part in SKIP_PARTS or part.startswith('.') or part.startswith('local-') for part in parts):
        return False
    filename = relative.name.lower()
    return (not any(filename.endswith(ending) for ending in EXCLUDED_ENDINGS)
            and not ROTATED_LOG.search(filename))


def build_archive(root: Path, output: Path) -> dict:
    root = Path(root).resolve()
    output = Path(output).resolve()
    if not (root / 'package.json').is_file():
        raise ValueError('Expected the FALLLINE project root containing package.json.')
    files = sorted((file for file in root.rglob('*') if file.is_file() and not file.is_symlink()
                    and file != output and included(file.relative_to(root))), key=lambda file: file.relative_to(root).as_posix())
    output.parent.mkdir(parents=True, exist_ok=True)
    manifest = []
    temporary = output.with_suffix('.zip.part')
    try:
        with zipfile.ZipFile(temporary, 'w', compression=zipfile.ZIP_DEFLATED, compresslevel=9) as archive:
            def put(name: str, data: bytes) -> None:
                info = zipfile.ZipInfo('Fallline/' + name, date_time=(2026, 12, 1, 0, 0, 0))
                info.compress_type = zipfile.ZIP_DEFLATED
                info.external_attr = 0o644 << 16
                archive.writestr(info, data)
            for file in files:
                relative = file.relative_to(root).as_posix()
                data = file.read_bytes()
                manifest.append(hashlib.sha256(data).hexdigest() + '  ' + relative)
                put(relative, data)
            put('MANIFEST.sha256', ('\n'.join(manifest) + '\n').encode('utf-8'))
        temporary.replace(output)
    finally:
        temporary.unlink(missing_ok=True)
    return {'path': str(output), 'files': len(files), 'bytes': output.stat().st_size,
            'sha256': hashlib.sha256(output.read_bytes()).hexdigest()}


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--root', type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument('--out', type=Path)
    args = parser.parse_args()
    output = args.out or args.root / 'artifacts/Fallline-source.zip'
    print(json.dumps(build_archive(args.root, output), indent=2))


if __name__ == '__main__':
    main()
