// Vector tables of spec/nodes/crypto.md, transcribed. Hex columns only; tests
// build values with `hex`.

export interface RVector {
  readonly id: string;
  readonly seed: string;
  readonly publicKey: string;
  readonly message: string;
  readonly signature: string;
}

const R4_MESSAGE = [
  '08b8b2b733424243760fe426a4b54908632110a66c2f6591eabd3345e3e4eb98fa6e264bf09efe12ee50f8f54e9f77b1e355f6c50544e23fb1433ddf73be84d8',
  '79de7c0046dc4996d9e773f4bc9efe5738829adb26c81b37c93a1b270b20329d658675fc6ea534e0810a4432826bf58c941efb65d57a338bbd2e26640f89ffbc',
  '1a858efcb8550ee3a5e1998bd177e93a7363c344fe6b199ee5d02e82d522c4feba15452f80288a821a579116ec6dad2b3b310da903401aa62100ab5d1a36553e',
  '06203b33890cc9b832f79ef80560ccb9a39ce767967ed628c6ad573cb116dbefefd75499da96bd68a8a97b928a8bbc103b6621fcde2beca1231d206be6cd9ec7',
  'aff6f6c94fcd7204ed3455c68c83f4a41da4af2b74ef5c53f1d8ac70bdcb7ed185ce81bd84359d44254d95629e9855a94a7c1958d1f8ada5d0532ed8a5aa3fb2',
  'd17ba70eb6248e594e1a2297acbbb39d502f1a8c6eb6f1ce22b3de1a1f40cc24554119a831a9aad6079cad88425de6bde1a9187ebb6092cf67bf2b13fd65f270',
  '88d78b7e883c8759d2c4f5c65adb7553878ad575f9fad878e80a0c9ba63bcbcc2732e69485bbc9c90bfbd62481d9089beccf80cfe2df16a2cf65bd92dd597b07',
  '07e0917af48bbb75fed413d238f5555a7a569d80c3414a8d0859dc65a46128bab27af87a71314f318c782b23ebfe808b82b0ce26401d2e22f04d83d1255dc51a',
  'ddd3b75a2b1ae0784504df543af8969be3ea7082ff7fc9888c144da2af58429ec96031dbcad3dad9af0dcbaaaf268cb8fcffead94f3c7ca495e056a9b47acdb7',
  '51fb73e666c6c655ade8297297d07ad1ba5e43f1bca32301651339e22904cc8c42f58c30c04aafdb038dda0847dd988dcda6f3bfd15c4b4c4525004aa06eeff8',
  'ca61783aacec57fb3d1f92b0fe2fd1a85f6724517b65e614ad6808d6f6ee34dff7310fdc82aebfd904b01e1dc54b2927094b2db68d6f903b68401adebf5a7e08',
  'd78ff4ef5d63653a65040cf9bfd4aca7984a74d37145986780fc0b16ac451649de6188a7dbdf191f64b5fc5e2ab47b57f7f7276cd419c17a3ca8e1b939ae49e4',
  '88acba6b965610b5480109c8b17b80e1b7b750dfc7598d5d5011fd2dcc5600a32ef5b52a1ecc820e308aa342721aac0943bf6686b64b2579376504ccc493d97e',
  '6aed3fb0f9cd71a43dd497f01f17c0e2cb3797aa2a2f256656168e6c496afc5fb93246f6b1116398a346f1a641f3b041e989f7914f90cc2c7fff357876e506b5',
  '0d334ba77c225bc307ba537152f3f1610e4eafe595f6d9d90d11faa933a15ef1369546868a7f3a45a96768d40fd9d03412c091c6315cf4fde7cb68606937380d',
  'b2eaaa707b4c4185c32eddcdd306705e4dc1ffc872eeee475a64dfac86aba41c0618983f8741c5ef68d3a101e8a3b8cac60c905c15fc910840b94c00a0b9d0',
].join('');

