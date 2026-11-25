// The vector tables of spec/nodes/locators.md (U, N, M, F, L), transcribed
// exactly. `pl` and `sr` are the reference builders of the normal forms that
// the spec writes as `peerLocator(...)` and `sturdyRef(...)`; the tests also
// check that the implementation's constructors give the same values.
import { record, struct, symbol, type SyrupStructEntry, type SyrupValue } from '../../syrup/index.ts';
import type { HintEntry, Locator, LocatorErrorCode } from '../index.ts';
import { hex } from './helpers.ts';
import { pl, sr } from './ref.ts';

/** `P` of the Vectors notation. */
export const P = record(symbol('ocapn-peer'), [symbol('tcp'), 'd', false]);

export interface URow {
  readonly id: string;
  readonly uri: string;
  readonly loc: Locator;
  readonly syrup: string;
}

export const U: readonly URow[] = [
  { id: 'U1', uri: 'ocapn://abc.onion', loc: pl('onion', 'abc'), syrup: '3c3130276f6361706e2d7065657235276f6e696f6e3322616263663e' },
  { id: 'U2', uri: 'ocapn://vww6ybal4bd7szmgncyruucpgfkqahzddi37ktceo3ah7ngmcopnpyyd.onion', loc: pl('onion', 'vww6ybal4bd7szmgncyruucpgfkqahzddi37ktceo3ah7ngmcopnpyyd'), syrup: '3c3130276f6361706e2d7065657235276f6e696f6e353622767777367962616c34626437737a6d676e6379727575637067666b7161687a64646933376b7463656f336168376e676d636f706e70797964663e' },
  { id: 'U3', uri: 'ocapn://a2ef69ddd5f84840970612ff660f5058.tcp-testing-only?host=127.0.0.1&port=22045', loc: pl('tcp-testing-only', 'a2ef69ddd5f84840970612ff660f5058', [['host', '127.0.0.1'], ['port', '22045']]), syrup: '3c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7933322261326566363964646435663834383430393730363132666636363066353035387b3422686f737439223132372e302e302e313422706f7274352232323034357d3e' },
  { id: 'U4', uri: 'ocapn://a.b.c.tcp', loc: pl('tcp', 'a.b.c'), syrup: '3c3130276f6361706e2d7065657233277463703522612e622e63663e' },
  { id: 'U5', uri: 'ocapn://x..tcp', loc: pl('tcp', 'x.'), syrup: '3c3130276f6361706e2d7065657233277463703222782e663e' },
  { id: 'U6', uri: 'ocapn://.x.tcp', loc: pl('tcp', '.x'), syrup: '3c3130276f6361706e2d70656572332774637032222e78663e' },
  { id: 'U7', uri: 'ocapn://..tcp', loc: pl('tcp', '.'), syrup: '3c3130276f6361706e2d70656572332774637031222e663e' },
  { id: 'U8', uri: 'ocapn://QmYyQSo1c1Ym7orWxLYvCrM2EmxFTANf8wXmmE7DWjhx4N.libp2p', loc: pl('libp2p', 'QmYyQSo1c1Ym7orWxLYvCrM2EmxFTANf8wXmmE7DWjhx4N'), syrup: '3c3130276f6361706e2d7065657236276c6962703270343622516d597951536f316331596d376f7257784c597643724d32456d784654414e663877586d6d453744576a6878344e663e' },
  { id: 'U9', uri: 'ocapn://a%20b.tcp', loc: pl('tcp', 'a b'), syrup: '3c3130276f6361706e2d7065657233277463703322612062663e' },
  { id: 'U10', uri: 'ocapn://a%2Fb%3Fc%23d.tcp', loc: pl('tcp', 'a/b?c#d'), syrup: '3c3130276f6361706e2d7065657233277463703722612f623f632364663e' },
  { id: 'U11', uri: 'ocapn://bj%C3%B6rn.tcp', loc: pl('tcp', 'bj\u00F6rn'), syrup: '3c3130276f6361706e2d7065657233277463703622626ac3b6726e663e' },
  { id: 'U12', uri: 'ocapn://100%25.tcp', loc: pl('tcp', '100%'), syrup: '3c3130276f6361706e2d706565723327746370342231303025663e' },
  { id: 'U13', uri: 'ocapn://A-Z_a~z.0-9.tcp', loc: pl('tcp', 'A-Z_a~z.0-9'), syrup: '3c3130276f6361706e2d706565723327746370313122412d5a5f617e7a2e302d39663e' },
  { id: 'U14', uri: 'ocapn://%00.tcp', loc: pl('tcp', '\u0000'), syrup: '3c3130276f6361706e2d706565723327746370312200663e' },
  { id: 'U15', uri: 'ocapn://%F0%9F%98%80.tcp', loc: pl('tcp', '\u{1F600}'), syrup: '3c3130276f6361706e2d7065657233277463703422f09f9880663e' },
  { id: 'U16', uri: 'ocapn://%EF%BB%BFx.tcp', loc: pl('tcp', '\uFEFFx'), syrup: '3c3130276f6361706e2d7065657233277463703422efbbbf78663e' },
  { id: 'U17', uri: 'ocapn://k.p2p_v2-x9', loc: pl('p2p_v2-x9', 'k'), syrup: '3c3130276f6361706e2d7065657239277032705f76322d783931226b663e' },
  { id: 'U18', uri: 'ocapn://d.tcp?flag=', loc: pl('tcp', 'd', [['flag', '']]), syrup: '3c3130276f6361706e2d7065657233277463703122647b3422666c616730227d3e' },
  { id: 'U19', uri: 'ocapn://d.tcp?k=a%20b%2Bc', loc: pl('tcp', 'd', [['k', 'a b+c']]), syrup: '3c3130276f6361706e2d7065657233277463703122647b31226b35226120622b637d3e' },
  { id: 'U20', uri: 'ocapn://d.tcp?a%3Db%26c=x%3Dy%26z', loc: pl('tcp', 'd', [['a=b&c', 'x=y&z']]), syrup: '3c3130276f6361706e2d7065657233277463703122647b3522613d6226633522783d79267a7d3e' },
  { id: 'U21', uri: 'ocapn://d.tcp?%EF%BD%A1=1&%F0%9F%98%80=2', loc: pl('tcp', 'd', [['\uFF61', '1'], ['\u{1F600}', '2']]), syrup: '3c3130276f6361706e2d7065657233277463703122647b3322efbda13122313422f09f98803122327d3e' },
  { id: 'U22', uri: 'ocapn://d.tcp?aa=2&b=1', loc: pl('tcp', 'd', [['aa', '2'], ['b', '1']]), syrup: '3c3130276f6361706e2d7065657233277463703122647b312262312231322261613122327d3e' },
  { id: 'U23', uri: 'ocapn://d.tcp?k=%E7%86%8A', loc: pl('tcp', 'd', [['k', '\u718A']]), syrup: '3c3130276f6361706e2d7065657233277463703122647b31226b3322e7868a7d3e' },
  { id: 'U24', uri: 'ocapn://abc.onion/s/my-object', loc: sr(pl('onion', 'abc'), hex('6d792d6f626a656374')), syrup: '3c3135276f6361706e2d7374757264797265663c3130276f6361706e2d7065657235276f6e696f6e3322616263663e393a6d792d6f626a6563743e' },
  { id: 'U25', uri: 'ocapn://vww6ybal4bd7szmgncyruucpgfkqahzddi37ktceo3ah7ngmcopnpyyd.onion/s/JadQ0%2B%2BRzsD4M%2B40uLxTWVaVqM10DcBJ', loc: sr(pl('onion', 'vww6ybal4bd7szmgncyruucpgfkqahzddi37ktceo3ah7ngmcopnpyyd'), hex('4a616451302b2b527a7344344d2b3430754c785457566156714d31304463424a')), syrup: '3c3135276f6361706e2d7374757264797265663c3130276f6361706e2d7065657235276f6e696f6e353622767777367962616c34626437737a6d676e6379727575637067666b7161687a64646933376b7463656f336168376e676d636f706e70797964663e33323a4a616451302b2b527a7344344d2b3430754c785457566156714d31304463424a3e' },
  { id: 'U26', uri: 'ocapn://d.tcp/s/%00%FF%2F', loc: sr(pl('tcp', 'd'), hex('00ff2f')), syrup: '3c3135276f6361706e2d7374757264797265663c3130276f6361706e2d706565723327746370312264663e333a00ff2f3e' },
  { id: 'U27', uri: 'ocapn://a2ef69ddd5f84840970612ff660f5058.tcp-testing-only/s/gi02I1qghIwPiKGKleCQAOhpy3ZtYRpB?host=127.0.0.1&port=22045', loc: sr(pl('tcp-testing-only', 'a2ef69ddd5f84840970612ff660f5058', [['host', '127.0.0.1'], ['port', '22045']]), hex('676930324931716768497750694b474b6c654351414f687079335a7459527042')), syrup: '3c3135276f6361706e2d7374757264797265663c3130276f6361706e2d706565723136277463702d74657374696e672d6f6e6c7933322261326566363964646435663834383430393730363132666636363066353035387b3422686f737439223132372e302e302e313422706f7274352232323034357d3e33323a676930324931716768497750694b474b6c654351414f687079335a74595270423e' },
  { id: 'U28', uri: 'ocapn://d.tcp/s/a.b~c_d-e', loc: sr(pl('tcp', 'd'), hex('612e627e635f642d65')), syrup: '3c3135276f6361706e2d7374757264797265663c3130276f6361706e2d706565723327746370312264663e393a612e627e635f642d653e' },
  { id: 'U29', uri: 'ocapn://d.tcp/s/%80%81%82%83', loc: sr(pl('tcp', 'd'), hex('80818283')), syrup: '3c3135276f6361706e2d7374757264797265663c3130276f6361706e2d706565723327746370312264663e343a808182833e' },
  { id: 'U30', uri: 'ocapn://d.e.tcp/s/%25', loc: sr(pl('tcp', 'd.e'), hex('25')), syrup: '3c3135276f6361706e2d7374757264797265663c3130276f6361706e2d7065657233277463703322642e65663e313a253e' },
];

