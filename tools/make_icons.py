# Генерация иконок: python tools/make_icons.py  (нужен Pillow)
from PIL import Image, ImageDraw
import os
OUT = os.path.join(os.path.dirname(__file__), '..', 'icons')
BG = (15, 123, 138)

def draw(size, safe=1.0, rounded=True):
    S = size * 4
    img = Image.new('RGBA', (S, S), BG + (255,))
    d = ImageDraw.Draw(img)
    u = S / 100.0
    k = safe  # масштаб содержимого (для maskable — меньше)
    def P(x, y): return (S/2 + (x-50)*u*k, S/2 + (y-50)*u*k)
    cream = (255, 244, 226); cake = (245, 196, 120); wrap = (255, 255, 255); dark = (150, 70, 20)
    # бумажная формочка
    d.polygon([P(27, 55), P(73, 55), P(67, 82), P(33, 82)], fill=wrap)
    for x in (38, 46, 54, 62):
        d.line([P(x-4+ (x-50)*-0.0, 57), P(x-3 + (x-50)*0.1, 80)], fill=(235, 220, 200), width=int(1.2*u*k))
    # шапка кекса
    d.ellipse([P(22, 28), P(78, 66)], fill=cake)
    d.ellipse([P(30, 18), P(70, 50)], fill=cake)
    d.pieslice([P(30, 20), P(70, 52)], 200, 340, fill=cake)
    # крем
    d.ellipse([P(36, 22), P(64, 40)], fill=cream)
    # вишня
    d.ellipse([P(44, 12), P(56, 24)], fill=(190, 40, 40))
    # мелкие точки на кексе
    for x, y in ((30, 50), (42, 56), (58, 54), (68, 48), (50, 48)):
        d.ellipse([P(x-1.5, y-1.5), P(x+1.5, y+1.5)], fill=dark)
    return img.resize((size, size), Image.LANCZOS)

def save(img, name, flatten=True):
    if flatten:
        bg = Image.new('RGB', img.size, BG); bg.paste(img, mask=img.split()[3]); img = bg
    img.save(os.path.join(OUT, name), optimize=True)

save(draw(192), 'icon-192.png')
save(draw(512), 'icon-512.png')
save(draw(512, safe=0.72), 'icon-maskable-512.png')
save(draw(180), 'apple-touch-icon.png')   # iOS сам скруглит углы
save(draw(32), 'favicon-32.png')
print('ok')