export const R: readonly RVector[] = [
  {
    id: 'R1',
    seed: '9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60',
    publicKey: 'd75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a',
    message: '',
    signature:
      'e5564300c360ac729086e2cc806e828a84877f1eb8e5d974d873e065224901555fb8821590a33bacc61e39701cf9b46bd25bf5f0595bbe24655141438e7a100b',
  },
  {
    id: 'R2',
    seed: '4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb',
    publicKey: '3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c',
    message: '72',
    signature:
      '92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00',
  },
  {
    id: 'R3',
    seed: 'c5aa8df43f9f837bedb7442f31dcb7b166d38535076f094b85ce3a2e0b4458f7',
    publicKey: 'fc51cd8e6218a1a38da47ed00230f0580816ed13ba3303ac5deb911548908025',
    message: 'af82',
    signature:
      '6291d657deec24024827e69c3abe01a30ce548a284743a445e3680d7db5ac3ac18ff9b538d16f290ae67f760984dc6594a7c15e9716ed28dc027beceea1ec40a',
  },
  {
    id: 'R4',
    seed: 'f5e5767cf153319517630f226876b86c8160cc583bc013744c6bf255f5cc0ee5',
    publicKey: '278117fc144c72340f67d0f2316e8386ceffbf2b2428c9c51fef7c597f1d426e',
    message: R4_MESSAGE,
    signature:
      '0aab4c900501b3e24d7cdf4663326a3a87df5e4843b2cbdb67cbf6e460fec350aa5371b1508f9f4528ecea23c436d94b5e8fcd4f681e30a6ac00a9704a188a03',
  },
  {
    id: 'R5',
    seed: '833fe62409237b9d62ec77587520911e9a759cec1d19755b7da901b96dca3d42',
    publicKey: 'ec172b93ad5e563bf4932c70e1245034c35467ef2efd4d64ebf819683467e2bf',
    message:
      'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f',
    signature:
      'dc2a4459e7369633a52b1bf277839a00201009a3efbf3ecb69bea2186c26b58909351fc9ac90b3ecfdfbc7c66431e0303dca179c138ac17ad9bef1177331a704',
  },
];

export function rRow(id: string): RVector {
  const r = R.find((x) => x.id === id);
  if (r === undefined) throw new Error(`no row ${id}`);
  return r;
}

export interface IVector {
  readonly id: string;
  readonly seed: string;
  readonly publicKey: string;
  readonly inner: string;
  readonly publicId: string;
}

export const I: readonly IVector[] = [
  {
    id: 'I1',
    seed: '9d61b19deffd5a60ba844af492ec2cc44449c5697b326919703bac031cae7f60',
    publicKey: 'd75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a',
    inner: '9b366b629639066f9993d1187b177aa44deb0e3fd5969485575bee151458fe16',
    publicId: '51a54b65d5447aaab9bc99d31ed408d7c3d7db3a861ea14b1d42cc38362a0487',
  },
  {
    id: 'I2',
    seed: '4ccd089b28ff96da9db6c346ec114e0f5b8a319f35aba624da8cf6ed4fb8a6fb',
    publicKey: '3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c',
    inner: '5bb967db2e92b7fde993461812eff10563fe822339438b28debbe25d422d8a26',
    publicId: '0a3c065c8ff70a264ad3b319f04f8e25afc6f5ceb63a2655c389577eb2d96609',
  },
  {
    id: 'I3',
    seed: 'c5aa8df43f9f837bedb7442f31dcb7b166d38535076f094b85ce3a2e0b4458f7',
    publicKey: 'fc51cd8e6218a1a38da47ed00230f0580816ed13ba3303ac5deb911548908025',
    inner: '577a3d39dfb3d64433f678bb69ae540faad55e7683055e1224d53165c6f5b0a6',
    publicId: '9022a02f34e2921a496e98a15457cf84ea611532c98e1b7b40be33e32ce7151c',
  },
  {
    id: 'I4',
    seed: 'f5e5767cf153319517630f226876b86c8160cc583bc013744c6bf255f5cc0ee5',
    publicKey: '278117fc144c72340f67d0f2316e8386ceffbf2b2428c9c51fef7c597f1d426e',
    inner: '2481aab966fb68b979acc6430786ab105f340966a970794708bf7bd1d25ed5dc',
    publicId: '76056ff50ffac65e662ebd98c796a9c9e93728d667a69fbb1c662698c0cc260f',
  },
  {
    id: 'I5',
    seed: '833fe62409237b9d62ec77587520911e9a759cec1d19755b7da901b96dca3d42',
    publicKey: 'ec172b93ad5e563bf4932c70e1245034c35467ef2efd4d64ebf819683467e2bf',
    inner: '05109f84710d43b39f261cbef3d5893a6ead9c5544662a19b3e26bdf22275667',
    publicId: 'e845ba21d685fe683511c3e1950392ccd2994879c2e54e6b16627a59baa80572',
  },
  {
    id: 'I6',
    seed: '0000000000000000000000000000000000000000000000000000000000000000',
    publicKey: '3b6a27bcceb6a42d62a3a8d02a6f0d73653215771de243a63ac048a18b59da29',
    inner: '3e3add588a32939d249eced34373ebdc2af1743c22c2c307508a87609d3d4953',
    publicId: 'ddf108202d501e4a86dff1b0e5bf95ab4dfe1a2a7f4835242b508b38bda7dee0',
  },
  {
    id: 'I7',
    seed: '0102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f20',
    publicKey: '79b5562e8fe654f94078b112e8a98ba7901f853ae695bed7e0e3910bad049664',
    inner: '0aaba576ca077556fdce9366ba4906fd9196e93943950f329cac7bc4d02c6edb',
    publicId: 'ddcab291e843f64ab05bf79f0deef1ab80600109ea3b63c19e4cff3c4e7c0cf3',
  },
  {
    id: 'I8',
    seed: 'ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff',
    publicKey: '76a1592044a6e4f511265bca73a604d90b0529d1df602be30a19a9257660d1f5',
    inner: '9c2264fd7c2bffba7c89640203fffd5eee90a84f459cf7a45ea1a32f2d17ccea',
    publicId: '1d5f8f8be11e44e7b2804b702b2edd11ce1d9888d326da999fc067a1f395264d',
  },
];