export interface NRow {
  readonly id: string;
  readonly input: string;
  readonly canonical: string;
  readonly loc: Locator;
}

export const N: readonly NRow[] = [
  { id: "N1", input: "OCAPN://abc.onion", canonical: "ocapn://abc.onion", loc: pl('onion', 'abc') },
  { id: "N2", input: "OcApN://abc.onion", canonical: "ocapn://abc.onion", loc: pl('onion', 'abc') },
  { id: "N3", input: "ocapn://abc.onion?", canonical: "ocapn://abc.onion", loc: pl('onion', 'abc') },
  { id: "N4", input: "ocapn://bj%c3%b6rn.tcp", canonical: "ocapn://bj%C3%B6rn.tcp", loc: pl('tcp', 'bj\u00F6rn') },
  { id: "N5", input: "ocapn://%61bc.onion", canonical: "ocapn://abc.onion", loc: pl('onion', 'abc') },
  { id: "N6", input: "ocapn://a%2Eb.tcp", canonical: "ocapn://a.b.tcp", loc: pl('tcp', 'a.b') },
  { id: "N7", input: "ocapn://a%2eb.tcp", canonical: "ocapn://a.b.tcp", loc: pl('tcp', 'a.b') },
  { id: "N8", input: "ocapn://a!$&'()*+,;=b.tcp", canonical: "ocapn://a%21%24%26%27%28%29%2A%2B%2C%3B%3Db.tcp", loc: pl('tcp', 'a!$&\'()*+,;=b') },
  { id: "N9", input: "ocapn://d.tcp?port=1&host=x", canonical: "ocapn://d.tcp?host=x&port=1", loc: pl('tcp', 'd', [['host', 'x'], ['port', '1']]) },
  { id: "N10", input: "ocapn://d.tcp?k=a+b", canonical: "ocapn://d.tcp?k=a%20b", loc: pl('tcp', 'd', [['k', 'a b']]) },
  { id: "N11", input: "ocapn://d.tcp?k=a%2Bb", canonical: "ocapn://d.tcp?k=a%2Bb", loc: pl('tcp', 'd', [['k', 'a+b']]) },
  { id: "N12", input: "ocapn://d.tcp?k=a=b", canonical: "ocapn://d.tcp?k=a%3Db", loc: pl('tcp', 'd', [['k', 'a=b']]) },
  { id: "N13", input: "ocapn://d.tcp?%6B=%7E", canonical: "ocapn://d.tcp?k=~", loc: pl('tcp', 'd', [['k', '~']]) },
  { id: "N14", input: "ocapn://d.tcp?k=a/b?c", canonical: "ocapn://d.tcp?k=a%2Fb%3Fc", loc: pl('tcp', 'd', [['k', 'a/b?c']]) },
  { id: "N15", input: "ocapn://d.tcp?k=!$'()*,;:@", canonical: "ocapn://d.tcp?k=%21%24%27%28%29%2A%2C%3B%3A%40", loc: pl('tcp', 'd', [['k', '!$\'()*,;:@']]) },
  { id: "N16", input: "ocapn://d.tcp?k+1=v", canonical: "ocapn://d.tcp?k%201=v", loc: pl('tcp', 'd', [['k 1', 'v']]) },
  { id: "N17", input: "ocapn://abc.onion/s/JadQ0++RzsD4M+40uLxTWVaVqM10DcBJ", canonical: "ocapn://abc.onion/s/JadQ0%2B%2BRzsD4M%2B40uLxTWVaVqM10DcBJ", loc: sr(pl('onion', 'abc'), hex('4a616451302b2b527a7344344d2b3430754c785457566156714d31304463424a')) },
  { id: "N18", input: "ocapn://d.tcp/s/a:b@c", canonical: "ocapn://d.tcp/s/a%3Ab%40c", loc: sr(pl('tcp', 'd'), hex('613a624063')) },
  { id: "N19", input: "ocapn://d.tcp/s/!$&'()*+,;=", canonical: "ocapn://d.tcp/s/%21%24%26%27%28%29%2A%2B%2C%3B%3D", loc: sr(pl('tcp', 'd'), hex('2124262728292a2b2c3b3d')) },
  { id: "N20", input: "ocapn://d.tcp/s/%7e%2d", canonical: "ocapn://d.tcp/s/~-", loc: sr(pl('tcp', 'd'), hex('7e2d')) },
  { id: "N21", input: "ocapn://d.tcp/s/x?", canonical: "ocapn://d.tcp/s/x", loc: sr(pl('tcp', 'd'), hex('78')) },
  { id: "N22", input: "ocapn://d.tcp/s/x?b=2&a=1", canonical: "ocapn://d.tcp/s/x?a=1&b=2", loc: sr(pl('tcp', 'd', [['a', '1'], ['b', '2']]), hex('78')) },
];

