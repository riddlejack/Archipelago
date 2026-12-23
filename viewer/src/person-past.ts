// What people had on in years gone by, for a world as an old photo shows it. A row holds from its year until the next one's;
// past the last, clothes are today's (person-dress.ts). It goes for the everyday clothes that most of the world shares: what is
// worn in one country only changed far less. The shares are judged from street photographs of each time, not counted.

export interface Past {
  /** the first year of it */
  from: number;
  /** trousers: women's, men's */
  legs: [f: string, m: string];
  /** how many of those are jeans, of the makes that can be */
  jeans: [f: number, m: number];
  denim: string;
  /** what other trousers are of */
  cloth: string;
  /** tops by how warm it is: over 25 as it feels, over 18.5, over 12, over 5, and below */
  f: readonly [string, string, string, string, string];
  m: readonly [string, string, string, string, string];
  /** women in a skirt or, where it is warm enough, a dress; and how long skirts are */
  skirts: number; skirt: string;
  /** jackets and coats: the sober and the strong colours, and how much oftener than now a strong one is taken, for shirts too */
  outer: string; bold: string; loud: number;
  /** share of shirts in checks, of T-shirts with something on them, and of jackets in two colours */
  check: number; print: number; two: number;
  /** what feet are in: women's, men's */
  shoes: [f: string, m: string];
  /** hair: women's, men's where it is not coily, and men's where it is. An empty one leaves it as it is now */
  hair: [f: string, m: string, coily: string];
  /** hats of grown men and women, and how many wear one when the weather does not ask for it */
  hats: [f: string, m: string]; hatted: [f: number, m: number];
  /** men past thirty in a jacket with lapels where it is cool enough, and in a tie */
  suits: number; ties: number;
}