export function iRow(id: string): IVector {
  const r = I.find((x) => x.id === id);
  if (r === undefined) throw new Error(`no row ${id}`);
  return r;
}

export const I9 = {
  key: '02' + '00'.repeat(31),
  inner: 'a7f3ed5881e58b1c7d980eb75922e421c97237601e7199ba5b5d1499f5e025f4',
  publicId: 'd4ca39dc408afecdfd1b8a5e5f6c6bc7aab45593023a37899ad405502e4750bb',
} as const;

/** Q1, not normative: SHA-256(SHA-256(raw key)) for I1. */
export const Q1_RAW_HASH_I1 = '88d25bd4c15a334e9e34745730612a0c010eed4ab239e2b5fbca02c959c958be';

export interface DVector {
  readonly id: string;
  readonly a: string;
  readonly b: string;
  readonly cmp: -1 | 0 | 1;
  readonly q: string;
  readonly inner: string;
  readonly sessionId: string;
}

const D1_Q =
  '70726f74300a3c065c8ff70a264ad3b319f04f8e25afc6f5ceb63a2655c389577eb2d9660951a54b65d5447aaab9bc99d31ed408d7c3d7db3a861ea14b1d42cc38362a0487';
const D1_INNER = 'fdaa65d6972b69ab707a3093ebe8ce7a51fcb98ca512e155477a524068da17ea';