export interface MRow {
  readonly id: string;
  readonly input: string;
  readonly code: LocatorErrorCode;
  /** Marked `·` in the spec: chosen to pin check order (LOC-URIP-14). */
  readonly pin?: true;
}

export const M: readonly MRow[] = [
  { id: "M1", input: "", code: "BAD_SCHEME" },
  { id: "M2", input: "http://abc.onion", code: "BAD_SCHEME" },
  { id: "M3", input: "ocapn:abc.onion", code: "BAD_SCHEME" },
  { id: "M4", input: "ocapn:/abc.onion", code: "BAD_SCHEME" },
  { id: "M5", input: " ocapn://abc.onion", code: "BAD_SCHEME" },
  { id: "M6", input: "ocapn ://abc.onion", code: "BAD_SCHEME" },
  { id: "M7", input: "ocapn", code: "BAD_SCHEME" },
  { id: "M8", input: "ocapn://abc.onion#frag", code: "FRAGMENT" },
  { id: "M9", input: "ocapn://abc.onion/s/x#", code: "FRAGMENT" },
  { id: "M10", input: "ocapn://abc.onion?a=1#x", code: "FRAGMENT" },
  { id: "M11", input: "ocapn://abconion", code: "MISSING_SEPARATOR" },
  { id: "M12", input: "ocapn://", code: "MISSING_SEPARATOR" },
  { id: "M13", input: "ocapn:///s/x", code: "MISSING_SEPARATOR" },
  { id: "M14", input: "ocapn://?a=b", code: "MISSING_SEPARATOR" },
  { id: "M15", input: "ocapn://.onion", code: "BAD_DESIGNATOR" },
  { id: "M16", input: "ocapn://abc.", code: "BAD_TRANSPORT" },
  { id: "M17", input: "ocapn://abc.ONION", code: "BAD_TRANSPORT" },
  { id: "M18", input: "ocapn://abc.Onion", code: "BAD_TRANSPORT" },
  { id: "M19", input: "ocapn://abc.on%69on", code: "BAD_TRANSPORT" },
  { id: "M20", input: "ocapn://abc.tcp+x", code: "BAD_TRANSPORT" },
  { id: "M21", input: "ocapn://abc.tcp~x", code: "BAD_TRANSPORT" },
  { id: "M22", input: "ocapn://abc.onion:9045", code: "BAD_CHAR" },
  { id: "M23", input: "ocapn://user@abc.onion", code: "BAD_CHAR" },
  { id: "M24", input: "ocapn://[::1].tcp", code: "BAD_CHAR" },
  { id: "M25", input: "ocapn://ab c.onion", code: "BAD_CHAR" },
  { id: "M26", input: 'ocapn://bj\u00F6rn.onion', code: "BAD_CHAR" },
  { id: "M27", input: 'ocapn://a\\b.onion', code: "BAD_CHAR" },
  { id: "M28", input: "ocapn://ab%2.onion", code: "BAD_PERCENT" },
  { id: "M29", input: "ocapn://ab%zz.onion", code: "BAD_PERCENT" },
  { id: "M30", input: "ocapn://ab%.onion", code: "BAD_PERCENT" },
  { id: "M31", input: "ocapn://%FF.onion", code: "BAD_UTF8" },
  { id: "M32", input: "ocapn://%ED%A0%80.onion", code: "BAD_UTF8" },
  { id: "M33", input: "ocapn://%C0%AF.onion", code: "BAD_UTF8" },
  { id: "M34", input: "ocapn://%C3.onion", code: "BAD_UTF8" },
  { id: "M35", input: "ocapn://%F4%90%80%80.onion", code: "BAD_UTF8" },
  { id: "M36", input: "ocapn://abc.onion/", code: "BAD_PATH" },
  { id: "M37", input: "ocapn://abc.onion/s", code: "BAD_PATH" },
  { id: "M38", input: "ocapn://abc.onion/s/", code: "BAD_SWISS" },
  { id: "M39", input: "ocapn://abc.onion/S/x", code: "BAD_PATH" },
  { id: "M40", input: "ocapn://abc.onion/s/x/", code: "BAD_PATH" },
  { id: "M41", input: "ocapn://abc.onion/s/a/b", code: "BAD_PATH" },
  { id: "M42", input: "ocapn://abc.onion/x/abc", code: "BAD_PATH" },
  { id: "M43", input: "ocapn://abc.onion//s/x", code: "BAD_PATH" },
  { id: "M44", input: "ocapn://abc.onion/?a=b", code: "BAD_PATH" },
  { id: "M45", input: "ocapn://abc.onion/s/a%2", code: "BAD_PERCENT" },
  { id: "M46", input: "ocapn://abc.onion/s/%2", code: "BAD_PERCENT" },
  { id: "M47", input: "ocapn://abc.onion/s/a[b", code: "BAD_CHAR" },
  { id: "M48", input: "ocapn://abc.onion/s/a b", code: "BAD_CHAR" },
  { id: "M49", input: "ocapn://abc.onion?host", code: "BAD_QUERY" },
  { id: "M50", input: "ocapn://abc.onion?a=1&&b=2", code: "BAD_QUERY" },
  { id: "M51", input: "ocapn://abc.onion?a=1&", code: "BAD_QUERY" },
  { id: "M52", input: "ocapn://abc.onion?&", code: "BAD_QUERY" },
  { id: "M53", input: "ocapn://abc.onion?=v", code: "BAD_HINT" },
  { id: "M54", input: "ocapn://abc.onion?a=1&a=2", code: "DUPLICATE_HINT" },
  { id: "M55", input: "ocapn://abc.onion?a=1&%61=2", code: "DUPLICATE_HINT" },
  { id: "M56", input: "ocapn://abc.onion?a+b=1&a%20b=2", code: "DUPLICATE_HINT" },
  { id: "M57", input: "ocapn://abc.onion?a=%FF", code: "BAD_UTF8" },
  { id: "M58", input: "ocapn://abc.onion?%FF=a", code: "BAD_UTF8" },
  { id: "M59", input: "ocapn://abc.onion?a=%G0", code: "BAD_PERCENT" },
  { id: "M60", input: "ocapn://abc.onion?a=b c", code: "BAD_CHAR" },
  { id: "M61", input: "ocapn://abc.onion?a=[x]", code: "BAD_CHAR" },
  { id: "M62", input: 'ocapn://abc.onion?a=\u00E9', code: "BAD_CHAR" },
  { id: "M63", input: "http://x#y", code: "BAD_SCHEME", pin: true },
  { id: "M64", input: "ocapn://a b/s/#", code: "FRAGMENT", pin: true },
  { id: "M65", input: "ocapn://a:b/x", code: "BAD_CHAR", pin: true },
  { id: "M66", input: "ocapn://ab.ONION/x", code: "BAD_TRANSPORT", pin: true },
  { id: "M67", input: "ocapn://%FF.tcp/x", code: "BAD_UTF8", pin: true },
  { id: "M68", input: "ocapn://%FF.tcp?x", code: "BAD_UTF8", pin: true },
  { id: "M69", input: "ocapn://.tcp/x", code: "BAD_DESIGNATOR", pin: true },
  { id: "M70", input: "ocapn://a.tcp/x?a", code: "BAD_PATH", pin: true },
  { id: "M71", input: "ocapn://a.tcp/s/a b?x", code: "BAD_CHAR", pin: true },
  { id: "M72", input: "ocapn://a.tcp/s/?x", code: "BAD_SWISS", pin: true },
  { id: "M73", input: "ocapn://a.tcp?x&=1", code: "BAD_QUERY", pin: true },
  { id: "M74", input: "ocapn://a.tcp?=1&x", code: "BAD_HINT", pin: true },
  { id: "M75", input: "ocapn://a.tcp?a=%FF&a=1", code: "BAD_UTF8", pin: true },
  { id: "M76", input: "ocapn://a.tcp?a=1&a=%FF", code: "BAD_UTF8", pin: true },
  { id: "M77", input: "ocapn://a.tcp?a b&x", code: "BAD_CHAR", pin: true },
  { id: "M78", input: "ocapn://ab.tcp%", code: "BAD_TRANSPORT", pin: true },
  { id: "M79", input: "ocapn://a.b%zz", code: "BAD_TRANSPORT", pin: true },
];