const LONG = 'long:3 wavy:3 bob:3 pony:2 fringe:3 curls:1';
export const PASTS: readonly Past[] = [
  {
    from: 0, legs: ['fLegs:1', 'mDress:6 mWide:4'], jeans: [0, 0], denim: '2f3b52:1', cloth: '23211f:7 3a3530:6 4f463b:4 5b5a56:3 2b2f3a:3',
    f: ['fBlouse:6', 'fBlouse:6', 'fBlouse:3 fJacket:2 fCardigan:1', 'fCoat:6', 'fCoat:6'], m: ['mShirtIn:6', 'mShirtIn:4 mBlazer:4', 'mBlazer:8', 'mBlazer:3 mCoat:4 mCoatOpen:3', 'mCoat:6'],
    skirts: 1, skirt: 'fMaxiSkirt:1', outer: '1e1c1b:8 2e2a27:6 4a3f34:4 2a2f38:4 5a5a55:3', bold: '5a2a2a:2 2f4238:2 6b5a3a:2 3a3f5a:2', loud: 0.3, check: 0.1, print: 0, two: 0,
    shoes: ['boot:6 flat:4', 'boot:6 leather:4'], hair: ['bun:5 lowBun:6', 'sidePart:6 crop:4 thin:1', 'buzz:1'], hats: ['sunhat:4 headscarf:3', 'flat:5 bowler:3 fedora:2'], hatted: [0.6, 0.86], suits: 0.9, ties: 0.5,
  },
  {
    from: 1920, legs: ['fLegs:1', 'mDress:7 mWide:4'], jeans: [0, 0.03], denim: '2c3a56:1', cloth: '2b2927:6 4a443b:5 6b6252:4 5b5d60:4 2b3040:3 8a7d66:2',
    f: ['fShort:4 fBlouse:3', 'fBlouse:5 fCardigan:1', 'fCardigan:3 fJacket:2 fCoatOpen:1', 'fCoat:6', 'fCoat:6'], m: ['mShirtIn:6 mShirtShortIn:1', 'mShirtIn:4 mBlazer:4', 'mBlazer:8 mKnit:1', 'mCoat:4 mCoatOpen:4 mBlazer:2', 'mCoat:6'],
    skirts: 1, skirt: 'fMidiSkirt:7 fKnee:2 fPleated:2', outer: '1e1d1d:6 34302c:5 5a4a3a:4 2a3142:4 6b6b66:4 8a7656:2', bold: '6b2a2e:3 2f4a3c:3 7a5a2e:2 3a4a6b:3', loud: 0.6, check: 0.12, print: 0, two: 0,
    shoes: ['flat:7 leather:3', 'leather:8 boot:3'], hair: ['bob:5 wavy:1 lowBun:4', 'sidePart:7 crop:3 thin:1', 'buzz:1'], hats: ['sunhat:5 headscarf:2', 'fedora:5 flat:4'], hatted: [0.5, 0.75], suits: 0.8, ties: 0.7,
  },
  {
    from: 1946, legs: ['fStraight:4 fSkinny:2', 'mDress:6 mWide:5 mStraight:2'], jeans: [0.15, 0.2], denim: '2b3a5a:4 41577a:2', cloth: '2e3038:5 5c5a55:5 7a705e:5 8f8a7d:3 3a4250:4 4a3f34:3',
    f: ['fShort:5 fBlouse:3', 'fBlouse:5 fCardigan:3 fShirt:1', 'fCardigan:5 fJacket:2 fCoatOpen:2', 'fCoat:6 fCoatOpen:2', 'fCoat:6'], m: ['mShirtShortIn:4 mShirtIn:4 mTee:1', 'mShirtIn:5 mBlazer:3', 'mBlazer:5 mJacket:3 mKnit:1', 'mCoat:4 mCoatOpen:3 mJacket:2', 'mCoat:6'],
    skirts: 0.85, skirt: 'fMidiSkirt:6 fKnee:3 fPleated:3 fPencil:2', outer: '26262a:5 5b5d62:5 8a7a60:5 2b3650:4 6b5742:3', bold: '9a3a38:3 3a6b58:3 c0a050:2 4a6a94:3 b87a80:2', loud: 0.9, check: 0.2, print: 0, two: 0,
    shoes: ['flat:8 leather:2', 'leather:9 sneaker:1'], hair: ['bob:4 curly:3 wavy:3 lowBun:2', 'sidePart:7 crop:4 quiff:2 thin:1', 'buzz:1'], hats: ['headscarf:3 sunhat:2', 'fedora:6 flat:2'], hatted: [0.25, 0.42], suits: 0.6, ties: 0.7,
  },
  {
    from: 1962, legs: ['fStraight:5 fSkinny:3 fFlare:1', 'mDress:6 mStraight:5 mSlim:2'], jeans: [0.2, 0.35], denim: '2b3a5a:4 41577a:3', cloth: '2a2c33:5 5c5a55:4 8a7d66:4 4a4f45:3 3a4250:4',
    f: ['fShort:3 fTeeIn:2 fBlouse:3', 'fBlouse:4 fCardigan:3 fKnit:1', 'fCardigan:4 fJacket:2 fKnit:2 fRoll:2', 'fCoat:6 fCoatOpen:2', 'fCoat:6'], m: ['mShirtShortIn:4 mPolo:2 mTee:2 mShirtIn:2', 'mShirtIn:5 mPolo:1 mBlazer:2', 'mBlazer:4 mJacket:3 mKnit:2', 'mCoat:4 mJacket:3', 'mCoat:5 mPark:2'],
    skirts: 0.65, skirt: 'fKnee:7 fPencil:2 fPleated:2', outer: '232327:5 5b5d62:4 a08a64:5 2b3650:4 6b5742:3', bold: 'b8433a:3 2f7a6a:3 d0982e:3 4a78a8:3 c87a8a:2 7a8a3a:2', loud: 1.2, check: 0.2, print: 0.04, two: 0,
    shoes: ['flat:7 leather:2 tall:1', 'leather:8 sneaker:2'], hair: ['bob:6 fringe:3 long:2 wavy:1', 'sidePart:7 crop:3 wavyMan:1 thin:1', 'buzz:2 curly:1'], hats: ['headscarf:3', 'fedora:3 flat:1'], hatted: [0.1, 0.12], suits: 0.5, ties: 0.75,
  },
  {
    from: 1970, legs: ['fFlare:9 fStraight:3 fWide:2', 'mStraight:5 mWide:7 mDress:2'], jeans: [0.55, 0.55], denim: '2f4468:4 4d6a94:4 7892b0:2', cloth: '6b4f36:4 8a6f4a:4 4a4438:3 9a8a6a:3 3a4250:2 5a6048:2',
    f: ['fTeeIn:4 fShort:2 fTank:2 fBlouse:2', 'fTeeIn:3 fBlouse:3 fShirt:2 fKnit:1', 'fKnit:3 fRoll:3 fCardigan:3 fJacket:3', 'fCoat:4 fCoatOpen:3 fJacket:3', 'fCoat:5 fPark:2'], m: ['mTee:4 mPolo:2 mShirtShort:3 mTank:1', 'mShirt:4 mShirtIn:3 mTee:2', 'mJacket:5 mShirt:2 mKnit:2 mBlazer:2', 'mJacket:4 mCoatOpen:3 mPark:2', 'mPark:5 mCoat:3'],
    skirts: 0.35, skirt: 'fKnee:4 fMidiSkirt:4 fMaxiSkirt:3', outer: '5a3f2a:6 7a5a38:4 2b2b2e:4 a5875f:3 3f5478:4 4a4f3a:3', bold: 'b5642a:5 c79a34:4 8a3a2a:3 5a7a4a:3 3f6f8a:2 7a4a6a:2', loud: 1.4, check: 0.34, print: 0.16, two: 0.1,
    shoes: ['flat:4 sandal:2 tall:3 sneaker:2', 'leather:5 boot:3 sneaker:4'], hair: ['long:6 wavy:4 fringe:2 bob:2', 'wavyMan:6 sidePart:4 curly:2 bob:2 thin:1', 'afro:6 curly:3 buzz:2'], hats: ['', 'cap:2 cowboy:1'], hatted: [0, 0.05], suits: 0.3, ties: 0.6,
  },
  {
    from: 1980, legs: ['fMom:8 fSkinny:4 fStraight:4', 'mStraight:8 mSlim:4 mDress:3 mJogger:1'], jeans: [0.62, 0.66], denim: '5b7ba6:5 86a0be:4 3f5a84:4 a6b8c8:2', cloth: '3a3c42:4 8a8c8c:3 a3947a:3 2b3450:3 1f1f22:3 6b5a48:2',
    f: ['fTeeIn:3 fTeeWide:4 fTank:2 fShort:2', 'fTeeWide:3 fBlouse:4 fShirt:2 fKnit:2', 'fKnit:5 fJacket:4 fBlazer:3 fHood:2 fCardigan:1', 'fCoatOpen:4 fCoat:2 fPuffer:3 fJacket:2 fTrench:1', 'fPuffer:4 fPark:3 fCoat:3'], m: ['mTee:6 mPolo:3 mTank:1 mShirtShort:2', 'mShirt:4 mTee:3 mPolo:2 mHood:1', 'mJacket:7 mRain:3 mHood:3 mKnit:3 mZip:2 mBlazer:1', 'mPuffer:4 mJacket:4 mPark:3 mCoatOpen:1', 'mPuffer:5 mPark:5'],
    skirts: 0.24, skirt: 'fMidiSkirt:4 fKnee:4 fPleated:2 fPencil:1', outer: '4f6f9c:7 6f8db4:3 1c1c1f:5 5a3f2a:4 2b3650:4 8a8c8e:3 a5875f:2', bold: 'c8363a:4 2f63b0:5 d8a82a:3 3a8a7a:3 b84a8a:3 6a4a9a:3 e0ddd4:4 d8642a:2', loud: 1.6, check: 0.24, print: 0.42, two: 0.42,
    shoes: ['flat:4 sneaker:5 tall:1', 'sneaker:8 leather:4 boot:1'], hair: ['curls:4 wavy:6 bob:3 fringe:3 long:1 pony:1', 'wavyMan:5 sidePart:5 crop:3 curly:3 bob:1 thin:1', 'curly:3 coils:3 buzz:3 afro:1'], hats: ['', 'cap:1'], hatted: [0, 0.08], suits: 0.22, ties: 0.65,
  },
  {
    from: 1989, legs: ['fMom:9 fStraight:8 fSkinny:3 fWide:3', 'mStraight:9 mWide:7 mDress:2 mJogger:1 mCargo:1'], jeans: [0.68, 0.70], denim: '4a6a98:6 6b88ae:5 8ea4bc:3 34507c:4 2b3a58:2 1c1c20:2', cloth: '1c1c20:4 a3947a:5 5c6152:3 6f6452:3 2b3450:3 8b8c8c:2',
    f: ['fTeeWide:4 fTeeIn:3 fTank:2 fTee:2', 'fTeeWide:3 fShirt:4 fTeeIn:2 fKnit:2', 'fKnit:5 fJacket:4 fHood:3 fShirt:3 fBlazer:2 fRain:1', 'fCoatOpen:4 fCoat:2 fPuffer:3 fJacket:3 fTrench:1', 'fPuffer:4 fPark:4 fCoat:3'], m: ['mTeeWide:6 mTee:3 mPolo:2 mShirtShort:2 mTank:1', 'mTeeWide:4 mShirt:5 mTee:2 mPolo:1 mHood:1', 'mJacket:6 mHood:4 mShirt:4 mRain:3 mKnit:3 mZip:2', 'mPuffer:4 mJacket:4 mPark:4 mRain:1 mCoatOpen:1', 'mPuffer:5 mPark:6'],
    skirts: 0.15, skirt: 'fMidiSkirt:5 fMaxiSkirt:3 fKnee:3', outer: '4a6a98:7 6b88ae:3 1a1a1d:6 4a3222:5 26324e:4 34463a:4 8a6f4a:2 5a5e63:2', bold: '8a2430:5 1f5a4a:5 2a4f9a:5 5a3a86:3 c08a2a:3 2f8a8a:3 b8382e:3 d8d5cc:3', loud: 1.3, check: 0.52, print: 0.44, two: 0.48,
    shoes: ['sneaker:6 boot:4 flat:3', 'sneaker:8 boot:4 leather:3'], hair: [LONG, 'sidePart:5 wavyMan:5 crop:4 curly:2 bob:1 buzz:1 thin:1', 'coils:4 buzz:5 locs:1'], hats: ['', 'cap:1'], hatted: [0.02, 0.14], suits: 0.14, ties: 0.6,
  },
  {
    from: 1999, legs: ['fFlare:10 fStraight:6 fWide:2', 'mStraight:9 mWide:6 mCargo:4 mDress:2'], jeans: [0.68, 0.62], denim: '2f4468:5 4a6285:5 6b88ae:3 1f2637:3', cloth: '1c1c20:5 8a7c64:5 5c6152:3 6f6452:3 4a4a48:3',
    f: ['fTank:4 fTee:6 fTeeIn:1', 'fTee:5 fKnit:2 fShirt:2 fHood:1', 'fJacket:5 fHood:4 fKnit:3 fCardigan:2 fRain:1', 'fCoat:4 fPuffer:4 fJacket:3 fPark:1', 'fPuffer:5 fPark:4 fCoat:2'], m: ['mTeeWide:4 mTee:4 mPolo:3 mShirtShort:3', 'mTee:4 mShirt:4 mPolo:2 mHood:2', 'mHood:5 mJacket:5 mZip:3 mKnit:2 mShirt:2', 'mPuffer:4 mJacket:4 mPark:3 mCoat:1', 'mPuffer:5 mPark:6'],
    skirts: 0.14, skirt: 'fKnee:5 fMidiSkirt:3', outer: '1a1a1d:9 26324e:5 5a5e63:4 4a3222:4 4a6285:4 5c6152:3 a58b66:2', bold: '8a2430:4 2a4f8a:4 b8382e:3 d8d5cc:4 5a8ab0:3 c0607a:3 6a7a3a:2', loud: 1.1, check: 0.24, print: 0.44, two: 0.22,
    shoes: ['sneaker:6 boot:3 flat:3', 'sneaker:9 leather:3 boot:2'], hair: ['long:7 pony:3 bob:2 wavy:1 lowBun:1', 'crop:6 sidePart:3 quiff:2 buzz:3 wavyMan:1 thin:1', 'buzz:6 cornrows:2 coils:1 locs:1'], hats: ['', 'cap:1'], hatted: [0.02, 0.14], suits: 0.12, ties: 0.5,
  },
];
/** The clothes of a year, or null when it is near enough to now. */
export function past(year: number | undefined): Past | null {
  if (year === undefined || year >= 2009) return null;
  let q = PASTS[0];
  for (const p of PASTS) if (p.from <= year) q = p;
  return q;
}
/** Telephones to look at came in then: until about that year hands had something else to do. */
export const PHONES = 2004;
