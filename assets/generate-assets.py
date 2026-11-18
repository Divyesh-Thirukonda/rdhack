"""Original Specimen pixel artwork. Python standard library only."""
from pathlib import Path
import math
import struct
import zlib

ROOT = Path(__file__).resolve().parent
INK = '#0b1b25'
MINT = '#80d3c1'
AMBER = '#efb867'
PAPER = '#d9e6d8'
FONT = {
    'A': ['01110','10001','10001','11111','10001','10001','10001'],
    'B': ['11110','10001','10001','11110','10001','10001','11110'],
    'C': ['01111','10000','10000','10000','10000','10000','01111'],
    'D': ['11110','10001','10001','10001','10001','10001','11110'],
    'E': ['11111','10000','10000','11110','10000','10000','11111'],
    'F': ['11111','10000','10000','11110','10000','10000','10000'],
    'G': ['01111','10000','10000','10111','10001','10001','01111'],
    'H': ['10001','10001','10001','11111','10001','10001','10001'],
    'I': ['11111','00100','00100','00100','00100','00100','11111'],
    'J': ['00111','00010','00010','00010','10010','10010','01100'],
    'K': ['10001','10010','10100','11000','10100','10010','10001'],
    'L': ['10000','10000','10000','10000','10000','10000','11111'],
    'M': ['10001','11011','10101','10101','10001','10001','10001'],
    'N': ['10001','11001','11001','10101','10011','10011','10001'],
    'O': ['01110','10001','10001','10001','10001','10001','01110'],
    'P': ['11110','10001','10001','11110','10000','10000','10000'],
    'Q': ['01110','10001','10001','10001','10101','10010','01101'],
    'R': ['11110','10001','10001','11110','10100','10010','10001'],
    'S': ['01111','10000','10000','01110','00001','00001','11110'],
    'T': ['11111','00100','00100','00100','00100','00100','00100'],
    'U': ['10001','10001','10001','10001','10001','10001','01110'],
    'V': ['10001','10001','10001','10001','10001','01010','00100'],
    'W': ['10001','10001','10001','10101','10101','11011','10001'],
    'X': ['10001','10001','01010','00100','01010','10001','10001'],
    'Y': ['10001','10001','01010','00100','00100','00100','00100'],
    'Z': ['11111','00001','00010','00100','01000','10000','11111'],
    '0': ['01110','10001','10011','10101','11001','10001','01110'],
    '1': ['00100','01100','00100','00100','00100','00100','01110'],
    '2': ['01110','10001','00001','00010','00100','01000','11111'],
    '3': ['11110','00001','00001','01110','00001','00001','11110'],
    '4': ['00010','00110','01010','10010','11111','00010','00010'],
    '7': ['11111','00001','00010','00100','01000','01000','01000'],
    '/': ['00001','00001','00010','00100','01000','10000','10000'],
    '.': ['00000','00000','00000','00000','00000','00110','00110'],
    '-': ['00000','00000','00000','11111','00000','00000','00000'],
    '?': ['01110','10001','00001','00010','00100','00000','00100'],
}


def color(hex_color):
    return tuple(int(hex_color[i:i + 2], 16) for i in (1, 3, 5))