const M_PATH = new Set(['M45', 'M46', 'M47', 'M48', 'M71']);
const M_QUERY = new Set(['M57', 'M58', 'M59', 'M60', 'M61', 'M62', 'M75', 'M76', 'M77']);

/** The requirement IDs a row of table M checks. */
export function mIds(row: MRow): string {
  let ids: string;
  const where = M_PATH.has(row.id) ? 'LOC-URIP-11' : M_QUERY.has(row.id) ? 'LOC-URIP-13' : 'LOC-URIP-10';
  switch (row.code) {
    case 'BAD_SCHEME': ids = 'LOC-URIP-2'; break;
    case 'FRAGMENT': ids = 'LOC-URIP-3'; break;
    case 'MISSING_SEPARATOR': ids = row.id === 'M13' || row.id === 'M14' ? 'LOC-URIP-4, LOC-URIP-6' : 'LOC-URIP-6'; break;
    case 'BAD_TRANSPORT': ids = 'LOC-URIP-7'; break;
    case 'BAD_DESIGNATOR': ids = 'LOC-URIP-10'; break;
    case 'BAD_CHAR': ids = M_PATH.has(row.id) ? 'LOC-URIP-11' : M_QUERY.has(row.id) ? 'LOC-URIP-13' : 'LOC-URIP-5'; break;
    case 'BAD_PERCENT': ids = 'LOC-URIP-8, ' + where; break;
    case 'BAD_UTF8': ids = 'LOC-URIP-9, ' + where; break;
    case 'BAD_PATH': case 'BAD_SWISS': ids = 'LOC-URIP-11'; break;
    default: ids = 'LOC-URIP-13';
  }
  return row.pin === true ? 'LOC-URIP-14, ' + ids : ids;
}

