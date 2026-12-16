// Original 32 px indexed drawings. Metal, leather and glass share ramps.
// The five replaceable pigment ramps use the same value order in every item.
export const pigments = {
  Tidepool: '17234c 204579 167cb0 19c5da 73f2ef cbfff1',
  Ember: '421733 842044 cc3342 f75b39 ffac58 fff0ae',
  Thistle: '321957 592389 8541cb b16aec f4a9ff ffe6fc',
  Fern: '103540 16605b 1d9870 5acd71 b0f28b efffc3',
  Glacier: '222559 2b4698 4178d9 69b9ff afeaff f5ffff',
}
const metal =
  '171329 28203c 423860 756894 b4b4d7 e3ecff fffff1 45223b 843a3e c0583b 723541 b16238 ec9c42 ffd969 fff0ae'
const keys = 'ibcdefwrsoaghjk123456'
function surface(theme) {
  const colors = (metal + ' ' + pigments[theme]).split(' ')
  const p = Object.fromEntries(Array.from(keys, (key, i) => [key, '#' + colors[i]]))
  const cells = Array(1024).fill(null)
  function dot(x, y, key) {
    if (
      !p[key] ||
      !Number.isInteger(x) ||
      !Number.isInteger(y) ||
      x < 1 ||
      x > 30 ||
      y < 1 ||
      y > 30
    )
      throw Error('Invalid item pixel ' + [x, y, key])
    cells[y * 32 + x] = p[key]
  }
  function line(x, y, u, v, k) {
    const n = Math.max(Math.abs(u - x), Math.abs(v - y), 1)
    for (let i = 0; i <= n; i++)
      dot(Math.round(x + ((u - x) * i) / n), Math.round(y + ((v - y) * i) / n), k)
  }
  function box(x, y, w, h, k) {
    for (let j = 0; j < h; j++) line(x, y + j, x + w - 1, y + j, k)
  }
  function stamp(x, y, art) {
    art.forEach((s, j) =>
      Array.from(s).forEach((key, i) => {
        if (key !== '.') dot(x + i, y + j, key)
      }),
    )
  }
  function face(k, ...points) {
    const edges = points.map((pt, i) => [pt, points[(i + 1) % points.length]])
    const ys = points.map((pt) => pt[1])
    for (let y = Math.min(...ys); y <= Math.max(...ys); y++) {
      const xs = edges
        .filter(([[, a], [, b]]) => a <= y !== b <= y)
        .map(([[x, a], [u, b]]) => x + ((y - a) * (u - x)) / (b - a))
      if (xs.length) line(Math.round(Math.min(...xs)), y, Math.round(Math.max(...xs)), y, k)
    }
    for (const [[x, y], [u, v]] of edges) line(x, y, u, v, k)
  }
  function outline() {
    const result = cells.slice()
    cells.forEach((c, i) => {
      if (!c) return
      for (const j of [i - 32, i - 1, i + 1, i + 32]) if (!cells[j]) result[j] = p.i
    })
    return result
  }
  return { dot, line, box, stamp, face, outline }
}