export const DTABLE: readonly DVector[] = [
  {
    id: 'D1',
    a: 'I1',
    b: 'I2',
    cmp: 1,
    q: D1_Q,
    inner: D1_INNER,
    sessionId: 'b27d1dbcd7c1a12807c0b5e198e746cd6c43b59a67564d744023653090cbe527',
  },
  {
    id: 'D2',
    a: 'I2',
    b: 'I1',
    cmp: -1,
    q: D1_Q,
    inner: D1_INNER,
    sessionId: 'b27d1dbcd7c1a12807c0b5e198e746cd6c43b59a67564d744023653090cbe527',
  },
  {
    id: 'D3',
    a: 'I1',
    b: 'I3',
    cmp: -1,
    q: '70726f743051a54b65d5447aaab9bc99d31ed408d7c3d7db3a861ea14b1d42cc38362a04879022a02f34e2921a496e98a15457cf84ea611532c98e1b7b40be33e32ce7151c',
    inner: '72fdafe82f98cb6a06c9219f2ab64898569ecacb264b3a2af1db879d30d2e621',
    sessionId: '013219f8bf3893758dcf5a186bd3a57f6fc5958ee935a956576e863ae190430b',
  },
  {
    id: 'D4',
    a: 'I2',
    b: 'I3',
    cmp: -1,
    q: '70726f74300a3c065c8ff70a264ad3b319f04f8e25afc6f5ceb63a2655c389577eb2d966099022a02f34e2921a496e98a15457cf84ea611532c98e1b7b40be33e32ce7151c',
    inner: '9f66920b936151c7fcad3aa5d8184e56488dd6ac3338750f5d85e33a74e5e8ce',
    sessionId: '09599e851f2fe924ef391530aa4f5b1eaaadfc01e5a8793b8cefff96268bc4a3',
  },
  {
    id: 'D5',
    a: 'I4',
    b: 'I5',
    cmp: -1,
    q: '70726f743076056ff50ffac65e662ebd98c796a9c9e93728d667a69fbb1c662698c0cc260fe845ba21d685fe683511c3e1950392ccd2994879c2e54e6b16627a59baa80572',
    inner: 'b32422b4873fc599e78f8aa66cc4d7ca4c500c1f69bf8e982b20b167e2c041a0',
    sessionId: '1303ce441a5a7ef1f1b003b1de364bb4ad3504122a3d94588690fe82a5d62602',
  },
  {
    id: 'D6',
    a: 'I6',
    b: 'I7',
    cmp: 1,
    q: '70726f7430ddcab291e843f64ab05bf79f0deef1ab80600109ea3b63c19e4cff3c4e7c0cf3ddf108202d501e4a86dff1b0e5bf95ab4dfe1a2a7f4835242b508b38bda7dee0',
    inner: '6afcf0941eddd88d452ee8bb8a7bd1b3b3d846911834323ee84867bc3e962ca3',
    sessionId: '84300ff198f620411b7e8c388987e82132379ee66745cd9d700d3a254839998b',
  },
  {
    id: 'D7',
    a: 'I7',
    b: 'I8',
    cmp: 1,
    q: '70726f74301d5f8f8be11e44e7b2804b702b2edd11ce1d9888d326da999fc067a1f395264dddcab291e843f64ab05bf79f0deef1ab80600109ea3b63c19e4cff3c4e7c0cf3',
    inner: '8ab2ca013d0012afbb30a58a52aee0159c3a13f9fd78b97c235a5e5cfd2b40c5',
    sessionId: 'e070a7a9356dd1826e2898e3eb6bb52d4247e9ff23d1b6562f997e7b486c12ff',
  },
  {
    id: 'D8',
    a: 'I1',
    b: 'I1',
    cmp: 0,
    q: '70726f743051a54b65d5447aaab9bc99d31ed408d7c3d7db3a861ea14b1d42cc38362a048751a54b65d5447aaab9bc99d31ed408d7c3d7db3a861ea14b1d42cc38362a0487',
    inner: 'ba2039067ffc2453e1705412842a484e127a503a5a66a9045219f245607531f1',
    sessionId: 'b7b93abaf37bea66d66eecd20a93eba0db9a2734afc1a913935148aa909c3a38',
  },
];

export interface CVector {
  readonly id: string;
  readonly a: string;
  readonly b: string;
  readonly result: -1 | 0 | 1;
}

export const C: readonly CVector[] = [
  { id: 'C1', a: iRow('I1').publicId, b: iRow('I2').publicId, result: 1 },
  { id: 'C2', a: iRow('I2').publicId, b: iRow('I1').publicId, result: -1 },
  { id: 'C3', a: iRow('I3').publicId, b: iRow('I3').publicId, result: 0 },
  { id: 'C4', a: '80' + '00'.repeat(31), b: '7f' + 'ff'.repeat(31), result: 1 },
];