export type FromFn = 'peer' | 'sturdyRef' | 'locator';

export interface FRow {
  readonly id: string;
  readonly fn: FromFn;
  readonly arg: SyrupValue;
  readonly code: LocatorErrorCode;
}

export const F: readonly FRow[] = [
  { id: 'F1', fn: 'peer', arg: 'ocapn://d.tcp', code: 'NOT_RECORD' },
  { id: 'F2', fn: 'peer', arg: false, code: 'NOT_RECORD' },
  { id: 'F3', fn: 'peer', arg: [symbol('ocapn-peer'), symbol('tcp'), 'd', false], code: 'NOT_RECORD' },
  { id: 'F4', fn: 'peer', arg: record('ocapn-peer', [symbol('tcp'), 'd', false]), code: 'WRONG_LABEL' },
  { id: 'F5', fn: 'peer', arg: record(symbol('ocapn-sturdyref'), [symbol('tcp'), 'd', false]), code: 'WRONG_LABEL' },
  { id: 'F6', fn: 'peer', arg: record(symbol('ocapn-peer'), [symbol('tcp'), 'd']), code: 'WRONG_ARITY' },
  { id: 'F7', fn: 'peer', arg: record(symbol('ocapn-peer'), [symbol('tcp'), 'd', false, false]), code: 'WRONG_ARITY' },
  { id: 'F8', fn: 'peer', arg: record(symbol('ocapn-peer')), code: 'WRONG_ARITY' },
  { id: 'F9', fn: 'peer', arg: record(symbol('ocapn-peer'), [5n]), code: 'WRONG_ARITY' },
  { id: 'F10', fn: 'peer', arg: record(symbol('ocapn-peer'), ['tcp', 'd', false]), code: 'BAD_FIELD_TYPE' },
  { id: 'F11', fn: 'peer', arg: record(symbol('ocapn-peer'), ['d', symbol('onion'), false]), code: 'BAD_FIELD_TYPE' },
  { id: 'F12', fn: 'peer', arg: record(symbol('ocapn-peer'), [symbol('tcp'), symbol('d'), false]), code: 'BAD_FIELD_TYPE' },
  { id: 'F13', fn: 'peer', arg: record(symbol('ocapn-peer'), [symbol('tcp'), hex('64'), false]), code: 'BAD_FIELD_TYPE' },
  { id: 'F14', fn: 'peer', arg: record(symbol('ocapn-peer'), [symbol('tcp'), 'd', true]), code: 'BAD_FIELD_TYPE' },
  { id: 'F15', fn: 'peer', arg: record(symbol('ocapn-peer'), [symbol('tcp'), 'd', []]), code: 'BAD_FIELD_TYPE' },
  { id: 'F16', fn: 'peer', arg: record(symbol('ocapn-peer'), [symbol('tcp'), 'd', record(symbol('x'))]), code: 'BAD_FIELD_TYPE' },
  { id: 'F17', fn: 'peer', arg: record(symbol('ocapn-peer'), [symbol('tcp'), 'd', 'host=x']), code: 'BAD_FIELD_TYPE' },
  { id: 'F18', fn: 'peer', arg: record(symbol('ocapn-peer'), [symbol('a.b'), 'd', false]), code: 'BAD_TRANSPORT' },
  { id: 'F19', fn: 'peer', arg: record(symbol('ocapn-peer'), [symbol(''), 'd', false]), code: 'BAD_TRANSPORT' },
  { id: 'F20', fn: 'peer', arg: record(symbol('ocapn-peer'), [symbol('TCP'), 'd', false]), code: 'BAD_TRANSPORT' },
  { id: 'F21', fn: 'peer', arg: record(symbol('ocapn-peer'), [symbol('tcp'), '', false]), code: 'BAD_DESIGNATOR' },
  { id: 'F22', fn: 'peer', arg: record(symbol('ocapn-peer'), [symbol('tcp'), '\uD800', false]), code: 'BAD_DESIGNATOR' },
  { id: 'F23', fn: 'peer', arg: record(symbol('ocapn-peer'), [symbol('tcp'), 'd', struct([[symbol('port'), '1']])]), code: 'BAD_HINT' },
  { id: 'F24', fn: 'peer', arg: record(symbol('ocapn-peer'), [symbol('tcp'), 'd', struct([['port', 1n]])]), code: 'BAD_HINT' },
  { id: 'F25', fn: 'peer', arg: record(symbol('ocapn-peer'), [symbol('tcp'), 'd', struct([['', 'x']])]), code: 'BAD_HINT' },
  { id: 'F26', fn: 'peer', arg: record(symbol('ocapn-peer'), [symbol('tcp'), 'd', struct([['a', '1'], ['a', '2']])]), code: 'DUPLICATE_HINT' },
  { id: 'F27', fn: 'peer', arg: record(symbol('ocapn-peer'), [symbol('tcp'), 'd', struct(Array.from({ length: 33 }, (_, i): SyrupStructEntry => [i === 0 ? 1n : 'k' + i, 'v']))]), code: 'TOO_MANY_HINTS' },
  { id: 'F28', fn: 'peer', arg: record(symbol('ocapn-peer'), [symbol('a.b'), 5n, true]), code: 'BAD_TRANSPORT' },
  { id: 'F29', fn: 'sturdyRef', arg: record(symbol('ocapn-sturdyref'), [P, 'my-object']), code: 'BAD_FIELD_TYPE' },
  { id: 'F30', fn: 'sturdyRef', arg: record(symbol('ocapn-sturdyref'), [P, symbol('x')]), code: 'BAD_FIELD_TYPE' },
  { id: 'F31', fn: 'sturdyRef', arg: record(symbol('ocapn-sturdyref'), [P, hex('')]), code: 'BAD_SWISS' },
  { id: 'F32', fn: 'sturdyRef', arg: record(symbol('ocapn-sturdyref'), [P, new Uint8Array(1025)]), code: 'BAD_SWISS' },
  { id: 'F33', fn: 'sturdyRef', arg: record(symbol('ocapn-sturdyref'), [P]), code: 'WRONG_ARITY' },
  { id: 'F34', fn: 'sturdyRef', arg: record(symbol('ocapn-sturdyref'), [P, hex('00'), false]), code: 'WRONG_ARITY' },
  { id: 'F35', fn: 'sturdyRef', arg: P, code: 'WRONG_LABEL' },
  { id: 'F36', fn: 'sturdyRef', arg: hex('00'), code: 'NOT_RECORD' },
  { id: 'F37', fn: 'sturdyRef', arg: record(symbol('ocapn-sturdyref'), ['ocapn://d.tcp', hex('00')]), code: 'NOT_RECORD' },
  { id: 'F38', fn: 'sturdyRef', arg: record(symbol('ocapn-sturdyref'), [record(symbol('ocapn-peer'), [symbol('a.b'), 'd', false]), hex('')]), code: 'BAD_TRANSPORT' },
  { id: 'F39', fn: 'sturdyRef', arg: record(symbol('ocapn-sturdyref'), [record(symbol('ocapn-sturdyref'), [P, hex('00')]), hex('00')]), code: 'WRONG_LABEL' },
  { id: 'F40', fn: 'locator', arg: record(symbol('my-location'), [P]), code: 'WRONG_LABEL' },
  { id: 'F41', fn: 'locator', arg: 5n, code: 'NOT_RECORD' },
  { id: 'F42', fn: 'locator', arg: record(symbol('ocapn-peer'), []), code: 'WRONG_ARITY' },
  { id: 'F43', fn: 'locator', arg: record(symbol('ocapn-sturdyref'), [P, 'x']), code: 'BAD_FIELD_TYPE' },
];