class PixelCanvas:
    def __init__(self, width, height, background=INK):
        self.width, self.height = width, height
        self.pixels = [color(background)] * (width * height)

    def pixel(self, x, y, fill):
        x, y = round(x), round(y)
        if 0 <= x < self.width and 0 <= y < self.height:
            self.pixels[y * self.width + x] = color(fill) if isinstance(fill, str) else fill

    def rect(self, x, y, width, height, fill):
        rgb = color(fill)
        for row in range(round(y), round(y + height)):
            for col in range(round(x), round(x + width)):
                self.pixel(col, row, rgb)

    def line(self, a, b, fill, width=1):
        dx, dy = b[0] - a[0], b[1] - a[1]
        steps = max(1, math.ceil(max(abs(dx), abs(dy))))
        for i in range(steps + 1):
            self.rect(a[0] + dx * i / steps - (width - 1) / 2,
                      a[1] + dy * i / steps - (width - 1) / 2, width, width, fill)

    def polygon(self, points, fill, outline=None):
        for y in range(math.floor(min(p[1] for p in points)), math.ceil(max(p[1] for p in points)) + 1):
            intersections = []
            for index, a in enumerate(points):
                b = points[(index + 1) % len(points)]
                if min(a[1], b[1]) <= y < max(a[1], b[1]):
                    intersections.append(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]))
            intersections.sort()
            for x1, x2 in zip(intersections[::2], intersections[1::2]):
                self.rect(math.ceil(x1), y, math.floor(x2) - math.ceil(x1) + 1, 1, fill)
        if outline:
            for i, point in enumerate(points):
                self.line(point, points[(i + 1) % len(points)], outline)

    def text(self, text, x, y, fill=PAPER, scale=1):
        for letter in text:
            for row, pattern in enumerate(FONT.get(letter, [])):
                for col, bit in enumerate(pattern):
                    if bit == '1':
                        self.rect(x + col * scale, y + row * scale, scale, scale, fill)
            x += 6 * scale

    def png(self, path, scale):
        width, height = self.width * scale, self.height * scale
        rows = []
        for y in range(self.height):
            row = b'\x00' + b''.join(bytes(rgb) * scale for rgb in self.pixels[y * self.width:(y + 1) * self.width])
            rows.extend([row] * scale)
        def chunk(kind, data):
            return struct.pack('!I', len(data)) + kind + data + struct.pack('!I', zlib.crc32(kind + data) & 0xffffffff)
        data = b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('!IIBBBBB', width, height, 8, 2, 0, 0, 0))
        data += chunk(b'IDAT', zlib.compress(b''.join(rows), 9)) + chunk(b'IEND', b'')
        path.write_bytes(data)
        print(f'{path.name}: {width}x{height}, {len(data):,} bytes')


def cube(canvas, x, y, size=1):
    def p(dx, dy): return (x + dx * size, y + dy * size)
    canvas.polygon([p(0, 23), p(46, 45), p(0, 67), p(-46, 45)], '#07151d')
    canvas.polygon([p(0, 19), p(46, 41), p(0, 63), p(-46, 41)], '#304652', '#526570')
    canvas.polygon([p(-46, 41), p(0, 63), p(0, 69), p(-46, 47)], '#1c333d')
    canvas.polygon([p(0, 63), p(46, 41), p(46, 47), p(0, 69)], '#192d38')
    canvas.polygon([p(0, -40), p(37, -20), p(0, 0), p(-37, -20)], '#45616a', '#78928a')
    canvas.polygon([p(-37, -20), p(0, 0), p(0, 40), p(-37, 20)], '#304a55', '#78928a')
    canvas.polygon([p(0, 0), p(37, -20), p(37, 20), p(0, 40)], '#243d49', '#78928a')
    canvas.line(p(-25, -25), p(12, -5), '#63868a')
    canvas.line(p(-14, -31), p(23, -11), '#63868a')
    canvas.line(p(-36, 6), p(0, 26), '#865f38', 4)
    canvas.line(p(0, 26), p(36, 6), '#865f38', 4)
    canvas.line(p(-48, 0), p(0, 26), AMBER, 2)
    canvas.line(p(0, 26), p(48, 0), AMBER, 2)
    canvas.rect(*p(-49, -2), 4 * size, 4 * size, '#ffe0a2')
    canvas.rect(*p(46, -2), 4 * size, 4 * size, '#ffe0a2')
    for dx, dy in [(-37, -20), (0, -40), (37, -20), (0, 40)]:
        canvas.rect(*p(dx - 1, dy - 1), 3 * size, 3 * size, AMBER)
    canvas.rect(*p(10, 1), 13 * size, 16 * size, '#142b36')
    canvas.text('?', round(x + 14 * size), round(y + 5 * size), MINT)
    for i in range(5):
        canvas.rect(*p(-36 + i * 7, 47 + i * 3.4), 3 * size, 2 * size, AMBER if i % 2 == 0 else '#3e5761')


def make_icon():
    canvas = PixelCanvas(128, 128)
    for value in range(0, 128, 16):
        canvas.line((value, 0), (value, 127), '#122832')
        canvas.line((0, value), (127, value), '#122832')
    for x, y, dx, dy in [(8, 8, 1, 1), (119, 8, -1, 1), (8, 119, 1, -1), (119, 119, -1, -1)]:
        canvas.line((x, y), (x + dx * 12, y), '#45696d', 2)
        canvas.line((x, y), (x, y + dy * 12), '#45696d', 2)
    canvas.rect(57, 10, 14, 5, '#35515b')
    canvas.rect(61, 15, 6, 3, AMBER)
    for y in range(20, 31, 4): canvas.rect(63, y, 2, 2, '#b18b57')
    cube(canvas, 64, 56, 0.9)
    canvas.rect(17, 104, 5, 3, MINT)
    canvas.rect(25, 104, 3, 3, '#335957')
    canvas.png(ROOT / 'icon.png', 8)