const drawings = {
  Elixir({ stamp }) {
    stamp(5, 2, [
      '.......ghjjjjhg.......',
      '......gjkkhjhjha......',
      '......ajhghghhga......',
      '.......gaagasaa.......',
      '.....cdffkkffedcb.....',
      '.....ewwwfefdeedc.....',
      '.....bddeedddcccb.....',
      '.......cfe42ccb.......',
      '.......dwe42ccd.......',
      '......ajjjhhggga......',
      '.....gjhhgaaarrha.....',
      '....ddaaarddecbcac....',
      '...efwef6444322bggc...',
      '..ewwed344555432bhgc..',
      '.dwwd355566555543bgac.',
      '.ef645544444445554rac.',
      'dff5344333333333456bcb',
      'ew642333344333333451dd',
      'ew532333333333634421ed',
      'de432233533334433321dc',
      '.f43223333333333321bf.',
      '.d54222233333333221ec.',
      '..e552222233332221dd..',
      '...d6542222222212ed...',
      '....ee5543333344dc....',
      '......ddeeeeedcc......',
      '........bbbbbb........',
    ])
    stamp(20, 10, ['ga', 'ag', 'ga'])
    stamp(19, 12, ['..ah...', '.ajhg..', 'ahkkhga', 'gh33jga', '.g54ha.', '..ag...'])
    stamp(11, 19, ['..6..', '.656.', '66w66', '.656.', '..6..'])
  },
  Crystal({ face, line, stamp }) {
    face('1', [5, 19], [6, 11], [12, 14], [16, 27], [9, 25])
    face('4', [5, 12], [9, 16], [10, 24], [6, 18])
    face('6', [5, 12], [9, 14], [10, 17])
    face('3', [9, 14], [12, 15], [13, 22], [10, 17])
    face('1', [16, 23], [22, 16], [28, 13], [28, 18], [23, 26], [16, 28])
    face('5', [20, 20], [22, 16], [28, 13], [25, 18])
    face('3', [25, 18], [28, 13], [27, 18], [22, 25])
    face('2', [17, 26], [21, 19], [25, 18], [21, 24])
    face('1', [10, 11], [17, 3], [22, 9], [20, 23], [15, 27], [11, 23])
    face('5', [11, 11], [17, 3], [16, 13])
    face('3', [17, 3], [21, 9], [16, 13])
    face('4', [11, 11], [16, 13], [15, 25], [12, 21])
    face('2', [16, 13], [21, 9], [20, 21], [15, 25])
    face('3', [16, 13], [20, 10], [16, 19])
    face('5', [12, 13], [15, 14], [12, 17])
    line(17, 3, 11, 11, 'w')
    line(16, 5, 16, 12, '6')
    line(11, 11, 16, 13, '6')
    line(16, 13, 21, 9, '5')
    line(19, 17, 19, 21, '4')
    line(15, 24, 13, 20, '2')
    stamp(6, 23, [
      '..55...5...4...3...',
      '.54453445443344542.',
      '4344442233344332321',
      '.23322232122221311.',
      '...11221111111.....',
    ])
    stamp(23, 5, ['..k..', '..k..', 'jkwhj', '..h..', '..j..'])
    stamp(4, 19, ['.6.', '6w6', '.6.'])
  },
  Tome({ face, line, stamp }) {
    face('r', [5, 6], [23, 3], [27, 6], [27, 25], [10, 29], [4, 26])
    face('a', [5, 7], [9, 9], [9, 27], [5, 25])
    line(6, 6, 6, 24, 'h')
    line(8, 9, 8, 26, 'g')
    for (const y of [9, 21]) stamp(4, y, ['gkja', 'gjha', 'aggr'])
    face('1', [10, 9], [27, 6], [27, 22], [10, 26])
    face('3', [11, 9], [26, 6], [26, 20], [11, 24])
    face('2', [12, 10], [25, 8], [25, 19], [12, 22])
    line(11, 9, 26, 6, '4')
    line(11, 10, 11, 23, '4')
    line(25, 9, 25, 20, '1')
    face('h', [5, 6], [22, 3], [26, 5], [10, 8])
    line(8, 6, 22, 4, 'k')
    line(10, 8, 26, 5, 'a')
    line(10, 26, 26, 22, 'g')
    line(10, 27, 26, 23, 'k')
    line(10, 28, 26, 24, 'h')
    line(11, 29, 26, 25, 'a')
    stamp(12, 7, ['jjhhh', 'jhg..', 'hg...', 'g....'])
    stamp(23, 6, ['jhkhg', '..hjg', '...hg', '....a'])
    stamp(23, 17, ['....j', '...hj', '..ghg', '.ghhg', 'ghga.'])
    stamp(12, 19, ['h...', 'jh..', 'ghjg', 'ahg.'])
    stamp(14, 10, [
      '.....k.....',
      '....hjh....',
      '...ahgha...',
      '..ahk6hga..',
      '.gjk545jha.',
      'jh6543456hj',
      '.gh5432hg..',
      '..ah43hg...',
      '...ahga....',
      '....jg.....',
      '....h......',
    ])
    stamp(18, 24, ['ssr', 'sor', 'sor', 'osr', 'sr.'])
  },
  Key({ stamp, line, face }) {
    // Bevel the shaft before fitting the jeweled bow over it.
    face('a', [4, 23], [17, 10], [21, 14], [8, 27], [4, 27])
    line(4, 23, 17, 10, 'j')
    line(4, 24, 17, 11, 'k')
    line(5, 24, 18, 11, 'h')
    line(5, 25, 18, 12, 'g')
    line(6, 25, 19, 12, 'a')
    line(6, 26, 19, 13, 'h')
    stamp(4, 21, [
      '......gg....',
      '.....gjhga..',
      '....gjhhjga.',
      '...ghhaghka.',
      '..ggga.gha..',
      '.hgajha.a...',
      'ighhjhga....',
      '.aaghha.....',
      '....aa......',
    ])
    // Two offset teeth leave a dark, readable notch between the steps.
    line(6, 26, 9, 29, 'h')
    line(7, 25, 10, 28, 'j')
    line(8, 24, 11, 27, 'g')
    line(11, 21, 14, 24, 'j')
    line(12, 20, 15, 23, 'g')
    stamp(11, 14, ['.jg....', 'jkhg...', '.kjhg..', '..hjhg.', '...hjha', '....gg.'])
    stamp(13, 2, [
      '.......jj.......',
      '......jkkh......',
      '...ghjhggjhjg...',
      '..hkghaaaaagjh..',
      '..jga12ff521ahg.',
      '.hj1246554321gj.',
      '.kga365554321gh.',
      'hja4563443321ahj',
      'gka4532332221agk',
      '.hg3422221211gh.',
      '.hg123222111agh.',
      '..jga111111agh..',
      '..ghjgaaaaghhg..',
      '...aghjjkjhga...',
      '......ahjg......',
      '.......ga.......',
    ])
    stamp(17, 6, ['..w..', '..w..', '6www6', '..6..'])
  },
  Lantern({ box, line, stamp, face }) {
    stamp(12, 2, [
      '..ghjg..',
      '.hkgghg.',
      'jkaiiaga',
      'jhi..igh',
      'ghi..igh',
      '.hgiigj.',
      '..aaaa..',
    ])
    face('a', [8, 13], [23, 13], [22, 24], [10, 24])
    box(10, 13, 12, 11, '1')
    box(11, 14, 10, 9, '3')
    box(12, 14, 8, 9, '4')
    stamp(12, 14, [
      '332..333',
      '233.6332',
      '33.65.32',
      '2.6565.3',
      '34566543',
      '356ww653',
      '356ww653',
      '34666643',
      '23455432',
    ])
    stamp(6, 7, [
      '......gggggggg......',
      '.....gjkkkjhhha.....',
      '.....agggaaaaaa.....',
      '....hjjhhghhhgga....',
      '...hjkkjhghhgggaa...',
      '..ghkjhhghhgaggaaa..',
      '.gjhhhggjhjgaaaaggg.',
      'jkkkjjjjjjjjhhhhhhjg',
      'gghgggggaaaaaaaaagga',
    ])
    for (let x of [8, 21]) {
      box(x, 15, 3, 9, 'a')
      line(x, 15, x + 1, 23, 'g')
      line(x + 1, 15, x + 1, 23, x === 8 ? 'j' : 'h')
      line(x + 1, 16, x + 1, 18, x === 8 ? 'k' : 'j')
    }
    stamp(7, 23, [
      '.agghjjjjhhhhggga.',
      '.gjkkjhhhhhhhjhga.',
      '..aggaaaaaaaagaa..',
      '..ghhjjhhhhhggga..',
      '.gjkkjhhhhhggggga.',
      'ghjjjjhhhhhgggggaa',
      '.aaaaaaaaaaaaaaaa.',
    ])
  },
  Chest({ stamp, box, line, face }) {
    // Far side, front panel, lid and straps.
    face('r', [3, 10], [9, 5], [25, 5], [29, 10], [29, 23], [23, 27], [3, 27])
    face('s', [22, 11], [28, 8], [28, 22], [22, 26])
    for (const y of [13, 17, 21]) line(22, y + 3, 28, y, 'r')
    box(3, 12, 20, 15, 's')
    for (const y of [13, 17, 21]) {
      line(4, y, 21, y, 'o')
      line(4, y + 3, 21, y + 3, 'r')
    }
    face('o', [3, 11], [9, 5], [24, 5], [21, 11])
    box(3, 11, 19, 5, 'o')
    box(3, 14, 19, 2, 's')
    line(6, 8, 23, 8, 's')
    line(6, 7, 22, 7, 'h')
    line(4, 12, 22, 12, 's')
    line(4, 13, 18, 13, 'g')
    line(22, 16, 28, 13, 'h')
    line(22, 17, 28, 14, 'a')
    line(22, 26, 28, 22, 'g')
    line(22, 25, 28, 21, 'h')
    box(3, 15, 20, 3, 'a')
    box(3, 16, 20, 1, 'h')
    box(3, 25, 20, 2, 'a')
    box(4, 25, 17, 1, 'h')
    for (const x of [3, 19]) {
      box(x, 11, 4, 16, 'a')
      box(x + 1, 11, 2, 15, 'h')
      line(x + 1, 11, x + 1, 25, 'j')
      line(x + 2, 15, x + 2, 22, 'g')
      line(x + 1, 11, x + 5, 5, 'k')
      line(x + 2, 11, x + 6, 5, 'h')
      line(x + 3, 11, x + 7, 5, 'g')
      for (const y of [12, 18, 24]) dotRivet(x, y)
    }
    function dotRivet(x, y) {
      stamp(x + 1, y, ['kj', 'ga'])
    }
    stamp(8, 13, [
      '..gjjjg..',
      '.jkhhhjg.',
      'ghg111gha',
      'jh16543hj',
      'gh15432ha',
      'ag14321ga',
      '.ag321ga.',
      '..agjga..',
      '...aaa...',
    ])
    stamp(24, 10, ['.sjg.', '..ggg', '...ag'])
  },
  Scroll({ face, line, stamp }) {
    face('a', [4, 11], [20, 3], [26, 7], [27, 18], [10, 28], [6, 26])
    face('h', [5, 12], [20, 4], [25, 8], [26, 18], [10, 27], [7, 25])
    face('k', [5, 12], [20, 4], [24, 7], [24, 17], [9, 25])
    face('w', [9, 12], [18, 7], [22, 8], [14, 14])
    for (let i = 0; i < 3; i++) line(9 + i, 15 + i * 2, 19 + i, 10 + i * 2, 'g')
    stamp(3, 4, [
      '............ggjjgg..',
      '..........gjkkkgkhg.',
      '........gjkkkhgajkhg',
      '......gjkkkhga.gkhha',
      '....gjkkkhga....aga.',
      '..gjkkkhga..........',
      '.jkkkhga............',
      'gkkhga..............',
      'ghgja...............',
      'ahkaa...............',
      '.aaa................',
    ])
    face('a', [8, 23], [25, 14], [28, 16], [28, 20], [12, 29], [8, 28])
    face('g', [8, 23], [25, 14], [27, 16], [27, 19], [11, 28], [8, 27])
    line(9, 23, 25, 15, 'k')
    line(9, 24, 26, 16, 'w')
    line(10, 25, 27, 17, 'h')
    stamp(7, 23, ['.gjhhg.', 'ajkkhha', 'ghaghha', 'gjaajga', 'ghhjhga', '.agggg.'])
    face('1', [8, 10], [13, 7], [23, 22], [18, 25])
    face('3', [9, 10], [12, 8], [22, 22], [19, 24])
    line(10, 10, 20, 23, '5')
    stamp(12, 10, [
      '...ggga...',
      '..jkkjha..',
      '.jh322hga.',
      'gh35632ha.',
      'jh65432ha.',
      '.h3432hg..',
      '.ag12ghg..',
      '..aghga...',
      '...aa.....',
    ])
  },
  Ring({ stamp, face, line }) {
    stamp(5, 10, [
      '.....ghjjjjjhhgga.....',
      '...gjkkjjjjjjhhggga...',
      '..hkkaaggggggaaagga..',
      '.hkhga.........aaggha.',
      'jkhga............agga.',
      'jkgga.............agha',
      'jhga..............aghg',
      'jhga..............aghg',
      'jhga..............aghg',
      'hjhga............agjha',
      '.jjhga..........agjha.',
      '.hkjhgga......agghjha.',
      '..hkkjhhgggggghhjjhg..',
      '...ghkkkjjjjjjjhhga...',
      '.....aghhhhhhhhga.....',
      '.......aaggaaaa.......',
    ])
    face('g', [9, 10], [15, 4], [23, 6], [24, 11], [19, 17], [11, 16])
    stamp(8, 3, [
      '.....jhhhhjg....',
      '...gj654345jg...',
      '..gj66554443jg..',
      '.gj6655444332jg.',
      '.h555555444322h.',
      'jh456666665433jj',
      'hg346655544332gh',
      '.g234554433321g.',
      '.gh2244333221hg.',
      '..hh22333211hg..',
      '...jh122211hj...',
      '....gh1111jg....',
      '.....gjhhjg.....',
      '......agha......',
    ])
    stamp(5, 10, ['.gkh..', 'gjkhg.', 'ghghha', '.ghhha', '..ggha'])
    stamp(21, 11, ['.gjkg.', 'ghkhg.', 'hhgha.', 'gga...'])
    stamp(10, 3, ['..w..', '..w..', 'wwwww', '..w..', '..w..'])
    line(9, 23, 13, 24, 'k')
  },
}

export const itemNames = Object.keys(drawings)
export function itemSprite(item, theme = 'Tidepool') {
  if (!itemNames.includes(item) || !Object.hasOwn(pigments, theme))
    throw Error('Choose an item and color theme')
  const board = surface(theme)
  drawings[item](board)
  return {
    kind: 'Icon',
    name: theme + ' ' + item,
    style: theme,
    size: 32,
    fps: 6,
    transparent: true,
    tracks: [{ action: 'Icon', dir: '', frames: [board.outline()] }],
  }
}
