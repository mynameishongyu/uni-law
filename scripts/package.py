"""把扩展运行文件打成 ZIP。只依赖 Python 标准库。"""

import json
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


ROOT = Path(__file__).resolve().parents[1]
PACKAGE_NAME = "uni-law"


def runtime_files(manifest):
    files = {"manifest.json", "LICENSE", "icons/icon.svg", "icons/LUCIDE-LICENSE.txt"}
    files.update(manifest["icons"].values())
    files.update(manifest["action"]["default_icon"].values())
    for entry in manifest["content_scripts"]:
        files.update(entry["js"])
    files.add(manifest["background"]["service_worker"])
    # 后台的 importScripts 依赖也随包发布。
    files.update(p.relative_to(ROOT).as_posix() for p in (ROOT / "src/background").glob("*.js"))
    return sorted(files)


def main():
    manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
    dest = ROOT / "dist" / f"{PACKAGE_NAME}-{manifest['version']}.zip"
    dest.parent.mkdir(exist_ok=True)
    with TemporaryDirectory(dir=dest.parent) as directory:
        tmp = Path(directory) / dest.name
        with ZipFile(tmp, "w") as archive:
            for name in runtime_files(manifest):
                source = ROOT / name
                if not source.is_file() or source.resolve().relative_to(ROOT).as_posix() != name:
                    raise ValueError(f"无效的扩展文件 {name}")
                info = ZipInfo(f"{PACKAGE_NAME}/{name}")
                info.external_attr = 0o100644 << 16
                archive.writestr(info, source.read_bytes(), compress_type=ZIP_DEFLATED)
        with ZipFile(tmp) as archive:
            bad = archive.testzip()
            if bad:
                raise ValueError(f"校验失败 {bad}")
        tmp.replace(dest)
    print(dest)


if __name__ == "__main__":
    main()