/** SV rows: values are built in the test (they need syrup helpers). */
export const SV = {
  SV1: {
    encoded: '352268656c6c6f',
    signature:
      'a3627446889d4ab22b950b8312ade0d58a7ac4abe33cc43eecbe27f50485749d2be64f440adf66a0843a5ff038b4c2d4789edfd6b6642bd7121db729528ec403',
  },
  SV2: {
    encoded: '5b312b322b332b5d',
    signature:
      'd3048fbf6369b5ef846ea7c609b5776770c08f323ebfb13be26e284ba42e148b38ca0754b5949e47eda109a03a02770a29ddba3322dd13189709ffa128258c08',
  },
  SV3: {
    encoded:
      '3c3131276d792d6c6f636174696f6e3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e3e',
    signature:
      'ec36ec26635508466ff35297ce4f151a5917987368964767ce129e4a839842c867df98fe6ad27d314469449b8a349c49d19581d19584d969d8029bba0ec2fd02',
  },
  SV4: {
    encoded: '7b312761323a00ff312762747d',
    signature:
      '57c911874090e2623230bf58aad69bea8f662235050ec4f9becee33235440941058d1dabd87386fcda5ab5df208dba6764d87ef0dffcba2bfdda4e78a1ef490f',
  },
  SV5: {
    encoded: '7b312761323a00ff312762747d',
    signature:
      '57c911874090e2623230bf58aad69bea8f662235050ec4f9becee33235440941058d1dabd87386fcda5ab5df208dba6764d87ef0dffcba2bfdda4e78a1ef490f',
  },
  SV6: {
    encoded:
      '3c313727646573633a68616e646f66662d6769766533323a3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7936226131623263337b3422686f737439223132372e302e302e313422706f72743422343030307d3e33323a111111111111111111111111111111111111111111111111111111111111111133323a51a54b65d5447aaab9bc99d31ed408d7c3d7db3a861ea14b1d42cc38362a048733323a22222222222222222222222222222222222222222222222222222222222222223e',
    signature:
      '72b53fba174205df4f35d4bcd0df944f034214b12f5b108a62a460830c31f5b5ebc75e86d94e669fd820a42915879d61f9e8909022fb504b4f7ef89e50b2870a',
  },
  SV7: {
    encoded: '303a',
    signature:
      '4a904702ac65e623520fa0f9c69f6c78788199b0e75bd0938bdf3c763bd4e1b37e6e61afbec24ed068cec75332a88059f3e063a80931f9371b06bc60512fe00c',
  },
} as const;

export interface VVector {
  readonly id: string;
  readonly kase: string;
  readonly publicKey: string;
  readonly message: string;
  readonly signature: string;
}

const PK2 = '3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c';
const SIG2 =
  '92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00';
const ID_R_S0 = '01' + '00'.repeat(63);

