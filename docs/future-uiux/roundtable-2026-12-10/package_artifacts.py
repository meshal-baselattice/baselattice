#!/usr/bin/env python3
"""Validate and archive only this research directory, without application files."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import zipfile

root = Path(__file__).resolve().parent
subprocess.run([sys.executable, str(root / 'verify_artifacts.py')], check=True)
manifest = json.loads((root / 'verification.json').read_text())
assert manifest['status'] == 'PASS'
target = root.parent / 'baselattice-future-uiux-2026-12-10.zip'
temporary = target.with_suffix('.zip.tmp')
files = [p for p in sorted(root.rglob('*')) if p.is_file() and '__pycache__' not in p.parts]
with zipfile.ZipFile(temporary, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
    for path in files:
        z.write(path, Path(root.name) / path.relative_to(root))
with zipfile.ZipFile(temporary) as z:
    assert z.testzip() is None
    assert len(z.namelist()) == len(files)
    assert all(not p.startswith('/') and '..' not in Path(p).parts for p in z.namelist())
temporary.replace(target)
print(json.dumps({
    'archive': str(target), 'files': len(files), 'bytes': target.stat().st_size,
    'sha256': hashlib.sha256(target.read_bytes()).hexdigest(),
    'required_csvs': manifest['required_csv_count'],
    'total_csvs': manifest['total_csv_count'],
    'total_csv_data_rows': manifest['total_csv_data_rows'],
}, indent=2))
