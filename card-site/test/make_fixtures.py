"""Builds synthetic 3-photo card sets with a KNOWN shine map, for testing the shine pipeline.
Each set: photo 1 straight down, photo 2 from the left (lamp glare visible), photo 3 from the right
(no glare). Lighting, exposure, perspective, noise and JPEG compression vary like real phone shots.
Run: python3 test/make_fixtures.py"""
import cv2, numpy as np, os
D = os.path.join(os.path.dirname(__file__), 'fixtures')
OUT = os.path.join(D, 'sets'); os.makedirs(os.path.join(OUT, 'truth'), exist_ok=True)
CW, CH = 900, 1257
rng = np.random.default_rng(7)

def table(w=1500, h=2000):
    t = np.full((h, w, 3), 118, np.float32) + rng.normal(0, 6, (h, w, 1))
    return cv2.GaussianBlur(t, (0, 0), 3)

def shot(card, quad, exposure, seed):
    bg = table()
    M = cv2.getPerspectiveTransform(np.float32([[0, 0], [CW, 0], [CW, CH], [0, CH]]), np.float32(quad))
    warped = cv2.warpPerspective(card, M, (1500, 2000), flags=cv2.INTER_LINEAR)
    mask = cv2.warpPerspective(np.ones((CH, CW), np.float32), M, (1500, 2000))[..., None]
    img = bg * (1 - mask) + warped * mask
    img = cv2.GaussianBlur(img * exposure, (0, 0), 0.8) + np.random.default_rng(seed).normal(0, 2.5, img.shape)
    return np.clip(img, 0, 255).astype(np.uint8)

def make(name, front_path, truth, glare_strength=235, back=None):
    a = cv2.imread(front_path).astype(np.float32)
    a = cv2.resize(a, (CW, CH))
    x = np.linspace(0, 1, CW)[None, :, None]
    shade = 0.82 + 0.28 * x                                     # lamp on the right lights the card unevenly
    yy, xx = np.mgrid[0:CH, 0:CW]
    glare = np.exp(-(((xx - 0.55 * CW) / (0.30 * CW)) ** 2 + ((yy - 0.45 * CH) / (0.36 * CH)) ** 2) / 2)[..., None]
    base = a * shade
    with_glare = base + glare_strength * glare * truth[..., None]
    H = 1240; Wd = 888; cx, cy = 750, 1000
    straight = [[cx - Wd / 2 + 6, cy - H / 2], [cx + Wd / 2 + 3, cy - H / 2 + 4], [cx + Wd / 2, cy + H / 2], [cx - Wd / 2 - 2, cy + H / 2 - 3]]
    # ~40 degree tilt, projected like a real phone camera (focal length 0.8 x the long side)
    f = 1600.0; Z = f * 88 / H
    def tilt(deg):
        a = np.radians(deg); q = []
        for X, Y in [(-31.5, -44), (31.5, -44), (31.5, 44), (-31.5, 44)]:
            x, z = X * np.cos(a), Z + X * np.sin(a)
            q.append([cx + f * x / z, cy + f * Y / z])
        return q
    left, right = tilt(40), tilt(-40)
    cv2.imwrite(f'{OUT}/{name} 1.jpg', shot(base, straight, 1.0, 1), [cv2.IMWRITE_JPEG_QUALITY, 90])
    cv2.imwrite(f'{OUT}/{name} 2.jpg', shot(with_glare, left, 0.9, 2), [cv2.IMWRITE_JPEG_QUALITY, 90])
    cv2.imwrite(f'{OUT}/{name} 3.jpg', shot(base, right, 1.07, 3), [cv2.IMWRITE_JPEG_QUALITY, 90])
    cv2.imwrite(f'{OUT}/truth/{name}.png', cv2.resize((truth * 255).astype(np.uint8), (450, 629)))

ones = np.ones((CH, CW), np.float32)
make('TST-001 Glossy', os.path.join(D, 'geed_clean.jpg'), ones)
spot = np.full((CH, CW), 0.05, np.float32)
spot[int(CH * 0.25):int(CH * 0.62), int(CW * 0.25):int(CW * 0.85)] = 1.0       # spot gloss on the artwork only
spot = cv2.GaussianBlur(spot, (0, 0), 3)
make('TST-002 Spot', os.path.join(D, 'zero_clean.jpg'), spot)
make('TST-003 Matte', os.path.join(D, 'zero_clean.jpg'), np.full((CH, CW), 0.04, np.float32))
# a custom (blue) back: a red one would be taken for the standard back and replaced by the built-in image
cv2.imwrite(os.path.join(D, 'back_custom.jpg'), cv2.imread(os.path.join(D, 'back_clean.jpg'))[..., ::-1])
make('TST-001 Glossy back', os.path.join(D, 'back_custom.jpg'), ones * 0.8)
print(sorted(os.listdir(OUT)))