/** N: verify returns false. */
export const N: readonly VVector[] = [
  { id: 'N1', kase: 'message bit flipped', publicKey: PK2, message: '73', signature: SIG2 },
  { id: 'N2', kase: 'message extended', publicKey: PK2, message: '7200', signature: SIG2 },
  { id: 'N3', kase: 'message empty', publicKey: PK2, message: '', signature: SIG2 },
  {
    id: 'N4',
    kase: 'R byte 0 bit 0 flipped',
    publicKey: PK2,
    message: '72',
    signature:
      '93a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00',
  },
  {
    id: 'N5',
    kase: 'R byte 31 bit 7 (x sign) flipped',
    publicKey: PK2,
    message: '72',
    signature:
      '92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb695a085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00',
  },
  {
    id: 'N6',
    kase: 'S byte 0 bit 0 flipped',
    publicKey: PK2,
    message: '72',
    signature:
      '92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da095ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00',
  },
  {
    id: 'N7',
    kase: 'S byte 31 bit 7 set (S >= 2^255)',
    publicKey: PK2,
    message: '72',
    signature:
      '92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c80',
  },
  {
    id: 'N8',
    kase: 'S replaced by S + L',
    publicKey: PK2,
    message: '72',
    signature:
      '92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69daf52db7415978abc61b2c2eb6aeebfca0387b2eaeb4302aeeb00d291612bb0c10',
  },
  {
    id: 'N9',
    kase: 'S replaced by S + 8L',
    publicKey: PK2,
    message: '72',
    signature:
      '92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da70f96fcc112e2c2ff875f32ac5c01533397b2eaeb4302aeeb00d291612bb0c80',
  },
  {
    id: 'N10',
    kase: 'S replaced by L',
    publicKey: PK2,
    message: '72',
    signature:
      '92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69daedd3f55c1a631258d69cf7a2def9de1400000000000000000000000000000010',
  },
  {
    id: 'N11',
    kase: 'S replaced by 2^256 - 1',
    publicKey: PK2,
    message: '72',
    signature:
      '92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69daffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff',
  },
  {
    id: 'N12',
    kase: 'key byte 0 bit 0 flipped (still on the curve)',
    publicKey: '3c4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c',
    message: '72',
    signature: SIG2,
  },
  {
    id: 'N13',
    kase: 'key byte 31 bit 7 (x sign) flipped (on the curve)',
    publicKey: '3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4668c',
    message: '72',
    signature: SIG2,
  },
  {
    id: 'N14',
    kase: "wrong key (R1's key, R2's message and signature)",
    publicKey: 'd75a980182b10ab7d54bfed3c964073a0ee172f3daa62325af021a68f707511a',
    message: '72',
    signature: SIG2,
  },
  { id: 'N15', kase: 'signature all zero', publicKey: PK2, message: '72', signature: '00'.repeat(64) },
  {
    id: 'N16',
    kase: 'R and S swapped',
    publicKey: PK2,
    message: '72',
    signature:
      '085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c0092a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da',
  },
  {
    id: 'N17',
    kase: 'key off the curve (y = 2)',
    publicKey: '02' + '00'.repeat(31),
    message: '72',
    signature: ID_R_S0,
  },
  {
    id: 'N18',
    kase: 'key = identity, R = identity, S = L',
    publicKey: '01' + '00'.repeat(31),
    message: '72',
    signature: '01' + '00'.repeat(31) + 'edd3f55c1a631258d69cf7a2def9de1400000000000000000000000000000010',
  },
  {
    id: 'N19',
    kase: 'key = identity encoded non-canonically (y = p + 1)',
    publicKey: 'ee' + 'ff'.repeat(30) + '7f',
    message: '72',
    signature: ID_R_S0,
  },
  {
    id: 'N20',
    kase: 'key = identity with x0 = 1',
    publicKey: '01' + '00'.repeat(30) + '80',
    message: '72',
    signature: ID_R_S0,
  },
  {
    id: 'N21',
    kase: 'key = order-2 point (y = p - 1) with x0 = 1',
    publicKey: 'ec' + 'ff'.repeat(31),
    message: '6d31',
    signature: ID_R_S0,
  },
  {
    id: 'N22',
    kase: 'key = order-4 point encoded non-canonically (y = p)',
    publicKey: 'ed' + 'ff'.repeat(30) + '7f',
    message: '6e30',
    signature: ID_R_S0,
  },
  {
    id: 'N23',
    kase: 'R = identity encoded non-canonically (y = p + 1); key = identity, S = 0',
    publicKey: '01' + '00'.repeat(31),
    message: '72',
    signature: 'ee' + 'ff'.repeat(30) + '7f' + '00'.repeat(32),
  },
  {
    id: 'N24',
    kase: 'R = identity with x0 = 1; key = identity, S = 0',
    publicKey: '01' + '00'.repeat(31),
    message: '72',
    signature: '01' + '00'.repeat(30) + '80' + '00'.repeat(32),
  },
  {
    id: 'N25',
    kase: 'mixed-order key, signature valid only under the cofactored equation',
    publicKey: '9158312a9a8d6e3b34c891d6d61444f8b8211c5117ebad15bdb0bd68b07e0245',
    message: '7130',
    signature:
      '2c7a9b7149d718607b35164e1cdc3fb4c326eb37e20e9723b50b00f6724ddc5d71c46dc991405fb93119adf471912eb65421c919c8183847dcb4b87e0482b100',
  },
];

/** N19-N22: rows where the byte test changes the platform's answer. */
export const N_PLATFORM_TRUE = ['N19', 'N20', 'N21', 'N22'] as const;

/** P: verify returns true. */
export const PTABLE: readonly VVector[] = [
  {
    id: 'P1',
    kase: 'key = identity (small order), R = identity, S = 0',
    publicKey: '01' + '00'.repeat(31),
    message: '',
    signature: ID_R_S0,
  },
  {
    id: 'P2',
    kase: 'same, another message',
    publicKey: '01' + '00'.repeat(31),
    message: '72',
    signature: ID_R_S0,
  },
  {
    id: 'P3',
    kase: 'key = order-4 point 00{32} (k = 0 mod 4)',
    publicKey: '00'.repeat(32),
    message: '6e35',
    signature: ID_R_S0,
  },
  {
    id: 'P4',
    kase: 'key = order-2 point ec ff{30} 7f (k even)',
    publicKey: 'ec' + 'ff'.repeat(30) + '7f',
    message: '6d31',
    signature: ID_R_S0,
  },
  {
    id: 'P5',
    kase: 'mixed-order key (as N25), k = 0 mod 8',
    publicKey: '9158312a9a8d6e3b34c891d6d61444f8b8211c5117ebad15bdb0bd68b07e0245',
    message: '713131',
    signature:
      '31aed49828d2be86d024fab9f84cd3a3fd47106c4cff24580943e5133debfc02e4b3a461967b95eb1ef8660b020e175ba9fa5adda4f5dd4a685f5ea0c57cc90b',
  },
];

/** N25's order-8 point T. */
export const T8 = 'c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac037a';
