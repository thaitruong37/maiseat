"""Remove only the explicitly identified mistaken standalone outputs. Never resources/extension source."""
import os
import shutil
import stat
import tempfile
from contextlib import suppress
from pathlib import Path

root = Path(r'D:/Dev/tools/maiseat')
backup = Path(tempfile.gettempdir()) / 'maiseat-wrong-local-app-2026-11-29'
backup.mkdir(exist_ok=True)
errors = []

def retry(function, path, exc):
    try:
        os.chmod(path, stat.S_IREAD | stat.S_IWRITE | stat.S_IEXEC)
        function(path)
    except OSError as error:
        errors.append((str(Path(path).relative_to(root)), getattr(error, 'winerror', None)))

# Preserve every remaining release/test/research file, including anything added manually,
# before removing the old directories. node_modules is reproducible generated output.
for name in ('release', 'test-results', '.research'):
    source = root / name
    if source.exists():
        shutil.copytree(source, backup / name, dirs_exist_ok=True)
        print('BACKED_UP', name, flush=True)
for name in ('node_modules', 'release', 'test-results', '.research'):
    source = root / name
    if source.exists():
        shutil.rmtree(source, onerror=retry)
        print('REMOVED' if not source.exists() else 'LOCKED_REMAINDER', name, flush=True)
# Only remove the obsolete empty hand-written extension directory. No source deletion.
old = root / 'extension' / 'maiseat'
if old.exists() and not any(p.is_file() for p in old.rglob('*')):
    for path in sorted(old.rglob('*'), key=lambda p: len(p.parts), reverse=True):
        if path.is_dir():
            with suppress(OSError):
                path.rmdir()
    with suppress(OSError):
        old.rmdir()
print('BACKUP', str(backup), flush=True)
print('LOCKED_COUNT', len(errors), flush=True)
for path, code in errors[:8]:
    print('LOCKED', path, code, flush=True)
print('ROOT', ', '.join(p.name for p in sorted(root.iterdir())), flush=True)
