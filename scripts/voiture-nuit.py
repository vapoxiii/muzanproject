"""Version nuit de l'habitacle (src/assets/img/theme/voiture-nuit.webp) à partir de voiture.webp :
le cuir crème devient graphite violet, les néons violets et le plafonnier restent allumés, la lumière
vient du pare-brise. Usage : python3 scripts/voiture-nuit.py voiture.webp voiture-nuit.webp 0.24"""
import sys
import cv2
import numpy as np

src, dst = sys.argv[1], sys.argv[2]
k_dark = float(sys.argv[3]) if len(sys.argv) > 3 else 0.30
im = cv2.imread(src, cv2.IMREAD_UNCHANGED)          # BGRA
bgr = im[:, :, :3].astype(np.float32) / 255.0
alpha = im[:, :, 3]
h, w = alpha.shape

hsv = cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)            # H 0..360, S 0..1, V 0..1
H, S, V = hsv[:, :, 0], hsv[:, :, 1], hsv[:, :, 2]
L = 0.114 * bgr[:, :, 0] + 0.587 * bgr[:, :, 1] + 0.299 * bgr[:, :, 2]

def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)

# néons violets : teinte 245..310, saturés et lumineux
hue_ok = smooth(H, 235, 255) * (1 - smooth(H, 305, 325))
neon = hue_ok * smooth(S, 0.28, 0.5) * smooth(V, 0.35, 0.6)
# plafonnier (bande blanche en haut à droite) : très lumineux, dans le quart haut
yy = np.arange(h, dtype=np.float32)[:, None] / h
top = 1 - smooth(yy, 0.20, 0.26)
lamp = smooth(V, 0.86, 0.95) * top * smooth(np.arange(w, dtype=np.float32)[None, :] / w, 0.55, 0.65)
keep = np.clip(np.maximum(neon, lamp), 0, 1)
keep = cv2.GaussianBlur(keep, (0, 0), 1.6)

# base sombre : luminance compressée, teintée graphite violet, le grain du cuir garde son relief
tint = np.array([1.18, 0.90, 1.0], np.float32)        # B, G, R : un peu de bleu et de rouge = violet froid
f = 0.035 + k_dark * np.power(L, 1.35)
dark = np.clip(f[:, :, None] * tint[None, None, :], 0, 1)

# reflets des néons sur le cuir : une lueur violette autour des bandes allumées
glow = cv2.GaussianBlur(neon, (0, 0), 14)
glow = np.clip(glow * 1.6, 0, 1)
violet = np.array([1.0, 0.42, 0.62], np.float32)      # BGR de #9E6BFF environ
dark = dark + glow[:, :, None] * violet[None, None, :] * 0.16 * (0.4 + L[:, :, None])

# la ville éclaire le haut du tableau de bord (juste sous le pare-brise)
city = smooth(yy, 0.44, 0.47) * (1 - smooth(yy, 0.47, 0.60))
dark = dark + city[:, :, None] * np.array([0.10, 0.06, 0.08], np.float32)[None, None, :] * L[:, :, None]

# de nuit, la lumière vient du pare-brise : le haut du tableau de bord est éclairé, le bas de
# l'habitacle (moyeu, pédales, siège) s'enfonce dans le noir ; le pavillon reste sombre
xx = np.arange(w, dtype=np.float32)[None, :] / w
fall = np.interp(yy[:, 0], [0.0, 0.14, 0.17, 0.44, 0.50, 0.58, 0.68, 0.78, 1.0],
                           [0.42, 0.55, 0.85, 1.0, 1.0, 0.72, 0.42, 0.24, 0.16]).astype(np.float32)[:, None]
side = 1 - 0.35 * smooth(np.abs(xx - 0.46), 0.30, 0.55)
dark = dark * (fall * side)[:, :, None]

out = dark * (1 - keep[:, :, None]) + np.maximum(bgr, dark) * keep[:, :, None]
out = np.clip(out, 0, 1)
res = np.dstack([(out * 255 + 0.5).astype(np.uint8), alpha])
cv2.imwrite(dst, res, [cv2.IMWRITE_WEBP_QUALITY, 88])
print('ok', dst, res.shape)