def make_cover():
    canvas = PixelCanvas(300, 200, '#0e202b')
    for x in range(0, 300, 20): canvas.line((x, 0), (x, 164), '#142a34')
    for y in range(4, 165, 20): canvas.line((0, y), (300, y), '#142a34')
    canvas.rect(0, 165, 300, 35, '#10232d')
    canvas.line((0, 165), (300, 165), '#29404a')
    for x in range(-60, 360, 35): canvas.line((x, 165), (x - 35, 200), '#1a3038')
    for y in [175, 188]: canvas.line((0, y), (300, y), '#1a3038')
    canvas.rect(21, 12, 3, 3, MINT)
    canvas.text('FIELD LAB / 07', 29, 10, '#6b9696')
    canvas.text('SPECIMEN', 21, 25, PAPER, 4)
    canvas.text('NOTICE. TEST. DEDUCE.', 23, 62, MINT)
    canvas.rect(244, 24, 35, 13, '#1d373e')
    canvas.text('DAILY', 247, 27, AMBER)
    # Left instrument rack and mint CRT.
    canvas.rect(24, 95, 47, 70, '#07161e')
    canvas.rect(27, 98, 41, 64, '#263d47')
    canvas.rect(30, 101, 35, 23, '#091c24')
    for i in range(10):
        canvas.rect(33 + i * 3, 118 - ((i * 7) % 12), 2, 3 + ((i * 7) % 12), MINT if i < 5 else '#3e7877')
    canvas.rect(31, 129, 33, 2, '#405963')
    canvas.rect(31, 136, 33, 2, '#405963')
    canvas.rect(31, 144, 33, 12, '#192f39')
    canvas.rect(57, 146, 3, 7, '#698087')
    canvas.rect(31, 159, 3, 2, MINT)
    canvas.rect(37, 159, 3, 2, AMBER)
    # Gimbal behind the sealed specimen.
    canvas.line((117, 88), (162, 69), '#526a72', 3)
    canvas.line((162, 69), (215, 94), '#35515b', 4)
    canvas.rect(115, 88, 5, 72, '#334e59')
    canvas.rect(213, 93, 4, 70, '#28434e')
    canvas.rect(158, 74, 9, 6, '#172c37')
    canvas.rect(161, 80, 4, 2, AMBER)
    canvas.line((163, 83), (163, 97), '#9b774d')
    cube(canvas, 165, 119, 0.82)
    # Right monitor, bench, and specimen bottles.
    canvas.rect(238, 112, 43, 28, '#07161e')
    canvas.rect(240, 114, 39, 24, '#314650')
    canvas.rect(243, 117, 33, 17, '#0a1c25')
    canvas.text('SCAN', 246, 120, MINT)
    for i in range(28): canvas.pixel(246 + i, 131 + round(math.sin(i * 0.8) * 1.5), '#629999')
    canvas.rect(254, 140, 10, 6, '#1a303b')
    canvas.rect(249, 145, 21, 2, '#46606a')
    canvas.rect(234, 151, 51, 4, '#38515b')
    canvas.rect(237, 155, 3, 16, '#253b46')
    canvas.rect(279, 155, 3, 16, '#253b46')
    canvas.line((241, 96), (282, 96), '#29424b', 3)
    for i, fill in enumerate(['#497b7b', '#6b6683', '#98774c']):
        canvas.rect(244 + i * 13, 83, 8, 12, '#2d535b')
        canvas.rect(245 + i * 13, 87, 6, 7, fill)
        canvas.rect(246 + i * 13, 81, 4, 2, '#6c8589')
    canvas.rect(18, 181, 264, 11, '#0b1b25')
    canvas.text('DAILY EXPERIMENTS / ONE HIDDEN BLUEPRINT', 24, 183, '#89a5a2')
    canvas.png(ROOT / 'cover.png', 4)


if __name__ == '__main__':
    make_icon()
    make_cover()
