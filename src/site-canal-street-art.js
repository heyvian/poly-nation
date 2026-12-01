'use strict';

// Uncommissioned paintings share the canal with smaller hands and roller buffs.
// These original subjects pick up the Bow, prairie ecology, movement, and mutual care.
function paintCanalStreetMural(painter, roll, x, y, width, height) {
  const paintings = [
    ['Kingfisher', paintCanalKingfisher], ['Pollinators', paintCanalPollinators],
    ['Flotilla', paintCanalFlotilla], ['Moths', paintCanalMoths], ['Hands', paintCanalHands]
  ];
  const [name, paint] = siteCanalInk(paintings, roll), role = 'Graphic_' + name,
    face = roll() < 0.5 ? 1 : -1,
    coords = points => points.map(([u,v]) => [x + u*width*face, y + v*height]),
    shape = (points, ink, depth = 0.047) => painter.fill(coords(points), depth, ink, role),
    line = (points, ink, weight = 0.025, depth = 0.054) =>
      painter.stroke(coords(points), weight*height, depth, ink, role),
    oval = (u,v,rx,ry,ink,depth) => shape(
      Array.from({ length: 12 }, (_, i) => [u + rx*Math.cos(TAU*i/12), v + ry*Math.sin(TAU*i/12)]), ink, depth),
    star = (u,v,size,ink) => {
      line([[u-size*0.027,v],[u+size*0.027,v]], ink, 0.016);
      line([[u,v-size*0.080],[u,v+size*0.080]], ink, 0.016);
    };
  paint({ shape, line, oval, star });
}

function paintCanalKingfisher({ shape, line, oval }) {
  const dark = '#254551', blue = '#397f9e', lake = '#70b6bb', brass = '#d68a57', chalk = '#eedeb2';
  // Let the bird break above the bands of water and leave bare concrete between ripples.
  for (const [rise, tint] of [[0.15,dark],[0.24,blue],[0.29,lake]]) {
    line([[-0.48,rise],[-0.33,rise+0.04],[-0.23,rise-0.02],[-0.06,rise+0.06],[0.08,rise-0.01],
      [0.21,rise+0.045],[0.31,rise+0.005],[0.46,rise+0.035]], tint, 0.032, 0.046);
  }
  shape([[-0.36,0.48],[-0.25,0.55],[-0.19,0.66],[-0.14,0.74],[-0.24,0.92],[-0.08,0.87],
    [0.05,0.78],[0.15,0.82],[0.22,0.71],[0.34,0.62],[0.21,0.57],[0.17,0.46],
    [0.05,0.37],[-0.08,0.39],[-0.19,0.46]], dark, 0.049);
  shape([[-0.23,0.89],[-0.077,0.84],[0.031,0.755],[0.105,0.78],[0.155,0.68],[0.070,0.62],
    [-0.036,0.58],[-0.14,0.68]], blue, 0.052);
  shape([[-0.165,0.75],[-0.068,0.774],[0.023,0.715],[-0.054,0.697]], lake, 0.053);
  shape([[-0.15,0.51],[-0.03,0.56],[0.102,0.61],[0.176,0.66],[0.163,0.492],[0.051,0.407],[-0.059,0.425]], brass, 0.052);
  shape([[0.081,0.62],[0.132,0.652],[0.178,0.701],[0.205,0.646],[0.163,0.566]], chalk, 0.053);
  shape([[0.203,0.683],[0.334,0.62],[0.205,0.621]], dark, 0.053);
  oval(0.16,0.732,0.012,0.039,dark,0.056);
  oval(0.164,0.745,0.004,0.012,chalk,0.058);
  line([[0.31,0.41],[0.354,0.46],[0.401,0.44],[0.438,0.47]], lake, 0.044);
}

function paintCanalPollinators({ shape, line, oval }) {
  const plum = '#544b69', violet = '#a98bbb', cream = '#ecd0a0', green = '#517465', gold = '#d99f54';
  line([[-0.44,0.16],[-0.27,0.12],[-0.1,0.20],[0.11,0.14],[0.43,0.20]], green, 0.055, 0.044);
  for (const [x, y, lean, size] of [[-0.33,0.63,0.035,0.78],[-0.18,0.84,-0.035,1],
    [0.04,0.64,0.026,0.85],[0.28,0.77,0.044,0.90]]) {
    const foot = x-lean, stemY = y-0.13;
    line([[foot,0.16],[x-lean*0.68,stemY*0.52],[x,stemY]], green, 0.042, 0.047);
    shape([[foot,0.24],[foot-0.054,0.40],[foot-0.024,0.40],[foot+0.020,0.29]], green, 0.048);
    shape([[x-0.006,0.29],[x+0.065,0.43],[x+0.051,0.27],[x+0.008,0.22]], '#879764', 0.049);
    for (const [u,v,rx,ry] of [[-0.027,-0.026,0.036,0.091],[0,0.022,0.035,0.076],[0.028,-0.015,0.040,0.093]])
      oval(x+u*size,y+v*size,rx*size,ry*size,plum,0.050);
    oval(x-0.024*size,y-0.018*size,0.029*size,0.068*size,violet,0.052);
    oval(x+0.024*size,y+0.014*size,0.030*size,0.059*size,violet,0.053);
    oval(x,y-0.036*size,0.018*size,0.034*size,gold,0.055);
  }
  oval(0.15,0.82,0.035,0.059,plum,0.051);
  oval(0.129,0.88,0.021,0.050,cream,0.053);
  oval(0.159,0.89,0.020,0.054,cream,0.053);
  for (const u of [0.133,0.157]) line([[u,0.784],[u+0.008,0.853]], gold, 0.042, 0.055);
  line([[0.203,0.82],[0.226,0.79],[0.244,0.82]], plum, 0.016, 0.055);
}

