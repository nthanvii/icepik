# PNG files to WebP beside them; the PNGs go.
import os, sys
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
def one(path):
    Image.open(path).convert("RGB").save(path[:-4] + ".webp", quality=86, method=5)
    os.remove(path)
with ThreadPoolExecutor(4) as pool: list(pool.map(one, sys.argv[1:]))