export function fIds(row: FRow): string {
  const n = Number(row.id.slice(1));
  if (row.id === 'F1' || row.id === 'F29') return n === 1 ? 'LOC-SYR-4, LOC-SYR-5' : 'LOC-SYR-5, LOC-SYR-6';
  if (row.id === 'F28') return 'LOC-SYR-4, LOC-VAL-7';
  if (n <= 28) return 'LOC-SYR-4';
  if (n <= 39) return n >= 37 ? 'LOC-SYR-6, LOC-SYR-4' : 'LOC-SYR-6';
  return 'LOC-SYR-7';
}

export interface LRow {
  readonly id: string;
  readonly input: string;
  /** A code, or 'ok' for "succeeds". */
  readonly expect: LocatorErrorCode | 'ok';
  readonly ids: string;
}

export const L: readonly LRow[] = [
  { id: 'L1', input: 'ocapn://a.tcp?k=' + 'x'.repeat(131057), expect: 'URI_TOO_LONG', ids: 'LOC-URIP-1' },
  { id: 'L2', input: 'ocapn://a.tcp?k=' + 'x'.repeat(131056), expect: 'BAD_HINT', ids: 'LOC-URIP-1, LOC-URIP-13' },
  { id: 'L3', input: 'ocapn://' + 'a'.repeat(1024) + '.tcp', expect: 'ok', ids: 'LOC-URIP-10, LOC-VAL-2' },
  { id: 'L4', input: 'ocapn://' + 'a'.repeat(1025) + '.tcp', expect: 'BAD_DESIGNATOR', ids: 'LOC-URIP-10, LOC-VAL-2' },
  { id: 'L5', input: 'ocapn://' + '%C3%B6'.repeat(512) + 'a.tcp', expect: 'BAD_DESIGNATOR', ids: 'LOC-URIP-10, LOC-VAL-2' },
  { id: 'L6', input: 'ocapn://a.' + 'a'.repeat(64), expect: 'ok', ids: 'LOC-URIP-7, LOC-VAL-1' },
  { id: 'L7', input: 'ocapn://a.' + 'a'.repeat(65), expect: 'BAD_TRANSPORT', ids: 'LOC-URIP-7, LOC-VAL-1' },
  { id: 'L8', input: 'ocapn://a.tcp/s/' + 'x'.repeat(1024), expect: 'ok', ids: 'LOC-URIP-11, LOC-VAL-6' },
  { id: 'L9', input: 'ocapn://a.tcp/s/' + 'x'.repeat(1025), expect: 'BAD_SWISS', ids: 'LOC-URIP-11, LOC-VAL-6' },
  { id: 'L10', input: 'ocapn://a.tcp?' + 'k'.repeat(64) + '=v', expect: 'ok', ids: 'LOC-URIP-13, LOC-VAL-3' },
  { id: 'L11', input: 'ocapn://a.tcp?' + 'k'.repeat(65) + '=v', expect: 'BAD_HINT', ids: 'LOC-URIP-13, LOC-VAL-3' },
  { id: 'L12', input: 'ocapn://a.tcp?k=' + 'v'.repeat(1024), expect: 'ok', ids: 'LOC-URIP-13, LOC-VAL-4' },
  { id: 'L13', input: 'ocapn://a.tcp?k=' + 'v'.repeat(1025), expect: 'BAD_HINT', ids: 'LOC-URIP-13, LOC-VAL-4' },
  { id: 'L14', input: 'ocapn://a.tcp?' + Array.from({ length: 32 }, (_, i) => 'k' + i + '=v').join('&'), expect: 'ok', ids: 'LOC-URIP-13' },
  { id: 'L15', input: 'ocapn://a.tcp?' + Array.from({ length: 33 }, (_, i) => 'k' + i + '=v').join('&'), expect: 'TOO_MANY_HINTS', ids: 'LOC-URIP-13' },
  { id: 'L16', input: 'ocapn://a.tcp?' + '&'.repeat(32), expect: 'TOO_MANY_HINTS', ids: 'LOC-URIP-13, LOC-URIP-14' },
];

/** L17's largest valid locator, as reference data (the test builds it with the implementation too). */
export const L17_HINTS: readonly HintEntry[] = Array.from({ length: 32 }, (_, i): HintEntry => ['\u0000'.repeat(62) + String(i).padStart(2, '0'), '\u0000'.repeat(1024)]);
export const L17 = sr(pl('t'.repeat(64), '\u0000'.repeat(1024), L17_HINTS), new Uint8Array(1024));
export const L17_LENGTH = 110604;