function paintCanalFlotilla({ shape, line, oval }) {
  const deep = '#334760', tide = '#547d97', foam = '#abc9bd', paper = '#ebd9af', rose = '#b9646b';
  // The current is a loose, tapered ribbon behind the folded paper figures.
  shape([[-0.48,0.38],[-0.33,0.48],[-0.17,0.40],[-0.025,0.32],[0.16,0.38],[0.32,0.58],[0.48,0.54],
    [0.37,0.44],[0.21,0.22],[0.045,0.14],[-0.11,0.18],[-0.28,0.32]], deep, 0.045);
  line([[-0.46,0.34],[-0.29,0.41],[-0.15,0.32],[-0.01,0.24],[0.20,0.32],[0.35,0.48],[0.46,0.49]], tide, 0.082, 0.049);
  line([[-0.23,0.34],[-0.11,0.29],[0.01,0.28],[0.16,0.34]], foam, 0.018, 0.052);
  for (const [x,y,s,tint] of [[-0.30,0.48,0.64,paper],[0.025,0.48,1,paper],[0.285,0.55,0.70,rose]]) {
    const boat = points => points.map(([u,v]) => [x+u*s,y+v*s]);
    shape(boat([[-0.135,0],[-0.045,0.014],[0.013,0.30],[0.075,0.015],[0.142,0.087],[0.081,-0.058],[-0.064,-0.083]]), deep, 0.052);
    shape(boat([[-0.109,-0.004],[-0.012,0.002],[0.073,0.018],[0.119,0.064],[0.071,-0.044],[-0.057,-0.065]]), tint, 0.056);
    shape(boat([[-0.039,0.016],[0.013,0.265],[0.059,0.026]]), tint, 0.057);
    line(boat([[0.01,0.018],[0.013,0.23]]), foam, 0.015, 0.059);
  }
  oval(-0.123,0.78,0.037,0.116,rose,0.048);
}

function paintCanalMoths({ shape, line, oval, star }) {
  const night = '#414a65', lilac = '#877caa', sky = '#a4b1b8', cream = '#efd9a0', orange = '#bb7c57';
  line([[-0.47,0.27],[-0.30,0.52],[-0.16,0.60],[0.014,0.49],[0.19,0.48],[0.45,0.78]], night, 0.17, 0.045);
  oval(-0.208,0.68,0.070,0.222,cream,0.049);
  oval(-0.179,0.714,0.058,0.185,night,0.051);
  for (const [x,y,s,ink] of [[-0.34,0.40,0.55,lilac],[0.05,0.60,1,lilac],[0.315,0.65,0.78,orange]]) {
    for (const side of [-1,1]) {
      const wing = points => points.map(([u,v]) => [x+u*s*side,y+v*s]);
      shape(wing([[0,0.02],[0.054,0.19],[0.12,0.29],[0.115,0.12],[0.074,0.015],
        [0.098,-0.079],[0.071,-0.20],[0.025,-0.16]]), night, 0.049);
      shape(wing([[0.012,0.014],[0.063,0.15],[0.105,0.237],[0.095,0.095],[0.058,0.018],
        [0.081,-0.084],[0.058,-0.165],[0.031,-0.13]]), ink, 0.052);
      line(wing([[0.025,-0.006],[0.068,0.072],[0.095,0.175]]), cream, 0.020, 0.054);
    }
    oval(x,y,0.012*s,0.13*s,night,0.056);
    line([[x-0.031*s,y+0.18*s],[x,y+0.103*s],[x+0.029*s,y+0.19*s]], sky, 0.015, 0.056);
  }
  star(-0.40,0.76,0.85,cream); star(0.20,0.27,0.85,cream); star(0.43,0.47,0.63,sky);
}

function paintCanalHands({ shape, line, oval, star }) {
  const dark = '#514952', copper = '#bb7766', ochre = '#d7a166', leaf = '#64876d', chalk = '#e9d9b0';
  // Two arms hold a sprout between them, with open space around the leaves.
  for (const [side, ink] of [[-1,copper],[1,ochre]]) {
    const arm = points => points.map(([u,v]) => [u*side,v]);
    shape(arm([[0.47,0.16],[0.31,0.27],[0.22,0.28],[0.148,0.31],[0.095,0.37],[0.075,0.53],
      [0.098,0.543],[0.133,0.423],[0.151,0.445],[0.123,0.607],[0.148,0.632],[0.193,0.472],
      [0.210,0.485],[0.192,0.659],[0.218,0.672],[0.25,0.512],[0.273,0.506],[0.271,0.623],
      [0.296,0.605],[0.311,0.468],[0.353,0.395],[0.474,0.348]]), ink, 0.051);
    line(arm([[0.463,0.16],[0.314,0.27],[0.216,0.281],[0.139,0.328],[0.094,0.37],[0.074,0.53]]), dark, 0.040, 0.055);
    line(arm([[0.334,0.396],[0.281,0.392],[0.235,0.356],[0.182,0.366]]), dark, 0.024, 0.055);
  }
  oval(0,0.384,0.039,0.067,dark,0.049);
  line([[0.005,0.413],[-0.007,0.57],[0.001,0.72],[0.043,0.85]], leaf, 0.043, 0.052);
  shape([[0.007,0.647],[-0.062,0.67],[-0.094,0.812],[-0.045,0.793],[-0.013,0.73]], leaf, 0.052);
  shape([[0.017,0.747],[0.049,0.89],[0.105,0.888],[0.074,0.783]], '#8da375', 0.054);
  star(-0.149,0.78,0.75,chalk); star(0.152,0.76,0.70,chalk);
}
